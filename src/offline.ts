import { useEffect, useEffectEvent, useRef, useState } from 'react'

/** Whether a newer version exists. Without a connection, or after a failed download, that is unknown. */
export type Update = 'searching' | 'ready' | 'none' | 'unknown'
type Options = {
  isIdleHome: () => boolean
  /** Only another version can open the stored data. Then nothing outranks an update. */
  stuck: boolean
  reload: () => void
}
export function useOffline({ isIdleHome, stuck, reload }: Options) {
  const [attempt, setAttempt] = useState(0)
  const [update, setUpdate] = useState<Update>('searching')
  const [status, setStatus] = useState<'pending' | 'ready' | 'failed'>('pending')
  // User input closes the launch window. Only reopening on an idle home screen can rearm it.
  const interacted = useRef(false)
  // A newer worker has taken over, so a reload brings its version.
  const outdated = useRef(false)
  const look = useRef(() => {})
  const canResume = useEffectEvent(isIdleHome)
  const switchVersion = useEffectEvent(reload)

  useEffect(() => {
    if (!('serviceWorker' in navigator) || import.meta.env.DEV) {
      setStatus('failed')
      setUpdate('unknown')
      return
    }

    const sw = navigator.serviceWorker
    const abort = new AbortController()
    const { signal } = abort
    const protectSession = () => {
      interacted.current = true
    }
    for (const event of ['pointerdown', 'keydown', 'focusin', 'input', 'click']) {
      window.addEventListener(event, protectSession, { signal, capture: true })
    }
    const canSwitch = () => (stuck || (!interacted.current && !document.hidden)) && !signal.aborted
    let controlled = !!sw.controller
    let port: MessagePort | undefined
    let registration: ServiceWorkerRegistration | undefined
    const fail = () => {
      if (!signal.aborted) setStatus('failed')
    }
    const timer = setTimeout(fail, 20_000)
    setStatus('pending')

    /** Checks the files of the version in charge. Its answer lets a waiting update in, or old files go. */
    function verify() {
      const active = sw.controller
      if (!active || signal.aborted) return
      if (active.state !== 'activated') {
        active.addEventListener('statechange', verify, { once: true, signal })
        return
      }
      // Input can start between asking for activation and getting control.
      if (outdated.current && canSwitch()) {
        switchVersion()
        return
      }
      const channel = new MessageChannel()
      port?.close()
      port = channel.port1
      port.onmessage = ({ data }) => {
        if (signal.aborted || active !== sw.controller) return
        clearTimeout(timer)
        setStatus(data === true ? 'ready' : 'failed')
        port?.close()
        // Chromium can lose this request while the old worker is busy, as it is when a page loads. Now it is free.
        if (canSwitch() && registration?.waiting) registration.waiting.postMessage('APPLY_UPDATE')
        else if (data === true) active.postMessage({ type: 'DROP_OLD_FILES', script: import.meta.url })
      }
      active.postMessage('CHECK_SHELL', [channel.port2])
    }

    sw.addEventListener(
      'controllerchange',
      () => {
        // The first worker belongs to the version that installed it. This or another copy asked for any later one.
        if (controlled) {
          outdated.current = true
          setUpdate('ready')
        }
        controlled = true
        verify()
      },
      { signal },
    )

    // A cold offline launch must not wait on registration or a network update check.
    const setup = sw.controller ? sw.ready : sw.register('/sw.js', { updateViaCache: 'none' })
    setup
      .then((reg) => {
        if (signal.aborted) return
        registration = reg
        const watch = () => {
          const worker = reg.installing
          worker?.addEventListener(
            'statechange',
            () => {
              // An arriving worker is either installed or dropped. The first one came with this page.
              const installed = worker.state === 'installed'
              setUpdate(!installed ? 'unknown' : sw.controller ? 'ready' : 'none')
              if (installed) verify()
              else if (!reg.active) fail()
            },
            { once: true, signal },
          )
        }
        look.current = async () => {
          // A page without a worker has just come from the network, so it is the newest version.
          if (!sw.controller) return setUpdate('none')
          if (reg.waiting || outdated.current) return setUpdate('ready')
          if (!navigator.onLine) return setUpdate('unknown')
          setUpdate('searching')
          if (reg.installing) return
          const reached = await reg.update().catch(() => undefined)
          if (signal.aborted || reg.installing) return
          setUpdate(reg.waiting || outdated.current ? 'ready' : reached ? 'none' : 'unknown')
        }
        /** On a launch or return. */
        const start = () => {
          verify()
          if (!sw.controller || canSwitch()) look.current()
        }
        reg.addEventListener('updatefound', watch, { signal })
        document.addEventListener(
          'visibilitychange',
          () => {
            if (document.hidden || !(stuck || canResume())) return
            interacted.current = false
            start()
          },
          { signal },
        )
        if (stuck) window.addEventListener('online', start, { signal })
        watch()
        start()
      })
      .catch(() => {
        fail()
        if (!signal.aborted) setUpdate('unknown')
      })

    return () => {
      abort.abort()
      clearTimeout(timer)
      port?.close()
    }
  }, [attempt, stuck])

  return {
    ready: status === 'ready',
    failed: status === 'failed',
    update,
    /** Ask again whether there is an update. It still waits for a launch or a return to an idle list. */
    look: () => look.current(),
    retry: () => setAttempt((n) => n + 1),
  }
}
