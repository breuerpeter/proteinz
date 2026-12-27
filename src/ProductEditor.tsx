import CategoryField from './CategoryField'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { labelUnit, packSize, nextPackName } from './label'
import { CurrencySelect } from './Settings'
import { nutrients, type Data, type Product, type Quality } from './model'
import { asPrice, findMatch, hasChanges, readNumber, start, type Draft, type Action } from './draft'
import { packPrice, parsePrice } from './math'
import { decimalText, moneyFromCents, places, priceText, type Currency } from './money'
import { sourceUrl } from './storage'
import { useExchange } from './exchange'
import { validGTIN } from './gtin'
import { deleteProduct, Sheet, type Write } from './ui'
import { labels } from './Results'

type Props = {
  draft: Draft
  trip: Product[]
  data: Data
  set: (d: Draft) => void
  write: Write
  busy: boolean
  problem: ReactNode
  loading: boolean
  lookup: () => void
  online: boolean
  replaceLabel: (match: Product) => void
  submit: (action: Action) => void
  finish: () => void
  cancelEdit: () => void
  children?: ReactNode
}

const qualityMax = {
  diaas: 300,
  diaasConfidence: 100,
  leucineMgPerG: 1000,
  leucineConfidence: 100,
}
type NumberKey = keyof Quality | (typeof nutrients)[number] | 'protein' | 'grams' | 'kcal' | 'servings'
const nutrientPairs = [
  ['fat', 'saturatedFat'],
  ['carbohydrate', 'sugars'],
  ['fiber', 'salt'],
] as const
const qualityPairs = [
  ['diaas', 'diaasConfidence'],
  ['leucineMgPerG', 'leucineConfidence'],
] as const
// Reveal the message once on entry into an invalid state, preserving input focus.
function FieldError({ id, children }: { id: string; children: ReactNode }) {
  const error = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (document.activeElement?.getAttribute('aria-describedby') === id) {
      error.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [id])
  return (
    <small role="alert" id={id} ref={error}>
      {children}
    </small>
  )
}

export function copyVariant(d: Draft): Draft {
  const { p } = d
  const next = {
    ...p,
    id: crypto.randomUUID(),
    priceCents: 0,
    barcode: '',
    starterId: null,
    priceConfirmedAt: null,
    importedAt: null,
    url: '',
    origins: { label: 'Copied variant' },
  }
  const copiedGrams = d.base?.grams ?? d.copiedGrams
  if (copiedGrams) {
    next.grams = 0
    if (p.servings !== undefined) next.servings = 0
  }
  return { ...start(next, true), copiedGrams, custom: d.custom, changed: true }
}

