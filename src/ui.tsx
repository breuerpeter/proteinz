import { Button } from '@/components/ui/button'
import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronDown, Star, X } from 'lucide-react'
import type { Data, Product, Sort } from './model'
import { remove } from './draft'
import { packPrice } from './math'
import { decimalText, moneyFromCents, money, type Exchange } from './money'

type SheetProps = {
  title: string
  close: () => void
  children: ReactNode
  footer?: ReactNode
}

export function Sheet({ title, close, children, footer }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section>
        <div className="line">
          <h2>{title}</h2>
          <Button variant="ghost" size="icon" aria-label="Close" onClick={close}>
            <X />
          </Button>
        </div>
        {footer ? <div className="sheet-body">{children}</div> : children}
        {footer}
      </section>
    </dialog>
  )
}
export const sorts = { cost: 'Cost', calories: 'Calories', balanced: 'Balanced' }
export function SortPicker({ sort, change }: { sort: Sort; change: (sort: Sort) => void }) {
  return (
    <label className="picker">
      By {sorts[sort].toLowerCase()}
      <ChevronDown size={16} />
      <select aria-label="Rank by" value={sort} onChange={(e) => change(e.target.value as Sort)}>
        {Object.entries(sorts).map(([v, n]) => (
          <option key={v} value={v}>
            {n}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Preferred({ active }: { active: boolean }) {
  return active ? (
    <Star size={15} className="star" fill="currentColor" aria-label="Preferred" role="img" />
  ) : null
}
export const day = (date: string | null) =>
  date
    ? new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Date unknown'
export const catName = (data: Data, id: number) =>
  data.categories.find((c) => c.id === id)?.name ?? 'Choose category'
export const decimal = (n: number, digits = 1) => decimalText(n, digits)
export function packLabel(p: Product, fx: Exchange, includeOriginal = false) {
  const original = moneyFromCents(p.priceCents, p.priceCurrency)
  const amount = packPrice(p, fx)
  if (!p.priceCents) return '—'
  if (p.priceCurrency === fx.currency || !Number.isFinite(amount)) return original
  const converted = money(amount, fx.currency)
  return includeOriginal ? converted + ' (' + original + ')' : converted
}
export const preferred = (data: Data, p: Product) => data.preferred[p.category] === p.id
export type Write = (data: Data) => Promise<boolean>
export async function deleteProduct(data: Data, product: Product, write: Write) {
  return confirm('Delete ' + product.name + ' from this device?') && write(remove(data, product.id))
}
export const isOffProduct = (url: string) => /^https:\/\/world\.openfoodfacts\.org\/product\/\d+$/.test(url)
export function Credit({ url = '', inline = false }: { url?: string; inline?: boolean }) {
  const Tag = inline ? 'span' : 'small'
  return (
    <Tag>
      <a href={isOffProduct(url) ? url : 'https://world.openfoodfacts.org/'} target="_blank" rel="noreferrer">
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
