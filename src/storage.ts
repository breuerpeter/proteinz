import { minTarget, maxTarget } from './wheel'
import { createStore, get, promisifyRequest } from 'idb-keyval'
import { canonical, validGTIN } from './gtin'
import { isCurrency, priceStep } from './money'
import {
  blank,
  builtInCategories,
  fresh,
  nutrients,
  other,
  type Data,
  type Product,
  type Quality,
} from './model'

const store = createStore('protein-compare', 'data')
// The row as an earlier version left it. Only a release that repairs a faulty upgrade needs it.
const upgradeCopy = 'before-upgrade'
const format = 'protein-compare-collection'
const schemaVersion = 3
// A legacy collection at the old 5 MiB limit grows by one currency field per product.
const legacyBytes = 5 * 1024 * 1024
const maxBytes = 6 * 1024 * 1024
const template = fresh()
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function check(ok: unknown, message = 'Invalid collection data.'): asserts ok {
  if (!ok) throw new Error(message)
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype
}

// Accept exactly the fields saved by this schema. In particular, drafts, ranks and
// device permissions must never enter a collection through a backup.
function shape<T extends object>(value: unknown, example: T): asserts value is T {
  check(
    record(value) &&
      Object.keys(value).length === Object.keys(example).length &&
      Object.keys(example).every((key) => Object.hasOwn(value, key)),
    'Missing or unexpected collection fields.',
  )
}

function text(value: unknown, limit = 500): value is string {
  return typeof value === 'string' && value.length <= limit
}

function utc(value: unknown) {
  if (!text(value, 24) || !Number.isFinite(Date.parse(value))) return false
  const iso = new Date(value).toISOString()
  return iso === value || iso.replace('.000Z', 'Z') === value
}

export function sourceUrl(value: string) {
  if (value === '') return true
  if (!text(value, 2048) || !/^https:\/\/[^\s\\]+$/i.test(value)) return false
  try {
    const url = new URL(value)
    return !url.username && !url.password
  } catch {
    return false
  }
}

function range(value: unknown, max: number, min = 0) {
  return typeof value === 'number' && value >= min && value <= max
}

function checkLabel(label: Quality & { name: string; basis: string }) {
  check(text(label.name) && label.name.trim(), 'Enter a name of up to 500 characters.')
  check(text(label.basis) && label.basis.trim(), 'Confirm the weight basis.')
  const { diaas, leucineMgPerG, diaasConfidence, leucineConfidence } = label
  check(diaas === null || (range(diaas, 300) && diaas > 0), 'Check the DIAAS estimate.')
  check(leucineMgPerG === null || range(leucineMgPerG, 1000), 'Check the leucine estimate.')
  for (const confidence of [diaasConfidence, leucineConfidence]) {
    check(confidence === null || range(confidence, 100), 'Confidence must be from 0 to 100.')
  }
}

const productShape = blank()
export function checkProduct(p: Product) {
  shape(p, p && Object.hasOwn(p, 'servings') ? { ...productShape, servings: 1 } : productShape)
  const counted = Object.hasOwn(p, 'servings')
  if (counted) check(range(p.servings, 1e6) && p.servings! > 0, 'Check the servings per pack.')
  checkLabel(p)
  check(text(p.id) && uuid.test(p.id), 'Invalid product ID.')
  check(isCurrency(p.priceCurrency), 'Unknown price currency.')
  check(
    Number.isSafeInteger(p.priceCents) &&
      // Zero is a pack whose shelf price is still unknown.
      p.priceCents >= 0 &&
      p.priceCents % priceStep(p.priceCurrency) === 0,
    'Invalid price for this currency.',
  )
  check(range(p.grams, Number.MAX_SAFE_INTEGER) && (counted || p.grams > 0), 'Enter a positive pack weight.')
  const maxNutrient = counted ? 50000 : 100
  check(
    range(p.protein, maxNutrient) &&
      p.protein > 0 &&
      range(p.kcal, maxNutrient * 10) &&
      (!p.servings || !p.grams || p.protein * p.servings <= p.grams + 1e-9),
    'Check the protein, weight and calories.',
  )
  for (const key of nutrients) {
    const amount = p[key]
    if (amount === null || range(amount, maxNutrient)) continue
    check(
      text(amount) &&
        /^<\d+(?:\.\d+)?$/.test(amount) &&
        Number(amount.slice(1)) > 0 &&
        Number(amount.slice(1)) <= maxNutrient,
      'Check the optional nutrients.',
    )
  }
  check(p.priceConfirmedAt === null || utc(p.priceConfirmedAt), 'Invalid price date.')
  check(p.importedAt === null || utc(p.importedAt), 'Invalid import date.')
  check(sourceUrl(p.url), 'Enter a valid HTTPS link without credentials.')
  check(text(p.brand) && text(p.retailer) && text(p.notes, 5000), 'Check the brand, retailer and notes.')
  check(
    record(p.origins) &&
      Object.entries(p.origins).every(([key, origin]) => /^[a-z][a-z0-9_]*$/i.test(key) && text(origin)),
    'Invalid field sources.',
  )
}

