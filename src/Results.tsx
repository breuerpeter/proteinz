import { productSearch } from './productSearch'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Item, ItemGroup } from '@/components/ui/item'
import { Info, Search, Star, X } from 'lucide-react'
import ActionRow, { useRevealedRow, type RowActions } from './ActionRow'
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { type Data, type Product, type Sort, nutrients } from './model'
import { delta, metrics, percent, rank, relativeScore, threshold, validPrice } from './math'
import { labelUnit } from './label'
import { decimalText, moneyFromCents, money, priceStep, priceText, symbol } from './money'
import { kjOrigin } from './lookup'
import { useExchange } from './exchange'
import {
  catName,
  Credit,
  packLabel,
  day,
  decimal,
  isOffProduct,
  preferred,
  Preferred,
  Sheet,
  SortPicker,
} from './ui'
import './results.css'

type Props = {
  p: Product
  data: Data
  trip: Product[]
  example: boolean
  actions: RowActions
  problem: ReactNode
  busy: boolean
  sortBy: (s: Sort) => void
  choose: (p: Product) => void
}

function size(p: Product) {
  if (p.grams) return decimalText(+p.grams.toFixed(3)) + ' g pack'
  return p.servings && p.servings !== 1 ? decimalText(p.servings) + ' servings' : '1 pack'
}
function portion(p: Product, grams: number, packs: number) {
  if (p.grams) return decimal(grams, 0) + ' g portion'
  const count = +packs.toFixed(2)
  return (count === 0 ? '<' + decimalText(0.01) : decimalText(count)) + (count === 1 ? ' pack' : ' packs')
}
function signed(n: number, value: string) {
  return Number.isFinite(n) ? (n < 0 ? '−' : n > 0 ? '+' : '') + value : '—'
}
function direction(n: number) {
  return n > 0 ? 'more' : n < 0 ? 'less' : 'equal'
}
function magnitude(n: number) {
  const x = Math.abs(n)
  if (x > 0 && x < 0.01) return '<' + decimalText(0.01)
  return decimal(x, !x || x >= 1 ? 0 : x >= 0.1 ? 1 : 2)
}

