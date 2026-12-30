import { useEffect, useEffectEvent, useRef, useState } from 'react'

/** Whether a newer version exists. */
export type Update = 'searching' | 'ready' | 'none' | 'offline' | 'failed' | 'unsupported'
type Options = {
  /** Whether a reload would leave everything as it is. */
  isIdle: () => boolean
  /** Only another version can open the stored data. Then nothing on the screen outranks an update. */
  stuck: boolean
  reload: () => void
}

/** Whether someone is in a field, even while another window has the focus. */
const inField = () => !!document.activeElement?.matches('input, select')

/** Resolves once a worker has stored its files, to false if it could not. */
const installed = (worker: ServiceWorker) =>
  new Promise<boolean>((done) => {
    const look = () => {
      if (worker.state !== 'installing') done(worker.state !== 'redundant')
    }
    worker.addEventListener('statechange', look)
    look()
  })

/**
 * Asks a worker whether its files are complete, and whether this page is one of them. No answer means that
 * the worker is from before this question, or that it is still fetching a lost file. Neither may hold up an
 * update.
 */
const ask = (worker: ServiceWorker) =>
  new Promise<{ complete: boolean; current: boolean } | undefined>((done) => {
    const { port1, port2 } = new MessageChannel()
    const finish = (answer?: { complete: boolean; current: boolean }) => {
      port1.close()
      done(answer)
    }
    port1.onmessage = ({ data }) => finish(data)
    setTimeout(finish, 10_000)
    worker.postMessage({ type: 'CHECK', script: import.meta.url }, [port2])
  })

export function useOffline({ isIdle, stuck, reload }: Options) {
  const [status, setStatus] = useState<'pending' | 'ready' | 'failed'>('pending')
  const [update, setUpdate] = useState<Update>('searching')
  // Input since the launch, and since an idle list was last opened or left.
  const used = useRef(false)
  const inUse = useRef(false)
  const check = useRef(() => {})
  const canResume = useEffectEvent(() => isIdle() && !inField())
  // Asked again right before each step, because a deletion or a link can arrive without any input. A launch
  // has nothing to lose before the first input. A shared link stays in the address, for example.
  const canSwitch = useEffectEvent(
    () => stuck || (!document.hidden && !inUse.current && (!used.current || isIdle())),
  )
  const switchVersion = useEffectEvent(reload)

  useEffect(() => {
    if (!('serviceWorker' in navigator) || import.meta.env.DEV) {
      setUpdate('unsupported')
      return
    }
    const sw = navigator.serviceWorker
    const abort = new AbortController()
    const { signal } = abort
    let latest = 0

    /** Finds out where this copy stands and does the next step. Any event can repeat it, and the last one counts. */
    async function run(isOver: () => boolean): Promise<void> {
      setUpdate(navigator.onLine ? 'searching' : 'offline')
      // A cold offline launch must not wait for a registration, which can queue behind an update check.
      const registration = await (sw.controller
        ? sw.ready
        : sw.register('/sw.js', { updateViaCache: 'none' }))
      if (!registration.active && registration.installing && !(await installed(registration.installing)))
        throw new Error('The app could not be stored.')
      if (registration.active && registration.waiting) {
        setUpdate('ready')
        // It takes over by itself, and the change of the controller brings us back here. A question to the old
        // worker would only hold that up. Releases up to b226287, after a rollback, wait for this message.
        if (canSwitch()) registration.waiting.postMessage('APPLY_UPDATE')
        return
      }
      const answer = await ask((await sw.ready).active!)
      if (isOver()) return
      setStatus(answer?.complete ? 'ready' : 'failed')
      // Without a controller this page came from the network, so it can only be ahead of the worker.
      if (answer?.complete && !answer.current && sw.controller) {
        setUpdate('ready')
        if (canSwitch()) switchVersion()
        return
      }
      if (!navigator.onLine) return
      if (!registration.installing) await registration.update()
      const next = registration.installing
      if (next && !(await installed(next))) throw new Error('The update could not be stored.')
      if (isOver()) return
      if (next || registration.waiting) return run(isOver)
      // An old copy can find no newer worker because that one is already active, but without all its files.
      setUpdate(answer?.current ? 'none' : 'failed')
    }
    check.current = () => {
      const turn = ++latest
      const isOver = () => signal.aborted || turn !== latest
      run(isOver).catch(() => {
        if (isOver()) return
        setStatus((now) => (now === 'pending' ? 'failed' : now))
        setUpdate(navigator.onLine ? 'failed' : 'offline')
      })
    }

    const use = () => {
      used.current = inUse.current = true
    }
    for (const event of ['pointerdown', 'keydown', 'input', 'click'])
      window.addEventListener(event, use, { signal, capture: true })
    // On a return the browser focuses the last used button again, so only a field shows that someone is busy.
    window.addEventListener('focusin', () => inField() && use(), { signal })
    const pause = () => {
      if (document.hidden) return
      if (canResume()) inUse.current = false
      check.current()
    }
    document.addEventListener('visibilitychange', pause, { signal })
    // A window beside another one stays visible all the time. A click that returns to it already uses the list,
    // so leaving it counts as well.
    window.addEventListener('focus', pause, { signal })
    window.addEventListener('blur', pause, { signal })
    sw.addEventListener('controllerchange', () => check.current(), { signal })
    window.addEventListener('online', () => check.current(), { signal })
    window.addEventListener('offline', () => check.current(), { signal })
    check.current()
    return () => abort.abort()
  }, [])

  // The products can turn out to need another version only after the check at launch.
  useEffect(() => {
    if (stuck) check.current()
  }, [stuck])

  return {
    ready: status === 'ready',
    failed: status === 'failed',
    update,
    /** Look again. An update still waits for a launch or a return to an idle list. */
    check: () => check.current(),
    retry: () => {
      setStatus('pending')
      check.current()
    },
  }
}