function backup(data: Data, exportedAt = new Date().toISOString()) {
  return JSON.stringify({ format, schemaVersion, exportedAt, ...data })
}

export function validate(data: unknown): asserts data is Data {
  shape(data, template)
  const { settings, categories, products, starred } = data
  check(text(data.catalogVersion) && data.catalogVersion.trim(), 'Missing catalog version.')
  check(record(settings))
  const { currencyPending: _, ...core } = template.settings
  if (Object.hasOwn(settings, 'currencyPending')) {
    shape(settings, { ...core, currencyPending: false })
    check(
      typeof settings.currencyPending === 'boolean' &&
        (!settings.currencyPending || (Array.isArray(products) && products.every((p) => !p.priceCents))),
    )
  } else shape(settings, core)
  check(isCurrency(settings.currency), 'Unknown display currency.')
  const { targetGrams, sort } = settings
  check(range(targetGrams, maxTarget, minTarget) && Number.isInteger(targetGrams), 'Invalid protein target.')
  check(['cost', 'calories', 'balanced'].includes(sort), 'Invalid sort order.')
  check(Array.isArray(categories) && Array.isArray(products) && Array.isArray(starred))
  const categoryIds = new Set<number>()
  for (const category of categories) {
    shape(category, template.categories[0])
    checkLabel(category)
    check(
      Number.isSafeInteger(category.id) && category.id >= 0 && !categoryIds.has(category.id),
      'Invalid or duplicate category ID.',
    )
    categoryIds.add(category.id)
  }
  check(
    builtInCategories.every((c) => categoryIds.has(c.id)),
    'Missing starter categories.',
  )

  const ids = new Set<string>()
  const starterIds = new Set<string>()
  const codes = new Set<string>()
  for (const p of products) {
    checkProduct(p)
    check(categoryIds.has(p.category), 'Unknown product category.')
    check(!ids.has(p.id), 'Duplicate product ID.')
    ids.add(p.id)
    if (p.starterId !== null) {
      check(
        typeof p.starterId === 'string' &&
          /^p(0[1-9]|[12]\d|3[0-3])$/.test(p.starterId) &&
          !starterIds.has(p.starterId),
        'Unknown or duplicate starter product.',
      )
      starterIds.add(p.starterId)
    }
    if (p.barcode !== '') {
      check(text(p.barcode) && validGTIN(p.barcode), 'Invalid barcode.')
      const code = canonical(p.barcode)
      check(!codes.has(code), 'Another product already has this barcode.')
      codes.add(code)
    }
  }
  check(
    new Set(starred).size === starred.length && starred.every((id) => ids.has(id)),
    'A starred product is missing or listed twice.',
  )
  // Apply the same bound on save as on import so every export can be restored.
  check(new Blob([backup(data)]).size <= maxBytes, 'The collection exceeds 6 MiB.')
}

// Earlier V2 collections could assign one of these groups to a custom category.
function dropGroups(categories: unknown[]) {
  const groups = ['Dairy', 'Legumes and soy', 'Whey powders', 'Meat and fish', 'Grains and pasta', 'Nuts']
  for (const category of categories) {
    if (!record(category) || !Object.hasOwn(category, 'group')) continue
    check(
      !template.categories.some((c) => c.id === category.id) &&
        text(category.group) &&
        groups.includes(category.group),
      'Invalid food group.',
    )
    delete category.group
  }
}

// Up to V2 a category had one favorite, and Best balance had adjustable weights.
function starFavorites(data: Record<string, unknown>) {
  const { preferred, products, settings } = data
  check(record(preferred) && Array.isArray(products) && record(settings) && record(settings.weights))
  const favorites = Object.entries(preferred)
  check(
    favorites.every(([category, id]) =>
      products.some((p) => record(p) && p.id === id && String(p.category) === category),
    ),
    'A preferred product is missing or belongs to another category.',
  )
  data.starred = favorites.map(([, id]) => id)
  delete data.preferred
  delete settings.weights
}

