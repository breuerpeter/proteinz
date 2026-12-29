import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { ChevronRight, Delete } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Draft } from './draft'
import { useExchange } from './exchange'
import { packSize } from './label'
import { delta, limit, metrics, packPrice, rank } from './math'
import { defaults, type Data, type Product } from './model'
import { money, moneyFromCents, priceStep, type Currency } from './money'
import { CurrencySelect } from './Settings'
import { catName, decimal, Panel } from './ui'

const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'Backspace']
const maxDigits = 1e11

type Props = {
  draft: Draft
  data: Data
  category?: number
  problem: ReactNode
  busy: boolean
  set: (draft: Draft) => void
  close: () => void
  back?: () => void
  /** Open the full label of a product that is already on the list. */
  label?: () => void
  chooseCurrency: (currency: Currency) => void
  done: () => void
}

/** The amount fills from its last digit, like a till, so no decimal point is ever needed. */
export default function Keypad(props: Props) {
  const { draft, data, category, problem, busy, set, close, back, label, chooseCurrency, done } = props
  const { p, base } = draft
  const fx = useExchange()
  const { currency, currencyPending: pending, targetGrams: target } = data.settings
  const step = priceStep(currency)
  // The first digit replaces an earlier price. Until then the stored amount stays untouched.
  const [typed, type] = useState(false)
  const converted = !typed && !!p.priceCents && p.priceCurrency !== currency
  const shown = converted ? packPrice(p, fx) * 100 : p.priceCents
  const known = Number.isFinite(shown)
  const m = metrics(p, target, defaults, fx)

  // Judge the pack within the category in view, unless it belongs elsewhere.
  const within = category === p.category ? category : undefined
  const pool = data.products.filter((row) => within === undefined || row.category === within)
  const others = pool.filter((row) => row.id !== p.id)
  const best: Product | undefined = rank(others, null, 'cost', defaults, fx, target)[0]?.product
  const gap = best ? delta(p, best, target, fx).cost : NaN
  const max = limit(p, pool, fx)

  function press(key: string) {
    if (pending) return
    const current = typed || key === 'Backspace' ? Math.round((known ? shown : 0) / step) : 0
    const next = key === 'Backspace' ? Math.floor(current / 10) : current * 10 + Number(key)
    if (next >= maxDigits) return
    type(true)
    set({ ...draft, changed: true, p: { ...p, priceCurrency: currency, priceCents: next * step } })
  }
  const keyboard = useEffectEvent((e: KeyboardEvent) => {
    const target = e.target as HTMLElement
    if (e.altKey || e.ctrlKey || e.metaKey || target.closest('select, a')) return
    if (/^\d$/.test(e.key) || e.key === 'Backspace') press(e.key)
    else if (e.key === 'Enter' && !e.repeat && (target.closest('.keys') || !target.closest('button'))) {
      if (!busy) done()
    } else return
    e.preventDefault()
  })
  useEffect(() => {
    const listen = (e: KeyboardEvent) => keyboard(e)
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])

  const amount = known
    ? converted
      ? money(shown / 100, currency)
      : moneyFromCents(p.priceCents, currency)
    : '–'
  const facts = p.grams
    ? packSize(p) + (Number.isFinite(m.packProtein) ? ' · ' + decimal(m.packProtein) + ' g protein' : '')
    : packSize(p)
  return (
    <Panel
      title={p.name || 'Shelf price'}
      close={close}
      back={back}
      footer={
        <Button className="big" disabled={busy} onClick={done}>
          {p.priceCents ? 'Done' : base?.priceCents ? 'Remove price' : 'Skip price'}
        </Button>
      }
    >
      {problem}
      {label ? (
        <Button variant="link" className="pack-link" aria-label={'Label, ' + facts} onClick={label}>
          {facts} <ChevronRight />
        </Button>
      ) : (
        <p className="pack-facts">{facts}</p>
      )}
      {pending ? (
        <label className="currency-first">
          <span>Which currency are the prices in?</span>
          <CurrencySelect onChange={chooseCurrency} />
        </label>
      ) : (
        <>
          <output
            className="till"
            aria-label={'Shelf price (' + currency + ')'}
            data-empty={!p.priceCents || undefined}
            data-earlier={(!typed && !!p.priceCents) || undefined}
            data-length={amount.length > 13 ? 'long' : amount.length > 8 ? 'medium' : undefined}
          >
            {amount}
          </output>
          <div className="live" role="status">
            {p.priceCents ? (
              <>
                {Number.isFinite(m.cost) && (
                  <span>
                    <b>{money(m.cost, currency)}</b> for {target} g protein
                  </span>
                )}
                {converted ? (
                  <span>Saved as {moneyFromCents(p.priceCents, p.priceCurrency)}</span>
                ) : gap > 0 ? (
                  <span>
                    {money(gap, currency)} more than {best.name}
                  </span>
                ) : (
                  gap <= 0 && (
                    <strong className="win">
                      {gap < 0 ? 'Cheapest' : 'Ties for cheapest'}
                      {within === undefined ? ' on your list' : ' in ' + catName(data, within)}
                    </strong>
                  )
                )}
              </>
            ) : max ? (
              <strong className="win">Best value up to {moneyFromCents(max, currency)}</strong>
            ) : (
              <span>Type the price on the shelf</span>
            )}
          </div>
          <div className="keys">
            {digits.map((key) =>
              key ? (
                <button
                  key={key}
                  aria-label={key === 'Backspace' ? 'Delete digit' : undefined}
                  onClick={() => press(key)}
                >
                  {key === 'Backspace' ? <Delete size={26} /> : key}
                </button>
              ) : (
                <span key="gap" />
              ),
            )}
          </div>
        </>
      )}
    </Panel>
  )
}
