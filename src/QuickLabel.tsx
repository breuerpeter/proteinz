import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { readNumber } from './draft'
import { gramsFor, type Unit } from './label'
import { blank, other, type Product } from './model'
import type { Currency } from './money'
import { Panel } from './ui'

const bases = { weight: 'Per 100 g', serving: 'Per serving', pack: 'Per pack' }
export type Entry = { basis: keyof typeof bases; protein: string; amount: string; unit: Unit }
export const emptyEntry: Entry = { basis: 'weight', protein: '', amount: '', unit: 'g' }
export const typedEntry = (entry: Entry) => !!(entry.protein || entry.amount)

type Props = {
  entry: Entry
  barcode: string
  note?: string
  packName: string
  currency: Currency
  problem: ReactNode
  set: (entry: Entry) => void
  close: () => void
  next: (p: Product) => void
}

/** Copy only what the calculation needs, in the form the label prints it. */
export default function QuickLabel(props: Props) {
  const { entry, barcode, note, packName, currency, problem, set, close, next } = props
  const { basis, unit } = entry
  const weighed = basis === 'weight'
  const protein = readNumber(entry.protein, weighed ? 100 : 50000)
  const amount = basis === 'pack' ? 1 : readNumber(entry.amount, weighed ? Number.MAX_SAFE_INTEGER : 1e6)
  const grams = weighed && amount ? gramsFor(amount, unit) : 0
  const tooHeavy = grams > Number.MAX_SAFE_INTEGER
  const badProtein = !!entry.protein && !protein
  const badAmount = !!entry.amount && (!amount || tooHeavy)
  const ready = !!protein && !!amount && !tooHeavy
  const error = badProtein
    ? weighed
      ? 'Enter up to 100 g protein, above zero.'
      : 'Enter the grams of protein, above zero.'
    : badAmount
      ? weighed
        ? 'Check the pack weight.'
        : 'Check the number of servings.'
      : ''

  function finish() {
    if (!ready) return
    next({
      ...blank(),
      name: packName,
      barcode,
      priceCurrency: currency,
      category: other.id,
      basis: other.basis,
      protein,
      grams,
      ...(!weighed && { servings: amount }),
      origins: { protein: 'Edited', [weighed ? 'grams' : 'servings']: 'Edited' },
    })
  }

  return (
    <Panel title="Copy the label" close={close}>
      <form
        className="label-form"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          finish()
        }}
      >
        {problem}
        {barcode && (
          <p role="status">
            {note} The barcode {barcode} stays with this pack.
          </p>
        )}
        <div className="segments" role="group" aria-label="The label shows protein">
          {(Object.keys(bases) as Entry['basis'][]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={basis === key}
              onClick={() => key !== basis && set({ ...entry, basis: key, amount: '' })}
            >
              {bases[key]}
            </button>
          ))}
        </div>
        <div className="tiles" data-single={basis === 'pack' || undefined}>
          <label className="tile">
            <span>Protein, g</span>
            <Input
              inputMode="decimal"
              placeholder="0"
              value={entry.protein}
              aria-invalid={badProtein}
              aria-describedby={badProtein ? 'label-error' : undefined}
              onChange={(e) => set({ ...entry, protein: e.target.value })}
            />
          </label>
          {basis !== 'pack' && (
            <div className="tile" data-unit={weighed || undefined}>
              <label>
                <span>{weighed ? 'Pack weight' : 'Servings in pack'}</span>
                <Input
                  inputMode="decimal"
                  placeholder="0"
                  value={entry.amount}
                  aria-invalid={badAmount}
                  aria-describedby={badAmount ? 'label-error' : undefined}
                  onChange={(e) => set({ ...entry, amount: e.target.value })}
                />
              </label>
              {weighed && (
                <NativeSelect
                  aria-label="Weight unit"
                  value={unit}
                  onChange={(e) => set({ ...entry, unit: e.target.value as Unit })}
                >
                  {['g', 'kg', 'oz', 'lb'].map((value) => (
                    <NativeSelectOption key={value}>{value}</NativeSelectOption>
                  ))}
                </NativeSelect>
              )}
            </div>
          )}
        </div>
        <small id="label-error" className="form-error" role={error ? 'alert' : undefined}>
          {error}
        </small>
        <Button type="submit" className="big" disabled={!ready}>
          Next: price
        </Button>
      </form>
    </Panel>
  )
}