// Migrate only the clone returned by IndexedDB or the parsed file in memory.
// An invalid input must never rewrite the stored row.
function decode(data: unknown, version: unknown): Data {
  if (version === 1) {
    check(record(data) && record(data.settings) && Array.isArray(data.products))
    check(!Object.hasOwn(data.settings, 'currency'))
    data.settings.currency = 'EUR'
    for (const product of data.products) {
      check(record(product) && !Object.hasOwn(product, 'priceCurrency'))
      product.priceCurrency = 'EUR'
    }
  } else {
    check(version === 2 || version === 3, 'Unsupported collection version.')
    check(record(data) && Array.isArray(data.categories))
  }
  if (version === 2) dropGroups(data.categories as unknown[])
  if (version !== 3) starFavorites(data)
  validate(data)
  if (!data.categories.some((c) => c.id === other.id)) data.categories.push(other)
  return data
}

type Stored = { schemaVersion: 1 | 2 | 3; revision: number; data: unknown }

/** Storage works, but holds data that this version cannot open. A later version can. */
export class UnreadableError extends Error {}

function read(row: Stored | undefined) {
  if (row === undefined) return { revision: 0, data: fresh() }
  try {
    shape(row, { schemaVersion: 1, revision: 0, data: template })
    check(Number.isSafeInteger(row.revision) && row.revision > 0, 'Unsupported collection version.')
    return { revision: row.revision, data: decode(row.data, row.schemaVersion) }
  } catch (e) {
    throw new UnreadableError((e as Error).message)
  }
}

export async function load() {
  return read(await get<Stored>('collection', store))
}

export class ConflictError extends Error {
  constructor() {
    super('Your products changed in another tab.')
  }
}

/** `erase` is for a reset, which promises to delete everything, including the copy from before an upgrade. */
export async function commit(data: Data, expected: number, erase = false): Promise<number> {
  const snapshot = structuredClone(data)
  validate(snapshot)
  const revision = expected + 1
  // The read, the revision check and both writes share one transaction, so all of it happens or none.
  await store('readwrite', async (rows) => {
    const row = await promisifyRequest<Stored | undefined>(rows.get('collection'))
    // Reading upgrades the row in place, so set the original aside first.
    const before = row && row.schemaVersion !== schemaVersion ? structuredClone(row) : undefined
    if (read(row).revision !== expected) throw new ConflictError()
    try {
      if (erase) rows.delete(upgradeCopy)
      else if (before) rows.put(before, upgradeCopy)
      rows.put({ schemaVersion, revision, data: snapshot }, 'collection')
    } catch (e) {
      rows.transaction.abort()
      throw e
    }
    await promisifyRequest(rows.transaction)
  })
  return revision
}

function download(content: string, date: string) {
  const file = new Blob([content], { type: 'application/json;charset=utf-8' })
  const link = document.createElement('a')
  link.download = `proteinz-${date.slice(0, 10)}.json`
  link.href = URL.createObjectURL(file)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
}

export function exportFile(data: Data): void {
  validate(data)
  const now = new Date().toISOString()
  download(backup(data, now), now)
}

/**
 * Whatever storage holds. A backup has room for the data and its version, so the version that can read them
 * can restore it. A row with anything else in it is kept whole instead.
 */
export async function storedCopy(exportedAt = new Date().toISOString()) {
  const row = await get<unknown>('collection', store)
  if (record(row) && record(row.data)) {
    const { schemaVersion, revision: _revision, data, ...rest } = row
    if (!Object.keys(rest).length) return JSON.stringify({ format, schemaVersion, exportedAt, ...row.data })
  }
  return JSON.stringify({ format, exportedAt, row })
}

export async function exportStored() {
  const now = new Date().toISOString()
  download(await storedCopy(now), now)
}

export async function parseBackup(file: File): Promise<Data> {
  check(file.size <= maxBytes, 'Choose a JSON backup of up to 6 MiB.')
  let content: unknown
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true })
    content = JSON.parse(decoder.decode(await file.arrayBuffer()))
  } catch {
    throw new Error('Choose a valid UTF-8 JSON backup.')
  }
  check(record(content) && content.format === format, 'Unsupported backup format or version.')
  const { format: _format, schemaVersion, exportedAt, ...data } = content
  if (schemaVersion === 1) check(file.size <= legacyBytes, 'The legacy backup exceeds 5 MiB.')
  check(utc(exportedAt), 'Invalid backup date.')
  return decode(data, schemaVersion)
}
