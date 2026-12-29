import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import ActionRow from './ActionRow'
import { useExchange } from './exchange'
import { packSize } from './label'
import { delta, metrics, type listing } from './math'
import { defaults, type Data, type Product, type Sort } from './model'
import { money } from './money'
import { useSwipe } from './swipe'
import { catName, decimal, Facts, packLabel, sorts } from './ui'
import './results.css'

type Props = {
  data: Data
  target: number
  rows: ReturnType<typeof listing>
  selected: Product
  category?: number
  /** Products an Undo just brought back. They return from where the swipe took them. */
  returned: string[]
  /** Stands above the first row and scrolls with it. */
  warning: ReactNode
  open: (p: Product) => void
  star: (id: string, on: boolean) => void
  remove: (ids: string[]) => void
  /** The rows picked so far while selecting several. A tap then picks a row instead of opening it. */
  ticked?: string[]
  tick: (ids?: string[]) => void
  sortBy: (sort: Sort) => void
  filter: (category?: number) => void
}

const missing = '–'
// The dock covers the end of the list, so a row behind it is out of sight.
const dock = 124

// Animate only rows that changed place. Selecting a product or turning the wheel moves nothing.
function useMotion(list: React.RefObject<HTMLElement | null>, returned: string[]) {
  const before = useRef<Map<string, number>>(undefined)
  const timer = useRef(0)
  useLayoutEffect(() => {
    const el = list.current!
    const rows = [...el.querySelectorAll<HTMLElement>('.row')]
    const now = new Map(rows.map((row) => [row.dataset.id!, row.offsetTop]))
    const old = before.current
    before.current = now
    if (!old || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let moved = false
    for (const row of rows) {
      const id = row.dataset.id!
      const from = old.get(id)
      const to = now.get(id)!
      if (from === to) continue
      moved = true
      const entrance = returned.includes(id) ? 'translateX(-60%)' : 'scale(.94)'
      row.animate(
        from === undefined
          ? [{ opacity: 0, transform: entrance }, {}]
          : [{ transform: `translateY(${from - to}px)` }, {}],
        { duration: from === undefined ? 360 : 420, easing: 'cubic-bezier(.2,.9,.25,1)' },
      )
    }
    if (!moved) return
    // Outlines around the stars would cut into rows that pass each other.
    el.dataset.moving = ''
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => delete el.dataset.moving, 430)
  })
}

// Selecting swaps the controls around the list. Keep the keyboard on a row instead of nowhere.
function useSelectionFocus(list: React.RefObject<HTMLElement | null>, selecting: boolean) {
  const before = useRef(selecting)
  useLayoutEffect(() => {
    if (before.current === selecting) return
    before.current = selecting
    if (!selecting && document.activeElement !== document.body) return
    const row = selecting ? '[aria-pressed=true]' : '[aria-current=true]'
    list.current!.querySelector<HTMLElement>(row)?.focus({ preventScroll: true })
  }, [selecting])
}

function compare(
  row: Product,
  reference: Product,
  energy: boolean,
  target: number,
  fx: Parameters<typeof delta>[3],
) {
  if (row.id === reference.id) return ''
  const gap = delta(row, reference, target, fx)
  const change = energy ? gap.calories : gap.cost
  if (!Number.isFinite(change)) return ''
  if (change === 0) return 'same'
  const size = Math.abs(change)
  const amount = energy ? (size < 1 ? '<1' : decimal(size, 0)) + ' kcal' : money(size, fx!.currency)
  return amount + (change < 0 ? ' less' : ' more')
}

