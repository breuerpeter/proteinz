import { Pencil, Star, Trash2 } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { Button } from '@/components/ui/button'
import type { Product } from './model'
import './action-row.css'

export type RowActions = {
  edit: (row: Product) => void
  star: (row: Product) => void
  remove: (row: Product) => void
}

type Reveal = { id: string; side: 'left' | 'right' }

export function useRevealedRow() {
  const [open, reveal] = useState<Reveal>()
  useEffect(() => {
    if (!open) return
    const abort = new AbortController()
    const { signal } = abort
    const close = () => reveal(undefined)
    const outside = (e: Event) => {
      if (!(e.target instanceof Element && e.target.closest('.rank-row'))) close()
    }
    document.addEventListener('pointerdown', outside, { signal, capture: true })
    document.addEventListener('focusin', outside, { signal })
    document.addEventListener('scroll', close, { signal, capture: true })
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') close()
      },
      { signal },
    )
    return () => abort.abort()
  }, [open])
  return { open, reveal }
}

type Props = ReturnType<typeof useRevealedRow> & {
  row: Product
  current: boolean
  onTrip: boolean
  starLabel?: string
  actions?: RowActions
  busy: boolean
  children: ReactNode
}

type Gesture = { id: number; x: number; y: number; width: number; dragging: boolean }

export default function ActionRow({
  row,
  current,
  onTrip,
  starLabel,
  actions,
  busy,
  children,
  open,
  reveal,
}: Props) {
  const gesture = useRef<Gesture | null>(null)
  const moved = useRef(false)
  const [drag, setDrag] = useState<number>()
  const side = open?.id === row.id ? open.side : undefined
  const amount = drag ?? (side === 'right' ? 1 : side === 'left' ? -1 : 0)
  // React's touchmove listener is passive. Cancel only a claimed horizontal swipe,
  // or a fast flick can start browser momentum and swallow the next action tap.
  const bindTouch = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    function preventFling(e: TouchEvent) {
      if (e.cancelable && e.touches.length === 1 && gesture.current?.dragging) e.preventDefault()
    }
    el.addEventListener('touchmove', preventFling, { passive: false })
    return () => el.removeEventListener('touchmove', preventFling)
  }, [])
  function down(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0) return
    moved.current = false
    gesture.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      width: e.currentTarget.clientWidth,
      dragging: false,
    }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current
    if (g?.id !== e.pointerId) return
    const dx = e.clientX - g.x
    const dy = e.clientY - g.y
    if (!g.dragging) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return
      moved.current = true
      if (!actions || Math.abs(dx) <= Math.abs(dy) * 1.3) return cancel()
      g.dragging = true
      e.currentTarget.setPointerCapture(e.pointerId)
      if (!side && open) reveal(undefined)
    }
    const leftWidth = g.width * 0.43
    const offset = dx + (side === 'right' ? 94 : side === 'left' ? -leftWidth : 0)
    const progress = offset / (offset > 0 ? 94 : leftWidth)
    setDrag(Math.max(side === 'right' ? 0 : -1, Math.min(starLabel && side !== 'left' ? 1 : 0, progress)))
  }
  function cancel() {
    gesture.current = null
    setDrag(undefined)
    reveal(undefined)
  }
  function release(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current
    if (g?.id !== e.pointerId) return
    gesture.current = null
    setDrag(undefined)
    const dx = e.clientX - g.x
    if (!g.dragging || Math.abs(dx) < 36) return
    const next = dx > 0 ? 'right' : 'left'
    if ((side && side !== next) || (next === 'right' && !starLabel)) return cancel()
    reveal({ id: row.id, side: next })
  }
  return (
    <div
      ref={actions && bindTouch}
      className="rank-row"
      data-side={amount > 0 ? 'right' : amount < 0 ? 'left' : undefined}
      data-dragging={drag !== undefined || undefined}
      style={{ '--reveal': Math.abs(amount) } as CSSProperties}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={release}
      onPointerLeave={(e) => {
        const g = gesture.current
        if (g?.id === e.pointerId && !g.dragging) gesture.current = null
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={(e) => {
        // A touch starts captured on the child under the finger. Ignore its transfer to this row.
        if (e.target === e.currentTarget && gesture.current?.id === e.pointerId) cancel()
      }}
      onClickCapture={(e) => {
        if (moved.current && e.detail) return e.stopPropagation()
        if (open && !(e.target as Element).closest('.row-tray')) {
          e.stopPropagation()
          cancel()
        }
      }}
    >
      {children}
      {current && actions && (
        <Button
          variant="link"
          className="edit-offer"
          inert={!!side}
          aria-label="Edit label"
          aria-haspopup="dialog"
          onClick={() => actions.edit(row)}
        >
          <Pencil /> {row.priceCents ? 'Edit' : 'Enter price'}
        </Button>
      )}
      {actions && amount !== 0 && (
        <div
          className="row-tray"
          inert={!side || drag !== undefined}
          role="group"
          aria-label={row.name}
          onClick={(e) => {
            e.currentTarget.parentElement
              ?.querySelector<HTMLButtonElement>('.ranked')
              ?.focus({ preventScroll: true })
            cancel()
          }}
        >
          {amount > 0 ? (
            <Button className="row-star" disabled={busy} onClick={() => actions.star(row)}>
              <Star fill={starLabel === 'Unstar' ? 'none' : 'currentColor'} /> {starLabel}
            </Button>
          ) : (
            <>
              <Button className="row-change" aria-haspopup="dialog" onClick={() => actions.edit(row)}>
                <Pencil /> Edit
              </Button>
              <Button className="row-remove" disabled={busy} onClick={() => actions.remove(row)}>
                <Trash2 /> {onTrip ? 'Remove' : 'Delete'}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
