import { canonical } from './gtin'
import { day, labelUnit, nutrientNames } from './label'
import { sourceCode } from './lookup'
import type { Product } from './model'
import { decimalText, moneyFromCents } from './money'

type Fact = [name: string, value: string]

function labelFacts(p: Product): Fact[] {
  const grams = (value: number | string | null) =>
    value === null
      ? ''
      : (typeof value === 'number' ? decimalText(value) : '<' + decimalText(Number(value.slice(1)))) + ' g'
  const count = p.servings && p.servings !== 1 ? ' · ' + decimalText(p.servings) + ' in pack' : ''
  return [
    ['Name', p.name],
    ['Brand', p.brand],
    ['Barcode', p.barcode],
    ['Weight', p.grams ? grams(p.grams) : ''],
    ['Weight basis', p.basis],
    ['Label', labelUnit(p) + count],
    ['Protein', grams(p.protein)],
    ['Energy', p.kcal ? decimalText(p.kcal) + ' kcal' : ''],
    ...(Object.keys(nutrientNames) as (keyof typeof nutrientNames)[]).map((key): Fact => [
      nutrientNames[key],
      grams(p[key]),
    ]),
  ]
}
/** Every fact that a newer version can change, in the words shown to the shopper. */
export const facts = (p: Product): Fact[] => [
  ['Price', p.priceCents ? moneyFromCents(p.priceCents, p.priceCurrency) : ''],
  ['Price date', p.priceCents ? day(p.priceConfirmedAt) : ''],
  ['Shop', p.retailer],
  ...labelFacts(p),
  ['Source', p.importedAt ? 'Open Food Facts · ' + day(p.importedAt) : ''],
]

/** A price moves together with its currency, date and shop. The same price keeps its later date. */
function newerPrice(mine: Product, p: Product) {
  const samePrice =
    !!p.priceCents && mine.priceCents === p.priceCents && mine.priceCurrency === p.priceCurrency
  const time = ({ priceConfirmedAt }: Product) => (priceConfirmedAt ? Date.parse(priceConfirmedAt) : 0)
  const [seen, other] = !p.priceCents || (samePrice && time(mine) > time(p)) ? [mine, p] : [p, mine]
  const { priceCents, priceCurrency, priceConfirmedAt } = seen
  // The other shop counts only if this very price was seen there.
  const retailer = seen.retailer || (samePrice ? other.retailer : '')
  return { priceCents, priceCurrency, priceConfirmedAt, retailer }
}

/** A newer version of a known product. Whatever it leaves out stays, and so does what is not on a label. */
export function update(mine: Product, p: Product): Product {
  const { id, starterId, category, notes } = mine
  const { diaas, diaasConfidence, leucineMgPerG, leucineConfidence } = mine
  const price = newerPrice(mine, p)
  const sameCode = !p.barcode || canonical(p.barcode) === canonical(mine.barcode)
  // A product page follows the imported label. A link that the shopper typed stays.
  const typedLink = !!mine.url && !sourceCode(mine)
  const next: Product = {
    ...p,
    ...price,
    ...{ id, starterId, category, notes, diaas, diaasConfidence, leucineMgPerG, leucineConfidence },
    brand: p.brand || mine.brand,
    barcode: sameCode ? mine.barcode : p.barcode,
    importedAt: p.importedAt ?? mine.importedAt,
    url: typedLink || !p.url ? mine.url : p.url,
  }
  // The same label keeps its own source. Only the price is new.
  if (JSON.stringify(labelFacts(next)) === JSON.stringify(labelFacts(mine))) return { ...mine, ...price }
  // A value that stays also keeps the note of where it came from.
  const text = (row: Product, key: string) => JSON.stringify(row[key as keyof Product])
  const kept = Object.entries(mine.origins).filter(([key]) => text(mine, key) === text(next, key))
  return { ...next, origins: { ...p.origins, ...Object.fromEntries(kept) } }
}
