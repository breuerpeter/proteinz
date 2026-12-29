import { useRef, useState, type ReactNode } from 'react'
import { ChevronDown, CircleCheck, Copy, Share2, Star, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import CategoryField from './CategoryField'
import { findMatch, hasChanges, lowEnergy, overweight, readNumber, type Draft } from './draft'
import { useExchange } from './exchange'
import { validGTIN } from './gtin'
import { day, labelUnit, nutrientNames } from './label'
import { kjOrigin, offCode } from './lookup'
import { limit, metrics } from './math'
import { defaults, nutrients, type Data, type Product } from './model'
import { decimalText, money, moneyFromCents } from './money'
import { sourceUrl } from './storage'
import { Credit, decimal, packLabel, Panel } from './ui'

const bases = ['as sold', 'dry', 'drained', 'powder', 'raw', 'shelled', 'edible', 'variable weight']
type NumberKey = (typeof nutrients)[number] | 'protein' | 'grams' | 'kcal' | 'servings'
type TextKey = 'barcode' | 'name' | 'brand' | 'url' | 'notes' | 'retailer'

type Props = {
  draft: Draft
  data: Data
  category?: number
  problem: ReactNode
  busy: boolean
  loading: boolean
  online: boolean
  set: (draft: Draft) => void
  close: () => void
  price: () => void
  save: () => void
  star: (id: string, on: boolean) => void
  share: () => void
  copy: () => void
  /** Go on in the list with this product ticked. */
  select: () => void
  remove: (id: string) => void
  openOther: (p: Product) => void
  lookup: () => void
}

function quality(p: Product, q: number, category = '') {
  if (p.diaas === null || p.diaasConfidence === null) return 'Unknown'
  const word = q > 1.1 ? 'High' : q >= 1 ? 'Good' : 'Medium'
  return word + (p.origins.diaas === 'Edited' ? ', edited by you' : ', estimated from ' + category)
}

/** Shows a product and edits it. Fields stay in the draft until Save, or until the keypad adds the product. */
export default function ProductEditor(props: Props) {
  const { draft, data, problem, busy, loading, set } = props
  const { p, base, custom } = draft
  const fx = useExchange()
  const target = data.settings.targetGrams
  const m = metrics(p, target, defaults, fx)
  const others = data.products.filter((row) => row.id !== p.id)
  // Judge the pack within the category in view, unless it belongs elsewhere.
  const within = props.category === p.category ? p.category : undefined
  const max = limit(
    p,
    others.filter((row) => within === undefined || row.category === within),
    fx,
  )
  const saved = data.products.some((row) => row.id === p.id)
  const starred = data.starred.includes(p.id)
  const counted = p.servings !== undefined
  const highest = counted ? 50000 : 100
  const more = useRef<HTMLDetailsElement>(null)
  const editor = useRef<HTMLDivElement>(null)
  // An imported label shows what is missing at once. Otherwise wait for Save.
  const [checked, check] = useState(!base && !!p.importedAt)
  const [accepted, accept] = useState('')
  const [warned, warn] = useState('')
  const energy = p.kcal + ' / ' + p.protein
  const duplicate = p.barcode ? findMatch({ ...data, products: others }, { barcode: p.barcode }) : undefined
  const selected = custom?.category ?? data.categories.find((c) => c.id === p.category)

  const errors: Record<string, string> = {}
  for (const key of draft.invalid)
    errors[key] =
      key === 'grams'
        ? 'Enter a positive weight.'
        : key === 'protein' || key === 'servings'
          ? 'Use a positive value up to ' + (key === 'protein' ? highest : 1e6) + '.'
          : 'Use 0–' + (key === 'kcal' ? highest * 10 : highest) + '.'
  if (overweight(p)) errors.grams = 'Protein cannot exceed the pack weight.'
  if (draft.copiedGrams && p.grams === draft.copiedGrams) errors.grams = 'Enter a different pack weight.'
  if (p.barcode && !validGTIN(p.barcode)) errors.barcode = 'Check the barcode length and digits.'
  if (duplicate) errors.barcode = duplicate.name + ' already has this barcode.'
  if (checked) {
    if (!p.name.trim()) errors.name = 'Enter a name.'
    if (!selected) errors.category = 'Choose a category.'
    else if (!selected.name.trim()) errors.category = 'Enter a category name.'
    if (!p.protein) errors.protein ??= 'Copy the protein from the label.'
    if (!p.grams && (!counted || draft.copiedGrams)) errors.grams ??= 'Copy the weight from the label.'
    if (counted && !p.servings) errors.servings ??= 'Copy the number of servings.'
    if (!sourceUrl(p.url)) errors.url = 'Enter a valid HTTPS link without credentials.'
  }

  function edit(patch: Partial<Product>, fields = draft.fields, invalid = draft.invalid) {
    const origins = { ...p.origins }
    for (const key of Object.keys(patch)) origins[key] = 'Edited'
    set({ ...draft, p: { ...p, ...patch, origins }, fields, invalid, changed: true })
  }
  function submit() {
    // Missing values only become errors now, so ask the draft rather than the messages on screen.
    const missing = [
      !p.name.trim() && 'name',
      !p.grams && (!counted || draft.copiedGrams) && 'grams',
      !selected?.name.trim() && 'category',
      counted && !p.servings && 'servings',
      !p.protein && 'protein',
      !sourceUrl(p.url) && 'url',
    ].filter(Boolean)
    const first = Object.keys(errors)[0] ?? missing[0]
    if (first) {
      check(true)
      const inside = more.current?.querySelector('#field-' + first)
      if (inside) more.current!.open = true
      requestAnimationFrame(() => {
        const field = editor.current?.querySelector<HTMLElement>('#field-' + first)
        field?.focus()
        field?.scrollIntoView({ block: 'center' })
      })
      return
    }
    const untouched = base && base.kcal === p.kcal && base.protein === p.protein
    if (lowEnergy(p) && !untouched && accepted !== energy && warned !== energy) return warn(energy)
    accept(energy)
    if (base || p.priceCents) props.save()
    else props.price()
  }

  function row(key: string, label: string, control: ReactNode, unit?: string) {
    const error = errors[key]
    return (
      <div className="field" key={key} data-invalid={error ? '' : undefined}>
        <label>
          <span>{label}</span>
          {control}
          {unit && <i aria-hidden="true">{unit}</i>}
        </label>
        {error && (
          <small role="alert" id={'error-' + key}>
            {error}
          </small>
        )}
      </div>
    )
  }
  const state = (key: string) => ({
    id: 'field-' + key,
    'aria-invalid': !!errors[key],
    'aria-describedby': errors[key] ? 'error-' + key : undefined,
  })
  function number(key: NumberKey, label: string, max: number, unit: string) {
    const nutrient = nutrients.some((k) => k === key)
    const optional = nutrient || key === 'kcal' || (key === 'grams' && counted && !draft.copiedGrams)
    const value = p[key]
    const shown =
      draft.fields[key] ??
      (typeof value === 'string'
        ? '<' + decimalText(Number(value.slice(1)))
        : typeof value === 'number' && (value || nutrient)
          ? decimalText(value)
          : '')
    function update(text: string) {
      const bound = nutrient && text.startsWith('<')
      const parsed = readNumber(bound ? text.slice(1) : text, max, nutrient && !bound)
      const invalid = draft.invalid.filter((k) => k !== key)
      if (parsed === null && (!optional || text.trim())) invalid.push(key)
      edit(
        { [key]: parsed === null ? (nutrient ? null : 0) : bound ? '<' + parsed : parsed },
        { ...draft.fields, [key]: text },
        invalid,
      )
    }
    const { copiedGrams } = draft
    return row(
      key,
      label,
      <Input
        {...state(key)}
        inputMode={nutrient ? 'text' : 'decimal'}
        autoComplete="off"
        value={shown}
        placeholder={
          key === 'grams' && copiedGrams ? 'Was ' + decimalText(copiedGrams) : optional ? '–' : '0'
        }
        aria-label={label + (unit ? ' (' + unit + ')' : '')}
        onChange={(e) => update(e.target.value)}
      />,
      unit,
    )
  }
  function text(key: TextKey, label: string) {
    return row(
      key,
      label,
      <Input
        {...state(key)}
        maxLength={key === 'notes' ? 5000 : key === 'url' ? 2048 : 500}
        inputMode={key === 'barcode' ? 'numeric' : key === 'url' ? 'url' : 'text'}
        autoComplete="off"
        value={p[key]}
        placeholder="–"
        onChange={(e) => edit({ [key]: e.target.value })}
      />,
    )
  }

  const title = !base && draft.copiedGrams !== undefined ? 'Another size' : p.name || 'New product'
  const imported = p.importedAt && offCode(p.url)
  return (
    <Panel
      title={title}
      close={props.close}
      actions={
        saved && (
          <Button
            variant="secondary"
            size="icon"
            className="round star-toggle"
            aria-label="Star"
            aria-pressed={starred}
            onClick={() => props.star(p.id, !starred)}
          >
            <Star />
          </Button>
        )
      }
      footer={
        (!base || hasChanges(draft)) && (
          <>
            {warned === energy && (
              <p role="alert">
                {decimalText(p.kcal)} kcal is low for {decimalText(p.protein)} g protein. Check that both use
                the same portion.
              </p>
            )}
            <Button className="big" disabled={busy} onClick={submit}>
              {warned === energy ? 'Save anyway' : base || p.priceCents ? 'Save' : 'Next: price'}
            </Button>
          </>
        )
      }
    >
      <div className="product" ref={editor}>
        <p className="product-category">
          {selected?.name || (custom ? 'New category' : 'Choose a category')}
        </p>
        {problem}
        {draft.warning && <p role="status">{draft.warning}</p>}
        {(p.starterId === 'p19' || p.starterId === 'p20') && (
          <p>Pack weights vary. Check the grams on this pack.</p>
        )}
        <div className="tiles">
          <button className="tile" onClick={props.price} aria-label={'Shelf price, ' + packLabel(p, fx)}>
            <span>Shelf price</span>
            <b>{p.priceCents ? packLabel(p, fx) : 'Add'}</b>
          </button>
          <div className="tile">{number('grams', 'Pack weight', Number.MAX_SAFE_INTEGER, 'g')}</div>
        </div>
        <dl className="result">
          <div>
            <dd>{Number.isFinite(m.cost) ? money(m.cost, fx.currency) : '–'}</dd>
            <dt>for {target} g protein</dt>
          </div>
          <div>
            <dd>{Number.isFinite(m.calories) ? decimal(m.calories, 0) : '–'}</dd>
            <dt>kcal</dt>
          </div>
          <div>
            <dd>{max ? moneyFromCents(max, fx.currency) : '–'}</dd>
            <dt>best value up to</dt>
          </div>
        </dl>
        <div className="group">
          {text('name', 'Name')}
          <CategoryField draft={draft} categories={data.categories} set={set} error={errors.category} />
        </div>
        <h3>{labelUnit(p)}</h3>
        <div className="group">
          {counted && number('servings', 'Servings in pack', 1e6, '')}
          {number('protein', 'Protein', highest, 'g')}
          {number('kcal', 'Energy', highest * 10, 'kcal')}
        </div>
        <details ref={more}>
          <summary>
            More <span>Nutrition, quality, barcode</span>
            <ChevronDown />
          </summary>
          <div className="group">
            {(Object.keys(nutrientNames) as (keyof typeof nutrientNames)[]).map((key) =>
              number(key, nutrientNames[key], highest, 'g'),
            )}
          </div>
          <div className="group">
            <div className="field fact">
              <span>Protein quality</span>
              <span>{quality(p, m.q, selected?.name)}</span>
            </div>
            {row(
              'basis',
              'Weight basis',
              <NativeSelect
                {...state('basis')}
                aria-label="Weight basis"
                value={p.basis}
                onChange={(e) => edit({ basis: e.target.value })}
              >
                {!bases.includes(p.basis) && (
                  <NativeSelectOption value={p.basis}>{p.basis}</NativeSelectOption>
                )}
                {bases.map((basis) => (
                  <NativeSelectOption key={basis}>{basis}</NativeSelectOption>
                ))}
              </NativeSelect>,
            )}
            {text('barcode', 'Barcode')}
            {duplicate ? (
              <Button variant="link" className="in-group" onClick={() => props.openOther(duplicate)}>
                Open {duplicate.name}
              </Button>
            ) : (
              !counted &&
              !p.importedAt &&
              props.online &&
              validGTIN(p.barcode) && (
                <Button variant="link" className="in-group" disabled={loading} onClick={props.lookup}>
                  {loading ? 'Looking up…' : 'Fill in from this barcode'}
                </Button>
              )
            )}
            {text('brand', 'Brand')}
            {text('retailer', 'Retailer')}
            {text('url', 'Source link')}
            {text('notes', 'Notes')}
          </div>
          {!!p.priceCents && (
            <small>
              {moneyFromCents(p.priceCents, p.priceCurrency)} on {day(p.priceConfirmedAt)}
            </small>
          )}
          {p.origins.kcal === kjOrigin && <small>Energy converted from kJ</small>}
          {p.importedAt && (
            <small>
              Label from <Credit url={p.url} inline /> · {day(p.importedAt)}
            </small>
          )}
          {p.url && sourceUrl(p.url) && !imported && (
            <small>
              <a target="_blank" rel="noreferrer" href={p.url}>
                Open the source link
              </a>
            </small>
          )}
        </details>
        {saved && (
          <div className="product-actions">
            {/* A link carries the stored label, so save or discard any changes first. */}
            <Button variant="ghost" disabled={hasChanges(draft)} onClick={props.share}>
              <Share2 /> Share
            </Button>
            <Button variant="ghost" onClick={props.copy}>
              <Copy /> Copy for another size
            </Button>
            {others.length > 0 && (
              <Button variant="ghost" onClick={props.select}>
                <CircleCheck /> Select several
              </Button>
            )}
            <Button variant="ghost" className="danger" onClick={() => props.remove(p.id)}>
              <Trash2 /> Delete
            </Button>
          </div>
        )}
      </div>
    </Panel>
  )
}
