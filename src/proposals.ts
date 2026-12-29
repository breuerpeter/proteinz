import { findMatch } from './draft'
import { canonical } from './gtin'
import { day, labelUnit, nutrientNames } from './label'
import { sourceCode } from './lookup'
import type { Category, Data, Product } from './model'
import { decimalText, moneyFromCents } from './money'
import { sameName, type Shared } from './shareLink'

export type Proposal = {
  /** Names this exact comparison, so that a tick never counts for another one. */
  key: string
  /** The product as it would be stored. */
  p: Product
  category: Category
  /** The recipient's own version, which p would replace. */
  mine?: Product
  changes: [fact: string, yours: string, shared: string][]
}

// Every fact that a link can change, in the words shown to the recipient.
function facts(p: Product) {
  const grams = (value: number | string | null) =>
    value === null
      ? ''
      : (typeof value === 'number' ? decimalText(value) : '<' + decimalText(Number(value.slice(1)))) + ' g'
  const count = p.servings && p.servings !== 1 ? ' · ' + decimalText(p.servings) + ' in pack' : ''
  return [
    ['Price', p.priceCents ? moneyFromCents(p.priceCents, p.priceCurrency) : ''],
    ['Price date', p.priceCents ? day(p.priceConfirmedAt) : ''],
    ['Shop', p.retailer],
    ['Name', p.name],
    ['Brand', p.brand],
    ['Barcode', p.barcode],
    ['Weight', p.grams ? grams(p.grams) : ''],
    ['Weight basis', p.basis],
    ['Label', labelUnit(p) + count],
    ['Protein', grams(p.protein)],
    ['Energy', p.kcal ? decimalText(p.kcal) + ' kcal' : ''],
    ...(Object.keys(nutrientNames) as (keyof typeof nutrientNames)[]).map((key) => [
      nutrientNames[key],
      grams(p[key]),
    ]),
  ]
}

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

/** The shared label in place of a known one. Whatever a link leaves out stays as it was. */
function update(mine: Product, p: Product): Product {
  const { id, starterId, category, notes } = mine
  const { diaas, diaasConfidence, leucineMgPerG, leucineConfidence } = mine
  const sameCode = !p.barcode || canonical(p.barcode) === canonical(mine.barcode)
  // A product page follows the imported label. A link that the recipient typed stays.
  const typedLink = !!mine.url && !sourceCode(mine)
  const next: Product = {
    ...p,
    ...newerPrice(mine, p),
    ...{ id, starterId, category, notes, diaas, diaasConfidence, leucineMgPerG, leucineConfidence },
    brand: p.brand || mine.brand,
    barcode: sameCode ? mine.barcode : p.barcode,
    importedAt: p.importedAt ?? mine.importedAt,
    url: typedLink || !p.url ? mine.url : p.url,
  }
  // A value that stays also keeps the note of where it came from.
  const text = (row: Product, key: string) => JSON.stringify(row[key as keyof Product])
  const kept = Object.entries(mine.origins).filter(([key]) => text(mine, key) === text(next, key))
  return { ...next, origins: { ...p.origins, ...Object.fromEntries(kept) } }
}

/** Compare shared products with the list. Nothing is saved. */
export function propose(data: Data, shared: Shared[]): Proposal[] {
  // A barcode decides first, so replacing a match can never give two products the same code.
  const byCode = shared.map(({ p }) => findMatch(data, { barcode: p.barcode }))
  return shared.map(({ p, category: custom, spare }, i) => {
    // Replace each known product at most once. Another shared product with its ID is new.
    const sameId = data.products.find(({ id }) => id === p.id)
    const mine = byCode[i] ?? (byCode.includes(sameId) ? undefined : sameId)
    if (mine) {
      const next = update(mine, p)
      const after = facts(next)
      const changes = facts(mine).flatMap(([fact, yours], index): Proposal['changes'] => {
        const value = after[index][1]
        return yours === value ? [] : [[fact, yours || '–', value || '–']]
      })
      const category = data.categories.find((c) => c.id === mine.category)!
      return { key: JSON.stringify([p.id, mine.id, changes]), p: next, category, mine, changes }
    }
    const category = custom
      ? (data.categories.find((c) => sameName(c.name, custom.name)) ?? custom)
      : data.categories.find((c) => c.id === p.category)!
    // DIAAS and leucine are not on a label, so a link leaves them out. The category supplies them.
    const { diaas, diaasConfidence, leucineMgPerG, leucineConfidence } = category
    const estimate = 'Category estimate'
    const added: Product = {
      ...p,
      id: sameId ? spare : p.id,
      category: category.id,
      ...{ diaas, diaasConfidence, leucineMgPerG, leucineConfidence },
      origins: { ...p.origins, diaas: estimate, leucineMgPerG: estimate },
    }
    return { key: JSON.stringify([p.id]), p: added, category, changes: [] }
  })
}

/** Store the ticked products. Nothing is stored if one of them is no longer the one that was shown. */
export function accept(data: Data, shared: Shared[], ticked: string[]): Data | undefined {
  const chosen = propose(data, shared).filter(({ key }) => ticked.includes(key))
  if (chosen.length !== ticked.length) return
  return chosen.reduce((next, { p, category, mine }) => {
    const known = next.categories.some((c) => c.id === category.id)
    return {
      ...next,
      categories: known ? next.categories : [...next.categories, category],
      products: mine ? next.products.map((row) => (row.id === mine.id ? p : row)) : [...next.products, p],
    }
  }, data)
}