// Keep the secondary comparisons together in the same sheet as the full label.
function ComparisonTable({ p, data, others }: Pick<Props, 'p' | 'data'> & { others: Product[] }) {
  const fx = useExchange()
  const { targetGrams: t, weights } = data.settings
  const base = metrics(p, t, weights, fx)
  function change(n: number, from: number) {
    return signed(n, decimal(Math.abs(percent(n, from))))
  }
  return (
    <div className="table">
      <h3>
        Relative to {p.name} · {t} g protein
      </h3>
      <table>
        <thead>
          <tr>
            <th>Product</th>
            <th>Cost (%)</th>
            <th>kcal (%)</th>
            <th>Food (g)</th>
            <th>Balanced index</th>
          </tr>
        </thead>
        <tbody>
          {others.map((row) => {
            const d = delta(row, p, t, fx)
            return (
              <tr key={row.id}>
                <th scope="row">
                  {row.name}
                  <small>{size(row)}</small>
                </th>
                <td>{change(d.cost, base.cost)}</td>
                <td>{change(d.calories, base.calories)}</td>
                <td>{signed(d.foodGrams, magnitude(d.foodGrams))}</td>
                <td>{decimal(relativeScore(row, p, weights, fx))}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <small>
        Higher Balanced scores fit your weights better. The selected product scores 100 when available.
      </small>
      <small>
        Cost differences below {money(priceStep(fx.currency) / 100, fx.currency)} count as equal. Pack limits
        round down to the last payable price.
      </small>
    </div>
  )
}
const adjusted = (p: Product, q: number) =>
  p.diaas === null || p.diaasConfidence === null ? 'Unknown' : decimal(q * 100)
export const labels = {
  salt: 'Salt',
  fiber: 'Fiber',
  fat: 'Fat',
  saturatedFat: 'Saturated fat',
  carbohydrate: 'Carbohydrate',
  sugars: 'Sugars',
  diaas: 'DIAAS',
  diaasConfidence: 'DIAAS confidence (%)',
  leucineMgPerG: 'Leucine (mg/g protein)',
  leucineConfidence: 'Leucine confidence (%)',
}
function Facts({
  p,
  data,
  trip,
  example,
  children,
}: Pick<Props, 'p' | 'data' | 'trip' | 'example'> & { children: React.ReactNode }) {
  const { targetGrams: t, weights } = data.settings
  const fx = useExchange()
  const m = metrics(p, t, weights, fx)
  const [expanded, setExpanded] = useState<string>()
  const help: Record<string, string> = {
    DIAAS:
      'DIAAS estimates protein quality. ' +
      (p.origins.diaas === 'Edited'
        ? 'You edited this value.'
        : 'Estimates use the selected category. Change yours in Edit label.'),
    'DIAAS confidence':
      'Lower confidence pulls the score toward 100. At 100% the full DIAAS counts. At 0% it has no effect.',
    'Adjusted DIAAS':
      'Balanced uses this score for quality. If DIAAS or its confidence is missing, quality is neutral (100).',
    Leucine:
      (p.origins.leucineMgPerG === 'Starter override'
        ? 'This estimate comes from the product label.'
        : p.origins.leucineMgPerG === 'Edited'
          ? 'You edited this value.'
          : 'Estimates use the selected category.') + ' Leucine does not affect rankings.',
    'Leucine confidence': 'This records how reliable the estimate seems. It does not change the amount.',
  }
  const missing = nutrients.filter((key) => p[key] === null)
  const details = [
    ['Brand', p.brand],
    ['Barcode', p.barcode],
    ['Retailer', p.retailer],
    ['Notes', p.notes],
  ].filter(([, value]) => value.trim())
  const facts: [string, string | number][] = [
    ['Category', catName(data, p.category)],
    ['Pack', size(p) + (p.basis === 'as sold' ? '' : ' · ' + p.basis)],
    ['Shelf price', p.priceCents ? packLabel(p, fx, true) : 'No price'],
    ['Cost per ' + t + ' g protein', money(m.cost, fx.currency)],
    ['Protein per pack', decimal(m.packProtein) + ' g'],
    [
      'Protein per ' + (fx.currency === 'EUR' ? 'euro' : fx.currency),
      Number.isFinite(m.x) ? decimal(m.x, m.x < 1 ? 4 : 1) + ' g' : '—',
    ],
    ['Protein per 100 kcal', Number.isFinite(m.y) ? decimal(m.y) + ' g' : '—'],
    ['DIAAS', p.diaas === null ? 'Unknown' : decimalText(p.diaas)],
    ['DIAAS confidence', p.diaasConfidence === null ? 'Unknown' : decimalText(p.diaasConfidence) + '%'],
    ['Adjusted DIAAS', adjusted(p, m.q)],
    ['Leucine', p.leucineMgPerG === null ? 'Unknown' : decimalText(p.leucineMgPerG) + ' mg/g protein'],
    ['Leucine confidence', p.leucineConfidence === null ? 'Unknown' : decimalText(p.leucineConfidence) + '%'],
    [
      'Leucine per ' + t + ' g protein',
      Number.isFinite(m.leucineGrams) ? decimal(m.leucineGrams, 2) + ' g' : 'Unknown',
    ],
  ]
  return (
    <div className="detail">
      <div className="fact-heading">
        <h3>{p.name}</h3>
        {children}
      </div>
      <small>
        {example ? 'Example' : trip.some((row) => row.id === p.id) ? 'This trip' : day(p.priceConfirmedAt)}
      </small>
      <dl>
        {facts.map(([key, v]) => (
          <div key={key}>
            <dt>
              {help[key] ? (
                <button
                  aria-label={'About ' + key}
                  aria-expanded={expanded === key}
                  onClick={() => setExpanded(expanded === key ? undefined : key)}
                >
                  {key}
                  <Info size={15} aria-hidden="true" />
                </button>
              ) : (
                key
              )}
            </dt>
            <dd>
              {v}
              {key === 'Protein per 100 kcal' && p.origins.kcal === kjOrigin && (
                <small>Energy converted from kJ</small>
              )}
            </dd>
            {expanded === key && <dd className="fact-help">{help[key]}</dd>}
          </div>
        ))}
      </dl>
      <h3>
        {labelUnit(p)} {p.servings ? '' : p.basis}
      </h3>
      <dl>
        <div>
          <dt>Protein</dt>
          <dd>{decimalText(p.protein)} g</dd>
        </div>
        {!!p.kcal && (
          <div>
            <dt>Energy</dt>
            <dd>{decimalText(p.kcal)} kcal</dd>
          </div>
        )}
        {nutrients.map(
          (key) =>
            p[key] !== null && (
              <div key={key}>
                <dt>{labels[key]}</dt>
                <dd>
                  {typeof p[key] === 'number'
                    ? decimalText(p[key])
                    : '<' + decimalText(Number(p[key].slice(1)))}{' '}
                  g
                </dd>
              </div>
            ),
        )}
      </dl>
      {missing.length > 0 && <small>Not listed · {missing.map((key) => labels[key]).join(', ')}</small>}
      {details.length > 0 && (
        <>
          <h3>Product details</h3>
          <dl>
            {details.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {p.importedAt && (
        <p>
          Imported {day(p.importedAt)} · <Credit url={p.url} inline />
        </p>
      )}
      {p.url && /^https:\/\//i.test(p.url) && !(p.importedAt && isOffProduct(p.url)) && (
        <a target="_blank" rel="noreferrer" href={p.url}>
          Product source ↗
        </a>
      )}
    </div>
  )
}

type RowProps = {
  row: Product
  position: string
  open: () => void
} & Pick<Props, 'data' | 'p'>

function ProductRow({ row, position, open, data, p }: RowProps) {
  const fx = useExchange()
  const { targetGrams: t, weights } = data.settings
  const current = row.id === p.id
  const m = metrics(row, t, weights, fx)
  const amount = money(m.cost, fx.currency)
  const energy = Number.isFinite(m.calories) ? decimal(m.calories, 0) + ' kcal' : ''
  const serving = portion(row, m.foodGrams, t / m.packProtein)
  const shelf = row.priceCents ? packLabel(row, fx) : 'No price'
  const favorite = preferred(data, row)
  // Every comparison reads from this row to the selected product, including the pack limit.
  const gap = current ? null : delta(row, p, t, fx)
  const max = current ? NaN : threshold(row, p, fx).max
  const limit = validPrice(max) ? 'Pay up to ' + moneyFromCents(max, fx.currency) : ''
  const costGap =
    gap && Number.isFinite(gap.cost)
      ? gap.cost === 0
        ? 'Same'
        : signed(gap.cost, money(Math.abs(gap.cost), fx.currency))
      : ''
  const kcalGap = gap && Number.isFinite(gap.calories) ? signed(gap.calories, magnitude(gap.calories)) : ''
  // The absolute cost already carries the currency. Omit only the repeated prefix on wide amounts.
  const shortGap =
    gap && costGap.length > 7 ? signed(gap.cost, priceText(Math.abs(gap.cost), fx.currency)) : costGap
  const description = [
    position && position !== '—' ? 'Rank ' + position : '',
    favorite ? 'Favorite' : '',
    row.priceCents ? 'Shelf price ' + packLabel(row, fx, true) : 'No price',
    limit,
    'Per ' + t + ' g protein',
    amount,
    energy,
    serving,
    current ? '' : 'Compared with ' + p.name,
    costGap && costGap + ' cost',
    kcalGap && kcalGap + ' kcal',
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Item asChild>
      <button
        className="ranked"
        data-id={row.id}
        aria-current={current}
        aria-haspopup={current ? 'dialog' : undefined}
        aria-label={(current ? 'Nutrition & sources · ' : 'Select ') + row.name + ' · ' + size(row)}
        aria-description={description}
        onClick={open}
      >
        <span className="rank-number">{position}</span>
        <span className="identity">
          <span className="row-title">
            <strong className="name">{row.name}</strong>
            <Preferred active={favorite} />
          </span>
          <span className="pack-facts" data-wide={shelf.length + size(row).length > 20}>
            <span className="shelf">{shelf}</span> /{' '}
            <span className="facts">{shelf.length > 8 ? size(row).replace(' g pack', ' g') : size(row)}</span>
          </span>
          <span className="pack" data-wide={limit.length > 21}>
            {limit}
          </span>
        </span>
        <span className="numbers">
          <span className="bill">
            <span className="delta" data-dir={direction(gap?.cost ?? 0)}>
              {shortGap}
            </span>
            <strong className="cost" data-wide={amount.length > 6}>
              {amount.replace('\u00a0', ' ')}
            </strong>
          </span>
          <span className="calories">
            <span className="difference" data-dir={direction(gap?.calories ?? 0)}>
              {kcalGap}
            </span>
            <span className="kcal">{energy}</span>
          </span>
          <span className="portion">{serving}</span>
        </span>
      </button>
    </Item>
  )
}

export default function Results({ p, data, trip, example, choose, sortBy, actions, problem, busy }: Props) {
  const fx = useExchange()
  const [factsId, showFacts] = useState<string>()
  if (factsId && factsId !== p.id) showFacts(undefined)
  const [inCategory, filter] = useState(false)
  const [search, setSearch] = useState<{ query: string; selected: string }>()
  const searchButton = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const swipe = useRevealedRow()
  const { sort, weights, targetGrams: t } = data.settings
  const { products } = data
  const tripIds = new Set(trip.map((item) => item.id))
  function starLabel(row: Product) {
    if (example || products.length < 2 || !row.priceCents || data.settings.currencyPending) return
    return preferred(data, row) ? 'Unstar' : tripIds.has(row.id) ? 'Save & star' : 'Star'
  }
  const scopes = products.some((row) => row.category !== p.category)
  const categoryOnly = scopes && inCategory
  const scope = categoryOnly ? products.filter((row) => row.category === p.category) : products
  // Rank the whole scope before applying search. An unranked item keeps its place at the end.
  const ranked = rank(scope, null, sort, weights, fx, t)
  const positions = new Map(ranked.map(({ product, rank }) => [product.id, rank]))
  const rows = [...ranked.map(({ product }) => product), ...scope.filter((row) => !positions.has(row.id))]
  const query = search?.query.trim()
  const matches = productSearch(data, query ?? '')
  // Retain the starting reference for context. Replacing it on each tap could remove
  // a non-matching row under the shopper's finger and move every subsequent result.
  const shown = query ? rows.filter((row) => row.id === search?.selected || matches(row)) : rows
  if (search && (products.length < 2 || !shown.some((row) => row.id === p.id))) setSearch(undefined)

  // Reveal an offscreen pack after Add or restore. Even a partially visible row
  // can be selected in place, so never recenter the list on an ordinary tap.
  useLayoutEffect(() => {
    const box = list.current?.getBoundingClientRect()
    const active = list.current?.querySelector('[aria-current=true]')
    if (!active || !box) return
    const row = active.getBoundingClientRect()
    if (row.bottom <= box.top || row.top >= box.bottom) active.scrollIntoView({ block: 'nearest' })
  }, [p.id, sort, categoryOnly, !!search])
  function closeSearch() {
    setSearch(undefined)
    requestAnimationFrame(() => searchButton.current?.focus({ preventScroll: true }))
  }
  return (
    <section className="results scoreboard" aria-label="Rankings">
      {products.length > 1 && (
        <div className="rank-head">
          {search ? (
            <>
              <Input
                type="search"
                autoFocus
                aria-label="Search products"
                placeholder={categoryOnly ? 'Search in ' + catName(data, p.category) : 'Search products'}
                value={search.query}
                onChange={(e) => setSearch({ query: e.target.value, selected: p.id })}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') closeSearch()
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
              />
              <Button variant="ghost" size="icon" aria-label="Close search" onClick={closeSearch}>
                <X />
              </Button>
            </>
          ) : (
            <>
              {scopes ? (
                <div className="segments" role="group" aria-label="Ranking scope">
                  <button className="scope" aria-pressed={categoryOnly} onClick={() => filter(true)}>
                    <span>{catName(data, p.category)}</span>
                  </button>
                  <button
                    className="scope"
                    aria-pressed={!categoryOnly}
                    aria-label="All products"
                    onClick={() => filter(false)}
                  >
                    All
                  </button>
                </div>
              ) : (
                <h2>{example ? 'Example' : catName(data, p.category)}</h2>
              )}
              <SortPicker sort={sort} change={sortBy} />
              {!example && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Search products"
                  ref={searchButton}
                  onClick={() => setSearch({ query: '', selected: p.id })}
                >
                  <Search />
                </Button>
              )}
            </>
          )}
        </div>
      )}
      <ItemGroup
        ref={list}
        className="rank-list"
        data-code={symbol(fx.currency) === fx.currency}
        role="group"
        aria-label={'Compared with ' + p.name + ' per ' + t + ' g protein'}
        style={{ '--rank-digits': String(scope.length).length } as CSSProperties}
      >
        {shown.map((row) => {
          const current = row.id === p.id
          return (
            <ActionRow
              key={row.id}
              row={row}
              current={current}
              onTrip={tripIds.has(row.id)}
              starLabel={starLabel(row)}
              actions={example ? undefined : actions}
              busy={busy}
              {...swipe}
            >
              <ProductRow
                row={row}
                p={p}
                data={data}
                position={ranked.length > 1 ? String(positions.get(row.id) ?? '—') : ''}
                open={() => (current ? showFacts(row.id) : choose(row))}
              />
            </ActionRow>
          )
        })}
        {query && !shown.some(matches) && <p role="status">No matches</p>}
        {products.length === 1 && (
          <p>{p.priceCents ? 'Add a second product to compare.' : 'Enter a shelf price.'}</p>
        )}
      </ItemGroup>
      {factsId === p.id && (
        <Sheet title="Nutrition & sources" close={() => showFacts(undefined)}>
          {problem}
          <Facts p={p} data={data} example={example} trip={trip}>
            {starLabel(p) && (
              <Button variant="link" disabled={busy} onClick={() => actions.star(p)}>
                <Star fill={preferred(data, p) ? 'currentColor' : 'none'} /> {starLabel(p)}
              </Button>
            )}
          </Facts>
          {rows.length > 1 && (
            <ComparisonTable p={p} data={data} others={rows.filter((row) => row.id !== p.id)} />
          )}
        </Sheet>
      )}
    </section>
  )
}
