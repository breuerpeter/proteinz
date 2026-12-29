import { blank, other, unknown, type Product, type Category, type Data } from './model'
import { canonical, validGTIN } from './gtin'
import { update } from './merge'
import { sourceUrl } from './storage'

export function readNumber(raw: string, max: number, zero = false) {
  const clean = raw.trim().replace(',', '.')
  const n = Number(clean)
  return /^\d+(\.\d+)?$/.test(clean) && (zero ? n >= 0 : n > 0) && n <= max ? n : null
}
export function findMatch(data: Data, item: Partial<Product>) {
  return (
    data.products.find((p) => p.id === item.id) ??
    data.products.find(
      (p) => item.barcode && p.barcode && canonical(p.barcode) === canonical(item.barcode),
    ) ??
    data.products.find((p) => item.starterId && p.starterId === item.starterId)
  )
}
/** A category of the shopper's own. Built-in ones use the lower IDs. */
export function newCategory(name: string, categories: Category[]): Category {
  let id: number
  do {
    id = 13 + crypto.getRandomValues(new Uint32Array(1))[0]
  } while (categories.some((c) => c.id === id))
  return { ...unknown, id, name, basis: 'as sold' }
}
export function changeCategory(p: Product, c: Category): Product {
  return {
    ...p,
    category: c.id,
    basis: c.basis,
    diaas: c.diaas,
    diaasConfidence: c.diaasConfidence,
    leucineMgPerG: c.leucineMgPerG,
    leucineConfidence: c.leucineConfidence,
    origins: {
      ...p.origins,
      category: 'Edited',
      diaas: 'Category estimate',
      leucineMgPerG: 'Category estimate',
    },
  }
}
// An edit in progress. Nothing here reaches the list before the keypad or Save finishes it.
export type Draft = {
  p: Product
  base?: Product
  fields: Record<string, string>
  invalid: string[]
  changed: boolean
  custom?: {
    category: Category
    before: Pick<Draft, 'p' | 'fields' | 'invalid'>
  }
  copiedGrams?: number
  warning?: string
}
const values = ({ origins: _, ...rest }: Product) => JSON.stringify(rest)
/** Typing a value back to what it was leaves nothing to save. */
export function hasChanges({ p, base, changed, custom, invalid }: Draft): boolean {
  if (custom || !base) return changed || !!custom
  return invalid.length > 0 || values(p) !== values(base)
}

// Switching categories replaces the weight basis and quality inputs together.
const qualityKeys = Object.keys(unknown) as (keyof typeof unknown)[]
export function selectCategory(d: Draft, category: Category, create = false): Draft {
  const keep = (key: string) => !Object.hasOwn(unknown, key)
  return {
    ...d,
    p: changeCategory(d.p, category),
    custom: create ? { category, before: d } : undefined,
    fields: Object.fromEntries(Object.entries(d.fields).filter(([k]) => keep(k))),
    invalid: d.invalid.filter(keep),
    changed: d.changed || !create,
  }
}

// Undo only the category change. Other fields, including a new shelf price, stay editable.
export function cancelCategory(d: Draft): Draft {
  if (!d.custom) return d
  const { before } = d.custom
  const p = {
    ...d.p,
    category: before.p.category,
    basis: before.p.basis,
    origins: { ...d.p.origins },
  }
  const fields = { ...d.fields }
  const invalid = d.invalid.filter((key) => !Object.hasOwn(unknown, key))
  for (const key of qualityKeys) {
    p[key] = before.p[key]
    if (key in before.fields) fields[key] = before.fields[key]
    else delete fields[key]
    if (before.invalid.includes(key)) invalid.push(key)
  }
  for (const key of ['category', 'basis', ...qualityKeys]) {
    if (key in before.p.origins) p.origins[key] = before.p.origins[key]
    else delete p.origins[key]
  }
  return { ...d, p, fields, invalid, custom: undefined }
}

// Pure protein has about 4 kcal per gram. A lower figure usually mixes two portion sizes.
export const lowEnergy = (p: Product) => p.kcal > 0 && p.kcal < 3.8 * p.protein
export const overweight = (p: Product) => !!(p.grams && p.servings && p.servings * p.protein > p.grams + 1e-9)

