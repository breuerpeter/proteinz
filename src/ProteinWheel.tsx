import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { flushSync } from 'react-dom'
import ProteinTarget from './ProteinTarget'
import { clampTarget, coast, gramPixels, maxTarget, minTarget, scale } from './wheel'
import './protein-wheel.css'

type Gesture = {
  id: number
  x: number
  y: number
  start: number
  moved: boolean
  /** Recent times and places of the finger, for the speed at release. */
  trail: [number, number][]
}

const keys: Record<string, number> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: 10,
  PageDown: -10,
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** The mark under a tap, if there is one. */
function tapped(wheel: HTMLElement, x: number, y: number) {
  let nearest = 24
  let grams: number | undefined
  for (const mark of wheel.querySelectorAll<HTMLElement>('[data-grams]')) {
    const { left, right, top, bottom } = mark.getBoundingClientRect()
    const distance = Math.hypot((left + right) / 2 - x, (top + bottom) / 2 - y)
    if (distance < nearest) [nearest, grams] = [distance, Number(mark.dataset.grams)]
  }
  return grams
}

export default function ProteinWheel({
  target,
  first,
  preview,
  commit,
}: {
  target: number
  /** Nothing is on the list yet. The wheel rolls into place once, to show that it turns. */
  first: boolean
  preview: (grams?: number) => void
  commit: (update: (grams: number) => number) => void
}) {
  const wheel = useRef<HTMLDivElement>(null)
  const drag = useRef<Gesture | null>(null)
  const [held, setHeld] = useState(false)
  const [start] = useState(() => (first && !still() ? clampTarget(target - 5) : target))
  const delay = useRef(start === target ? 0 : 350)
  // Where the wheel stands while a finger holds it or it rolls. At rest it stands at the target.
  const [turned, setTurned] = useState<number | undefined>(start)
  const place = useRef(start)
  function turn(to: number) {
    place.current = to
    setTurned(to === target ? undefined : to)
  }

  useLayoutEffect(() => {
    if (held) return
    const from = place.current
    if (from === target || still()) return turn(target)
    setTurned(from)
    // An animation without keyframes only keeps the time. Anything can wait for it as for other motion.
    const clock = wheel.current!.animate([], {
      delay: delay.current,
      duration: Math.min(700, 180 + Math.abs(target - from) * 22),
      easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)',
      fill: 'backwards',
    })
    delay.current = 0
    let frame = requestAnimationFrame(function draw() {
      turn(from + (target - from) * (clock.effect!.getComputedTiming().progress ?? 1))
      frame = requestAnimationFrame(draw)
    })
    clock.finished.then(
      () => {
        cancelAnimationFrame(frame)
        flushSync(() => turn(target))
      },
      () => {},
    )
    return () => {
      cancelAnimationFrame(frame)
      clock.cancel()
    }
  }, [target, held])

  function finish() {
    drag.current = null
    setHeld(false)
    preview()
  }
  function cancel(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === e.pointerId) finish()
  }
  function hold(exact: number) {
    const next = Math.round(exact)
    if (next !== target) navigator.vibrate?.(next % 5 ? 4 : 8)
    setHeld(true)
    turn(exact)
    preview(next)
  }
  function pointer(e: PointerEvent<HTMLDivElement>) {
    const g = drag.current
    if (!g || g.id !== e.pointerId) return
    const dx = g.x - e.clientX
    const dy = Math.abs(g.y - e.clientY)
    if (!g.moved && dy >= 4 && dy >= Math.abs(dx)) return cancel(e)
    if (Math.abs(dx) >= 4) g.moved = true
    const exact = clampTarget(g.start + dx / gramPixels)
    g.trail = [...g.trail.filter(([time]) => e.timeStamp - time < 80), [e.timeStamp, e.clientX]]
    if (e.type !== 'pointerup') {
      if (g.moved) hold(exact)
      return
    }
    finish()
    if (!g.moved) {
      const grams = tapped(e.currentTarget, e.clientX, e.clientY)
      if (grams) commit(() => grams)
      return
    }
    const [time, x] = g.trail[0]
    const speed = still() || e.timeStamp === time ? 0 : (x - e.clientX) / (e.timeStamp - time)
    const next = clampTarget(Math.round(exact + coast(speed)))
    commit(() => next)
  }

  const { marks, room } = scale(turned ?? target)
  return (
    <>
      <div className="wheel-face" aria-hidden="true" />
      <ProteinTarget grams={target} shown={Math.round(turned ?? target)} />
      <div
        ref={wheel}
        className="protein-wheel"
        role="slider"
        tabIndex={0}
        aria-label="Grams of protein"
        aria-valuemin={minTarget}
        aria-valuemax={maxTarget}
        aria-valuenow={target}
        aria-valuetext={target + ' g protein'}
        onKeyDown={(e) => {
          if (e.altKey || e.ctrlKey || e.metaKey || drag.current) return
          const n = keys[e.key]
          if (!n && e.key !== 'Home' && e.key !== 'End') return
          e.preventDefault()
          commit((current) =>
            e.key === 'Home' ? minTarget : e.key === 'End' ? maxTarget : clampTarget(current + n),
          )
        }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          const rolling = turned !== undefined
          drag.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            start: place.current,
            moved: rolling,
            trail: [],
          }
          e.currentTarget.setPointerCapture(e.pointerId)
          // A touch stops a rolling wheel where it is.
          if (rolling) hold(place.current)
        }}
        onPointerMove={pointer}
        onPointerUp={pointer}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
      >
        <div aria-hidden="true" style={{ '--room': room } as CSSProperties}>
          {marks.map(({ grams, offset, shown }) => (
            <i
              key={grams}
              data-grams={grams}
              className={grams % 5 ? undefined : 'printed'}
              style={{ '--along': offset, '--side': Math.sign(offset), opacity: shown } as CSSProperties}
            >
              {grams % 5 ? null : grams}
            </i>
          ))}
        </div>
      </div>
    </>
  )
}