export default function Results(props: Props) {
  const { data, target, rows, selected, category, returned, open, ticked, tick, sortBy, filter } = props
  const fx = useExchange()
  const list = useRef<HTMLDivElement>(null)
  const { sort } = data.settings
  const energy = sort === 'calories'
  const used = data.categories.filter((c) => data.products.some((p) => p.category === c.id))
  const ranked = rows.some(({ leads }) => leads)
  const selecting = !!ticked
  const picked = rows.filter(({ product }) => ticked?.includes(product.id)).length
  const all = picked === rows.length
  const several = data.products.length > 1
  useSwipe(list, props)
  useMotion(list, returned)
  useSelectionFocus(list, selecting)

  // Reveal an offscreen pack after adding, sorting or restoring. An ordinary tap never scrolls.
  useLayoutEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('.row[data-selected]')
    if (!row) return
    const { offsetTop: top, offsetHeight: height } = row
    const { scrollTop, clientHeight } = list.current!
    if (top + height <= scrollTop || top >= scrollTop + clientHeight - dock)
      row.scrollIntoView({ block: 'nearest' })
  }, [selected.id, sort, category])

  return (
    <section className="results" aria-label="Products">
      {several && selecting && (
        <div className="rank-head">
          <strong className="rank-by" role="status">
            {picked} selected
          </strong>
          <button className="scope" onClick={() => tick(all ? [] : rows.map(({ product }) => product.id))}>
            {all ? 'Select none' : 'Select all'}
          </button>
        </div>
      )}
      {several && !selecting && (
        <div className="rank-head">
          <label className="picker rank-by">
            {sorts[sort]}
            <ChevronDown size={20} />
            <select aria-label="Rank by" value={sort} onChange={(e) => sortBy(e.target.value as Sort)}>
              {Object.entries(sorts).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {used.length > 1 && (
            <label className="picker scope">
              <span>{category === undefined ? 'All products' : catName(data, category)}</span>
              <ChevronDown size={17} />
              <select
                aria-label="Category"
                value={category ?? ''}
                onChange={(e) => filter(e.target.value === '' ? undefined : Number(e.target.value))}
              >
                <option value="">All products</option>
                {used.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      <div
        ref={list}
        className="rank-list"
        data-selecting={selecting ? '' : undefined}
        role="group"
        aria-label={'Compared with ' + selected.name + ' for ' + target + ' g protein'}
      >
        {props.warning}
        {rows.map(({ product: p, leads }, i) => {
          const m = metrics(p, target, defaults, fx)
          const value = energy ? m.calories : m.cost
          const amount = !Number.isFinite(value)
            ? missing
            : energy
              ? decimal(value, 0) + ' kcal'
              : money(value, fx.currency)
          const gap = compare(p, selected, energy, target, fx)
          const current = !selecting && p.id === selected.id
          const isTicked = !!ticked?.includes(p.id)
          const starred = data.starred.includes(p.id)
          const facts = [packLabel(p, fx), packSize(p)]
          const label = [
            p.name,
            ...facts,
            amount === missing ? 'Not ranked' : amount + ' for ' + target + ' g protein',
            gap && (gap === 'same' ? 'Same as ' : gap + ' than ') + selected.name,
            leads && sorts[sort],
            starred && 'Starred',
          ]
          return (
            <ActionRow
              key={p.id}
              id={p.id}
              starred={starred}
              selected={current}
              ticked={isTicked}
              leads={leads}
              tall={ranked && i === 0}
            >
              <button
                className="ranked"
                aria-current={selecting ? undefined : current}
                aria-pressed={selecting ? isTicked : undefined}
                aria-haspopup={current ? 'dialog' : undefined}
                aria-label={label.filter(Boolean).join(', ')}
                onClick={() => {
                  if (!ticked) open(p)
                  else tick(isTicked ? ticked.filter((id) => id !== p.id) : [...ticked, p.id])
                }}
              >
                <span className="identity">
                  <strong className="name">{p.name}</strong>
                  <small className="shelf facts">
                    <Facts parts={facts} />
                  </small>
                </span>
                <span className="numbers">
                  <strong className="amount" data-wide={amount.length > 8 || undefined}>
                    {amount}
                  </strong>
                  <small className="gap" data-less={gap.endsWith('less') || undefined}>
                    {gap}
                  </small>
                </span>
              </button>
            </ActionRow>
          )
        })}
      </div>
    </section>
  )
}
