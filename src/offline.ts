import { useEffect, useEffectEvent, useRef, useState } from 'react'

type Options = {
  isIdleHome: () => boolean
  /** Only another version can open the stored data. Then nothing outranks an update. */
  stuck: boolean
  reload: () => void
}
export function useOffline({ isIdleHome, stuck, reload }: Options) {
  const [attempt, setAttempt] = useState(0)
  const [searching, setSearching] = useState(true)
  const [status, setStatus] = useState<'pending' | 'ready' | 'failed'>('pending')
  // User input closes the launch window. Only reopening on an idle home screen can rearm it.
  const interacted = useRef(false)
  // A newer worker has taken over, so a reload brings its version.
  const outdated = useRef(false)
  const canResume = useEffectEvent(isIdleHome)
  const switchVersion = useEffectEvent(reload)

  useEffect(() => {
    if (!('serviceWorker' in navigator) || import.meta.env.DEV) {
      setStatus('failed')
      setSearching(false)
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
    const fail = () => {
      if (signal.aborted) return
      setStatus('failed')
      setSearching(false)
    }
    const timer = setTimeout(fail, 20_000)
    setStatus('pending')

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
        if (data === true) active.postMessage({ type: 'DROP_OLD_FILES', script: import.meta.url })
        port?.close()
      }
      active.postMessage('CHECK_SHELL', [channel.port2])
    }

    sw.addEventListener(
      'controllerchange',
      () => {
        // The first worker belongs to the version that installed it. This or another copy asked for any later one.
        if (controlled) outdated.current = true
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
        const applyAtLaunch = () => {
          if (canSwitch() && sw.controller) reg.waiting?.postMessage('APPLY_UPDATE')
        }
        const watch = () => {
          const worker = reg.installing
          worker?.addEventListener(
            'statechange',
            () => {
              if (worker.state === 'installed') applyAtLaunch()
              if (worker.state !== 'redundant') return
              setSearching(false)
              if (!reg.active) fail()
            },
            { signal },
          )
        }
        const search = async () => {
          setSearching(true)
          await reg.update().catch(() => {})
          if (!signal.aborted) setSearching(!!(reg.installing || reg.waiting))
        }
        const check = () => {
          // A page without a worker has just come from the network, so it is the newest version.
          if (!sw.controller) return setSearching(false)
          if (!canSwitch()) return
          if (reg.waiting) applyAtLaunch()
          else if (!navigator.onLine) setSearching(false)
          else if (!reg.installing) void search()
        }
        reg.addEventListener('updatefound', watch, { signal })
        document.addEventListener(
          'visibilitychange',
          () => {
            if (document.hidden || !(stuck || canResume())) return
            interacted.current = false
            if (outdated.current) verify()
            else check()
          },
          { signal },
        )
        if (stuck) window.addEventListener('online', check, { signal })
        watch()
        verify()
        check()
      })
      .catch(fail)

    return () => {
      abort.abort()
      clearTimeout(timer)
      port?.close()
    }
  }, [attempt, stuck])

  return {
    ready: status === 'ready',
    failed: status === 'failed',
    searching,
    retry: () => setAttempt((n) => n + 1),
  }
}