/** The list can store this label. Its price can follow later. */
export function complete({ p, custom, invalid, copiedGrams }: Draft, categories: Category[]) {
  const category = custom?.category ?? categories.find((c) => c.id === p.category)
  return !!(
    p.name.trim() &&
    category?.name.trim() &&
    p.basis.trim() &&
    p.protein &&
    (p.servings === undefined ? p.grams : p.servings) &&
    !overweight(p) &&
    !invalid.length &&
    (!p.barcode || validGTIN(p.barcode)) &&
    sourceUrl(p.url) &&
    (copiedGrams === undefined || (p.grams && p.grams !== copiedGrams))
  )
}

/** Fill a draft from an online label. Fields the shopper typed always win. */
export function fill(d: Draft, found: Partial<Product>, categories: Category[]): Draft {
  const c = categories.find((c) => c.id === found.category)
  const base = c ? changeCategory(d.p, c) : d.p.category === -1 ? changeCategory(d.p, other) : d.p
  const p = { ...base, ...found, origins: { ...base.origins, ...found.origins } }
  for (const key of Object.keys(d.p.origins) as (keyof Product)[]) {
    if (d.p.origins[key] !== 'Edited') continue
    Object.assign(p, { [key]: d.p[key] })
    p.origins[key] = 'Edited'
  }
  if (d.p.origins.category === 'Edited') {
    p.basis = d.p.basis
    for (const key of qualityKeys) p[key] = d.p[key]
  }
  return { ...d, p }
}

export function copySize(d: Draft): Draft {
  const { p } = d
  const copiedGrams = d.base?.grams || d.copiedGrams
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
  if (copiedGrams) {
    next.grams = 0
    if (p.servings !== undefined) next.servings = 0
  }
  return { ...start(next), copiedGrams: copiedGrams || undefined, custom: d.custom, changed: true }
}

export function start(p: Product = blank(), base?: Product): Draft {
  return { p, base, fields: {}, invalid: [], changed: false }
}

// Date a price only when it is new or changed. An unrelated edit keeps the old date.
export function save(data: Data, p: Product, custom?: Category): Data {
  const old = data.products.find((o) => o.id === p.id)
  const samePrice = old && old.priceCents === p.priceCents && old.priceCurrency === p.priceCurrency
  const priceConfirmedAt = !p.priceCents ? null : samePrice ? old.priceConfirmedAt : new Date().toISOString()
  const product = { ...p, priceConfirmedAt }
  const known = !custom || custom.id !== p.category || data.categories.some((c) => c.id === custom.id)
  return {
    ...data,
    categories: known ? data.categories : [...data.categories, custom],
    products: old ? data.products.map((o) => (o === old ? product : o)) : [...data.products, product],
  }
}

export function star(data: Data, id: string, on: boolean): Data {
  if (data.starred.includes(id) === on || !data.products.some((p) => p.id === id)) return data
  return { ...data, starred: on ? [...data.starred, id] : data.starred.filter((other) => other !== id) }
}

export type Removed = { product: Product; index: number; starred: boolean }
/** Every index counts without the products removed before it. */
export function remove(data: Data, ids: string[]): { data: Data; removed: Removed[] } {
  const removed: Removed[] = []
  let { products } = data
  for (const id of ids) {
    const index = products.findIndex((p) => p.id === id)
    if (index < 0) continue
    removed.push({ product: products[index], index, starred: data.starred.includes(id) })
    products = products.filter((p) => p.id !== id)
  }
  if (!removed.length) return { data, removed }
  return { data: { ...data, products, starred: data.starred.filter((id) => !ids.includes(id)) }, removed }
}

/**
 * A deleted product that is on the list again, because of Undo, a link or another scan. The barcode decides
 * before the ID, so that filling it up never gives two products the same code.
 */
export const findReturned = (data: Data, deleted: Product) =>
  findMatch(data, { barcode: deleted.barcode }) ?? findMatch(data, deleted)

// Undo the latest deletion first, so every product returns to its own place.
export function restore(data: Data, removed: Removed[]): Data {
  return removed.reduceRight((next, { product, index, starred }) => {
    const back = findReturned(next, product)
    if (back) {
      // Keep the one that came back, and return what it lacks.
      const { id, starterId, notes } = back
      const whole = { ...update(product, back), id, starterId, notes: notes || product.notes }
      const found = { ...next, products: next.products.map((p) => (p === back ? whole : p)) }
      return starred ? star(found, id, true) : found
    }
    const products = [...next.products]
    products.splice(index, 0, product)
    return { ...next, products, starred: starred ? [...next.starred, product.id] : next.starred }
  }, data)
}
