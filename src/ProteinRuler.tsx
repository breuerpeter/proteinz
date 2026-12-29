import { useRef, useState, type PointerEvent } from 'react'
import { minTarget, maxTarget, moveTarget, tickOffset, tickPercent } from './ruler'
import './protein-ruler.css'

type Gesture = {
  id: number
  x: number
  y: number
  width: number
  center: number
  start: number
  moved: boolean
}

const offsets = Array.from({ length: 27 }, (_, i) => i - 13)
const keys: Record<string, number> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: 10,
  PageDown: -10,
}

export default function ProteinRuler({
  target,
  preview,
  commit,
}: {
  target: number
  preview: (grams?: number) => void
  commit: (update: (grams: number) => number) => void
}) {
  const drag = useRef<Gesture | null>(null)
  // The part of a tick the finger has moved past the previewed amount. It keeps the scale under the finger.
  const [rest, setRest] = useState<number>()
  function finish() {
    drag.current = null
    setRest(undefined)
    preview()
  }
  function cancel(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return
    finish()
  }
  function pointer(e: PointerEvent<HTMLDivElement>) {
    const g = drag.current
    if (!g || g.id !== e.pointerId) return
    const release = e.type === 'pointerup'
    const dx = g.x - e.clientX
    const dy = Math.abs(g.y - e.clientY)
    if (!g.moved && dy >= 4 && dy >= Math.abs(dx)) return cancel(e)
    const ticks = tickOffset(dx, g.width)
    if (ticks) g.moved = true
    if (!g.moved && !release) return
    const delta = g.moved ? ticks : tickOffset(e.clientX - g.center, g.width)
    const next = moveTarget(g.start, delta)
    if (release) {
      finish()
      commit(() => next)
    } else {
      const exact = g.start + (dx * 100) / (g.width * tickPercent)
      setRest(Math.max(minTarget, Math.min(maxTarget, exact)) - next)
      preview(next)
    }
  }
  return (
    <div
      className="protein-ruler"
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
          e.key === 'Home' ? minTarget : e.key === 'End' ? maxTarget : moveTarget(current, n),
        )
      }}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        const { left, width } = e.currentTarget.getBoundingClientRect()
        drag.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          width,
          center: left + width / 2,
          start: target,
          moved: false,
        }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={pointer}
      onPointerUp={pointer}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
    >
      <div
        className="ruler-ticks"
        aria-hidden="true"
        data-dragging={rest === undefined ? undefined : ''}
        style={{ transform: `translateX(${-(rest ?? 0) * tickPercent}%)` }}
      >
        {offsets.map((offset) => {
          const value = target + offset
          if (value < minTarget || value > maxTarget) return null
          const major = value % 5 === 0
          const distance = Math.abs(offset)
          return (
            <i
              key={value}
              style={{ left: 50 + offset * tickPercent + '%', opacity: Math.min(1, (14 - distance) / 4) }}
              className={major ? 'major' : ''}
            >
              {major && distance >= 2 && distance <= 11 && <span>{value}</span>}
            </i>
          )
        })}
      </div>
    </div>
  )
}
