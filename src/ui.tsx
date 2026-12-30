import { Button } from '@/components/ui/button'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, X } from 'lucide-react'
import type { Data, Product, Sort } from './model'
import { packPrice } from './math'
import { decimalText, moneyFromCents, money, type Exchange } from './money'

type DialogProps = {
  view?: string
  /** Stands above whatever the sheet shows, and never scrolls away. */
  notice: ReactNode
  close: () => void
  children: ReactNode
}
/** The one modal surface. Its views replace each other, so moving between tasks never stacks sheets. */
export function Dialog({ view, notice, close, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    el.querySelector<HTMLElement>('#sheet-title')?.focus({ preventScroll: true })
    // Close before React removes it. That returns focus to the control that opened the sheet.
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      data-view={view}
      aria-labelledby="sheet-title"
      onCancel={(e) => {
        if (e.target !== ref.current) return
        e.preventDefault()
        close()
      }}
      onClose={(e) => {
        if (e.target !== ref.current) return
        // Chrome skips the cancel event on a second Escape. Going back must still show the earlier view.
        close()
        requestAnimationFrame(() => {
          if (ref.current && !ref.current.open) ref.current.showModal()
        })
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      {notice}
      {children}
    </dialog>
  )
}

type PanelProps = {
  title: string
  /** Ignore taps on and around the sheet. */
  quiet?: boolean
  close: () => void
  back?: () => void
  actions?: ReactNode
  footer?: ReactNode
  children: ReactNode
}

export function Panel({ title, quiet, close, back, actions, footer, children }: PanelProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  const body = useRef<HTMLDivElement>(null)
  // The keyboard, a new Save bar and an error all take space. Keep the field being typed in above them.
  useEffect(() => {
    const view = body.current!
    const observer = new ResizeObserver(() => {
      const field = document.activeElement?.closest('input, select')
      if (field && view.contains(field))
        (field.closest('.field') ?? field).scrollIntoView({ block: 'nearest' })
    })
    for (const el of [view, ...view.children]) observer.observe(el)
    return () => observer.disconnect()
  }, [])
  // Start at the title. That announces the view and keeps the on-screen keyboard closed.
  useLayoutEffect(() => heading.current?.focus({ preventScroll: true }), [])
  return (
    <section className="panel" data-quiet={quiet || undefined}>
      <header className="sheet-head">
        {back && (
          <Button variant="secondary" size="icon" className="round" aria-label="Back" onClick={back}>
            <ArrowLeft />
          </Button>
        )}
        <h2 id="sheet-title" tabIndex={-1} ref={heading}>
          {title}
        </h2>
        {actions}
        {!back && (
          <Button variant="secondary" size="icon" className="round" aria-label="Close" onClick={close}>
            <X />
          </Button>
        )}
      </header>
      <div className="sheet-body" ref={body}>
        {children}
      </div>
      {footer && <div className="sheet-foot">{footer}</div>}
    </section>
  )
}

export function Sheet({ close, notice, ...panel }: Omit<PanelProps, 'back'> & Pick<DialogProps, 'notice'>) {
  return (
    <Dialog close={close} notice={notice}>
      <Panel close={close} {...panel} />
    </Dialog>
  )
}

type MessageProps = { text: string; growing?: boolean; undo?: () => void; done: () => void }
/** Stays for 7 seconds, and for as long as it has focus or is about to cover more. */
export function UndoMessage({ text, growing, undo, done }: MessageProps) {
  const [focused, hold] = useState(false)
  const held = focused || growing
  const finish = useRef(done)
  finish.current = done
  useEffect(() => {
    if (held) return
    const timer = window.setTimeout(() => finish.current(), 7000)
    return () => clearTimeout(timer)
  }, [held, text])
  return (
    <div className="toast" role="status" onFocus={() => hold(true)} onBlur={() => hold(false)}>
      <span>{text}</span>
      {undo && <button onClick={undo}>Undo</button>}
    </div>
  )
}

// In a browser tab, the installed app can keep its products apart from this list. On iPhone it always does.
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches
export const sorts: Record<Sort, string> = {
  cost: 'Cheapest',
  calories: 'Leanest',
  balanced: 'Best balance',
}
export const catName = (data: Data, id: number) =>
  data.categories.find((c) => c.id === id)?.name ?? 'Choose category'
export const decimal = (n: number, digits = 1) => decimalText(n, digits)
export function packLabel(p: Product, fx: Exchange) {
  if (!p.priceCents) return 'No price'
  const amount = packPrice(p, fx)
  return p.priceCurrency === fx.currency || !Number.isFinite(amount)
    ? moneyFromCents(p.priceCents, p.priceCurrency)
    : money(amount, fx.currency)
}
/** Facts on one line. When space runs out, the last ones go before the first is cut. */
export const Facts = ({ parts }: { parts: string[] }) =>
  parts.map((part, i) => (
    <span key={i}>
      {i > 0 && ' · '}
      {part}
    </span>
  ))
/** Food for the target, or a number of packs when the label has no weight. */
export function portion(foodGrams: number, packs: number) {
  if (Number.isFinite(foodGrams)) return decimal(foodGrams, 0) + ' g to eat'
  if (!Number.isFinite(packs)) return ''
  const count = +packs.toFixed(2)
  return (count === 0 ? '<' + decimalText(0.01) : decimalText(count)) + (count === 1 ? ' pack' : ' packs')
}
export function Credit({ url, inline = false }: { url?: string; inline?: boolean }) {
  const Tag = inline ? 'span' : 'small'
  return (
    <Tag>
      <a href={url || 'https://world.openfoodfacts.org/'} target="_blank" rel="noreferrer">
        Open Food Facts
      </a>{' '}
      (
      <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">
        ODbL
      </a>
      )
    </Tag>
  )
}