export default function ProductEditor({
  draft: d,
  trip,
  data,
  set,
  write,
  busy,
  problem,
  loading,
  lookup,
  online,
  replaceLabel,
  submit,
  finish,
  cancelEdit,
  children,
}: Props) {
  const { p } = d
  const copiedWeight = useRef<HTMLInputElement>(null)
  // showModal focuses Close on mount. A copied size needs its own weight before anything else.
  useEffect(() => {
    copiedWeight.current?.focus()
  }, [p.id])
  const fx = useExchange()
  const products = [...data.products, ...trip]
  const settings = data.settings
  const old = data.products.find((o) => o.id === p.id)
  const alternatives = products.filter((row) => row.id !== p.id)
  const other = findMatch({ ...data, products: alternatives }, { barcode: p.barcode, starterId: p.starterId })
  const counted = p.servings !== undefined
  const maxNutrient = counted ? 50000 : 100
  const impossibleWeight = !!(p.grams && p.servings && p.servings * p.protein > p.grams + 1e-9)
  const pendingCurrency = !!settings.currencyPending
  const changeCurrency = (currency: Currency) =>
    void write({
      ...data,
      settings: { ...settings, currency, currencyPending: false },
    })
  const otherOnTrip = other && trip.some((row) => row.id === other.id)
  const otherSize = !!old?.grams && !!p.grams && p.grams !== old.grams
  const [choice, decide] = useState<'correct' | ''>('')
  const [validation, setValidation] = useState<'name' | 'url'>()
  const badCode = !!p.barcode && !validGTIN(p.barcode)
  const codeFirst = d.fromScan && !p.importedAt
  const custom = d.custom
  const selected = custom?.category ?? data.categories.find((c) => c.id === p.category)
  const labelChanged =
    old &&
    Object.keys(p).some(
      (key) =>
        key !== 'priceConfirmedAt' &&
        key !== 'origins' &&
        p[key as keyof Product] !== old[key as keyof Product],
    )
  const valid = !!(
    (counted ? p.servings : p.grams) &&
    !impossibleWeight &&
    p.protein &&
    selected?.name.trim() &&
    p.basis.trim() &&
    !d.invalid.length &&
    !badCode
  )
  const sameSize = d.copiedGrams !== undefined && d.copiedGrams === p.grams
  const canUseLabel =
    valid && (d.copiedGrams === undefined || !!p.grams) && !sameSize && (!other || other.id === p.id)
  const category = selected?.name || (custom ? 'New category' : 'Choose category')
  function edit(patch: Partial<Product>, fields = d.fields, invalid = d.invalid) {
    if (validation && validation in patch) setValidation(undefined)
    const origins = { ...p.origins }
    for (const key of Object.keys(patch)) origins[key] = 'Edited'
    set({
      ...d,
      p: { ...p, ...patch, origins },
      fields,
      invalid,
      changed: true,
    })
  }

  // The field projects the current currency. Only typing replaces the original amount and currency.
  const converted = !!p.priceCents && p.priceCurrency !== fx.currency
  const projected = packPrice(p, fx)
  const amount = !converted ? d.price : Number.isFinite(projected) ? priceText(projected, fx.currency) : ''
  const digits = places(fx.currency)
  const badPrice = !p.priceCents && (!!d.price || !!old)
  const priceLabel = 'Shelf price (' + fx.currency + ')'
  const priceField = (
    <label>
      <span>{priceLabel}</span>
      <Input
        id="offer-price"
        aria-label={priceLabel}
        value={amount}
        placeholder={
          converted ? moneyFromCents(p.priceCents, p.priceCurrency) : old ? 'Required' : 'Optional'
        }
        inputMode={digits ? 'decimal' : 'numeric'}
        autoComplete="off"
        onChange={({ currentTarget: field }) => {
          const price = field.value
          set({
            ...d,
            price,
            changed: true,
            p: {
              ...p,
              priceCurrency: fx.currency,
              priceCents: parsePrice(price, fx.currency) ?? 0,
            },
          })
        }}
        aria-invalid={badPrice}
        aria-describedby={badPrice ? 'shelf-error' : undefined}
        onFocus={({ currentTarget: field }) => {
          const { value } = field
          field.select()
          // Touch WebKit places the caret after the tap. Leave later taps and typing alone.
          if (value && matchMedia('(pointer: coarse)').matches) {
            setTimeout(() => {
              if (document.activeElement === field && field.value === value) field.select()
            }, 0)
          }
        }}
        onBlur={() => {
          if (p.priceCents && !converted && d.price !== asPrice(p)) set({ ...d, price: asPrice(p) })
        }}
      />
      {badPrice && (
        <FieldError id="shelf-error">
          {!d.price
            ? 'Enter a shelf price.'
            : digits
              ? 'Positive price · up to 2 decimals'
              : 'Enter a positive whole price.'}
        </FieldError>
      )}
    </label>
  )
  function number(key: NumberKey, label: string, max: number, optional = false) {
    const previousWeight = key === 'grams' ? d.copiedGrams : undefined
    const missing = key === 'grams' || key === 'kcal' || key === 'servings'
    const value = p[key]
    const raw =
      d.fields[key] ??
      (typeof value === 'number' && (value || (optional && !missing))
        ? decimalText(value)
        : typeof value === 'string'
          ? '<' + decimalText(Number(value.slice(1)))
          : '')
    const update = (s: string) => {
      const bound = nutrients.some((k) => k === key) && s.startsWith('<')
      const parsed = readNumber(
        bound ? s.slice(1) : s,
        max,
        !missing && optional && key !== 'diaas' && !bound,
      )
      const errors = d.invalid.filter((k) => k !== key)
      if (parsed === null && (!optional || s.trim())) errors.push(key)
      if (key === 'grams') decide('')
      edit(
        {
          [key]: parsed === null ? (optional && !missing ? null : 0) : bound ? '<' + parsed : parsed,
        },
        { ...d.fields, [key]: s },
        errors,
      )
    }
    const invalid = d.invalid.includes(key)
    return (
      <label key={key}>
        <span>{key.endsWith('Confidence') ? 'Confidence (%)' : label}</span>
        <Input
          inputMode={nutrients.some((k) => k === key) ? 'text' : 'decimal'}
          value={raw}
          onChange={(e) => update(e.target.value)}
          aria-label={label}
          aria-invalid={invalid || (key === 'grams' && sameSize)}
          aria-describedby={invalid ? key + '-error' : key === 'grams' && sameSize ? 'size-error' : undefined}
          ref={previousWeight ? copiedWeight : undefined}
          placeholder={previousWeight ? 'Was ' + previousWeight + ' g' : optional ? '—' : '0'}
        />
        {invalid && (
          <FieldError id={key + '-error'}>
            {key === 'grams'
              ? 'Enter a positive weight.'
              : optional && key !== 'diaas'
                ? 'Use 0–' + max + '.'
                : 'Use a positive value up to ' + max + '.'}
          </FieldError>
        )}
      </label>
    )
  }
  function text(
    key: 'barcode' | 'name' | 'brand' | 'url' | 'notes' | 'retailer',
    label: string,
    error?: string,
  ) {
    const invalid = key === validation || (key === 'barcode' && badCode)
    return (
      <label>
        <span>{label}</span>
        <Input
          maxLength={key === 'notes' ? 5000 : key === 'url' ? 2048 : 500}
          inputMode={key === 'barcode' ? 'numeric' : 'text'}
          value={p[key]}
          id={'label-' + key}
          aria-label={label}
          aria-invalid={invalid}
          aria-describedby={invalid ? key + '-error' : undefined}
          onChange={(e) => edit({ [key]: e.target.value })}
        />
        {invalid && <FieldError id={key + '-error'}>{error}</FieldError>}
      </label>
    )
  }

  function check(action: 'new' | 'label' | 'trip') {
    const issue = action !== 'trip' && !p.name.trim() ? 'name' : !sourceUrl(p.url) ? 'url' : undefined
    if (issue) {
      setValidation(issue)
      requestAnimationFrame(() => {
        document.getElementById('label-' + issue)?.focus()
      })
      return
    }

    if (action === 'trip') {
      const name = p.name.trim() || nextPackName(products)
      set({ ...d, p: { ...p, name }, editing: false, changed: false })
      return
    }
    if (
      p.kcal > 0 &&
      p.kcal < 3.8 * p.protein &&
      !confirm(
        'Energy looks low for this protein content. Have you checked that both values use the same portion?',
      )
    )
      return
    submit(action)
  }
  const barcode = (
    <div className="barcode-field">
      {text('barcode', 'Barcode', 'Check the barcode length and digits.')}
      {loading ? (
        <button className="link" onClick={() => set({ ...d })}>
          Cancel lookup
        </button>
      ) : (
        !old &&
        !counted &&
        !p.importedAt &&
        validGTIN(p.barcode) &&
        !other &&
        online && (
          <button className="link" onClick={lookup}>
            Look up barcode online
          </button>
        )
      )}
      {d.warning && !p.importedAt && <p role="status">{d.warning}</p>}
      {other && other.id !== p.id && (
        <div className="notice">
          <p role="alert">
            {other.barcode ? 'Barcode' : 'Starter'} {otherOnTrip ? 'on this trip' : 'saved'} for {other.name}{' '}
            · {packSize(other)}.
          </p>
          <button
            onClick={() => {
              if (
                !confirm(
                  otherOnTrip
                    ? 'Open the pack from this trip and discard these edits?'
                    : 'Open the saved product and discard these edits?',
                )
              )
                return
              replaceLabel(other)
            }}
          >
            {otherOnTrip ? 'Open trip product' : 'Open saved product'}
          </button>
          {!old && <button onClick={() => set(copyVariant(d))}>New variant without the old barcode</button>}
        </div>
      )}
    </div>
  )

  const onTrip = trip.some((row) => row.id === p.id)
  const invalidLabel = busy || !canUseLabel || badPrice || (otherSize && !choice)
  const disabled = pendingCurrency || invalidLabel || !p.priceCents
  function close() {
    if (!onTrip && !old && hasChanges(d) && !confirm('Discard this label?')) return
    cancelEdit()
  }
  const labelActions = (
    <div className="label-actions">
      {old ? (
        <>
          <Button disabled={disabled || !labelChanged} onClick={() => check('label')}>
            Save changes
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="danger"
            aria-label="Delete product"
            title="Delete product"
            disabled={busy}
            onClick={() => deleteProduct(data, old, write)}
          >
            <Trash2 size={20} />
          </Button>
        </>
      ) : (
        <>
          <Button variant="outline" disabled={invalidLabel} onClick={() => check('trip')}>
            Use label
          </Button>
          <Button disabled={disabled} onClick={() => check('new')}>
            Save product
          </Button>
        </>
      )}
    </div>
  )

  // Keep the native dialog mounted when switching between Add methods and Full label.
  if (!d.editing)
    return (
      <Sheet title="Add product" close={cancelEdit}>
        {children}
      </Sheet>
    )
  return (
    <Sheet
      title={children ? 'Add product' : d.copiedGrams ? 'Copy for another size' : 'Edit label'}
      close={close}
      footer={labelActions}
    >
      {children}
      {problem}
      {d.warning && p.importedAt && <p role="status">{d.warning}</p>}
      {(p.starterId === 'p19' || p.starterId === 'p20') && (
        <small>Variable pack weight. Check this pack’s grams.</small>
      )}
      {p.starterId === 'p08' && <small>Source labels differ. Check the energy and salt on this pack.</small>}
      <div
        className="editor"
        onFocus={({ target }) => {
          // Reveal the input's label on backward Tab. Scrolling a native picker can dismiss it.
          if (target instanceof HTMLInputElement)
            target.closest('label')?.scrollIntoView({ block: 'nearest' })
        }}
      >
        {codeFirst && <div className="label-core">{barcode}</div>}
        <div className="label-core">
          <div className="fields name-price">
            {text('name', 'Name', 'Enter a name before saving.')}
            {pendingCurrency ? (
              <label>
                <span>Currency</span>
                <CurrencySelect onChange={changeCurrency} />
              </label>
            ) : (
              priceField
            )}
          </div>
          <CategoryField draft={d} categories={data.categories} set={set} />
          <div className="fields pack-fields">
            {number('grams', 'Usable grams', Number.MAX_SAFE_INTEGER, counted && d.copiedGrams === undefined)}
            <label>
              <span>Weight basis</span>
              <NativeSelect value={p.basis} onChange={(e) => edit({ basis: e.target.value })}>
                <NativeSelectOption value="" disabled>
                  Choose basis
                </NativeSelectOption>
                {['as sold', 'dry', 'drained', 'powder', 'raw', 'shelled', 'edible', 'variable weight'].map(
                  (b) => (
                    <NativeSelectOption key={b}>{b}</NativeSelectOption>
                  ),
                )}
              </NativeSelect>
            </label>
          </div>
        </div>
        {impossibleWeight && <FieldError id="mass-error">Protein cannot exceed the pack weight.</FieldError>}
        {sameSize && <FieldError id="size-error">Enter a different pack weight.</FieldError>}
        {otherSize && (!other || other.id === p.id) && (
          <div className="notice">
            <b>Different size from the saved pack</b>
            <button onClick={() => decide('correct')}>{choice ? '✓ ' : ''}Correct existing pack</button>
            <small>For another size, use Add → Scan → Copy for another size.</small>
          </div>
        )}
        <div className="label-facts" role="group" aria-labelledby="label-unit">
          <small id="label-unit">{labelUnit(p)}</small>
          <div className="label-core">
            {counted && number('servings', 'Servings in pack', 1e6)}
            <div className="fields">
              {number('protein', 'Protein (g)', maxNutrient)}
              {number('kcal', 'Energy (kcal)', maxNutrient * 10, true)}
            </div>
            {nutrientPairs.map(([left, right]) => (
              <div className="fields" key={left}>
                {number(left, labels[left] + ' (g)', maxNutrient, true)}
                {number(right, labels[right] + ' (g)', maxNutrient, true)}
              </div>
            ))}
          </div>
          <small>Leave unknowns blank. Enter limits like &lt;0.1.</small>
        </div>
        <div className="label-facts" role="group" aria-labelledby="quality-title">
          <small id="quality-title">Quality estimates · {category}</small>
          <div className="label-core">
            {qualityPairs.map(([key, confidence]) => (
              <div className="fields" key={key}>
                {number(key, labels[key], qualityMax[key], true)}
                {number(confidence, labels[confidence], qualityMax[confidence], true)}
              </div>
            ))}
          </div>
        </div>
        <div className="label-core">
          {!codeFirst && barcode}
          <div className="fields">
            {text('brand', 'Brand')}
            {text('retailer', 'Retailer')}
          </div>
          {text('url', 'Source URL (HTTPS)', 'Enter a valid HTTPS link without credentials.')}
          {text('notes', 'Notes')}
        </div>
      </div>

      {onTrip && (
        <div className="offer-exit">
          <button onClick={finish}>Discard offer</button>
        </div>
      )}
    </Sheet>
  )
}
