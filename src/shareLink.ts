import { newCategory } from './draft'
import { kjOrigin, offCode, offPage, sourceCode } from './lookup'
import {
  blank,
  builtInCategories,
  fresh,
  other,
  type Category,
  type Data,
  type nutrients,
  type Product,
} from './model'
import type { Currency } from './money'
import { validate } from './storage'

// Chat apps handle links of this length. It holds about 20 complete labels.
export const maxLink = 2000

export type Shared = {
  p: Product
  /** Set for a category that is not built in. */
  category?: Category
  /** The product's ID here if its own is taken. It is made once, so every comparison agrees on it. */
  spare: string
}
type Nutrient = Product[(typeof nutrients)[number]]
// One product in a link. Shared links never expire, so version 1 keeps this order for good.
type Packed = [
  id: string, // 32 hex digits
  name: string,
  brand: string,
  barcode: string,
  category: number | string, // a built-in ID, or the name of a custom category
  basis: string, // what the weight and amounts refer to, such as drained
  servings: number, // 0 for per 100 g
  grams: number,
  protein: number,
  kcal: number,
  salt: Nutrient,
  fiber: Nutrient,
  fat: Nutrient,
  saturatedFat: Nutrient,
  carbohydrate: Nutrient,
  sugars: Nutrient,
  priceCents: number, // 0 without a price
  priceCurrency: Currency,
  priceConfirmedAt: number | null, // milliseconds since 1970
  retailer: string,
  importedAt: number | null, // set for an Open Food Facts label
  source: string, // the code of its product page, which can differ from the barcode
  kilojoules: 0 | 1, // 1 if the energy was converted
]

const builtIns = [...builtInCategories, other]
export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

function pack(p: Product, categories: Category[]): Packed {
  const builtIn = builtIns.some((c) => c.id === p.category)
  return [
    p.id.replaceAll('-', ''),
    p.name,
    p.brand,
    p.barcode,
    builtIn ? p.category : categories.find((c) => c.id === p.category)!.name,
    p.basis,
    p.servings ?? 0,
    p.grams,
    p.protein,
    p.kcal,
    p.salt,
    p.fiber,
    p.fat,
    p.saturatedFat,
    p.carbohydrate,
    p.sugars,
    p.priceCents,
    p.priceCurrency,
    p.priceConfirmedAt ? Date.parse(p.priceConfirmedAt) : null,
    p.retailer,
    p.importedAt ? Date.parse(p.importedAt) : null,
    p.importedAt ? sourceCode(p) : '',
    p.origins.kcal === kjOrigin ? 1 : 0,
  ]
}

function unpack(row: Packed, customCategory: (name: string) => Category): Shared {
  const [id, name, brand, barcode, group, basis, servings, grams, protein, kcal, ...rest] = row
  const [salt, fiber, fat, saturatedFat, carbohydrate, sugars, priceCents, priceCurrency, ...origin] = rest
  const [priceConfirmedAt, retailer, importedAt, source, kilojoules] = origin
  // Check what is converted here. The rest is validated with the whole product.
  const dated = [priceConfirmedAt, importedAt].every((time) => time === null || Number.isInteger(time))
  const credited = source === '' || (importedAt !== null && offCode(offPage + source) === source)
  if (row.length !== 23 || !dated || !credited || ![0, 1].includes(kilojoules))
    throw new Error('Unexpected contents')
  const category = typeof group === 'string' ? customCategory(group) : undefined
  const date = (time: number | null) => (time === null ? null : new Date(time).toISOString())
  const p: Product = {
    ...blank(),
    id: id.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-'),
    name,
    brand,
    barcode,
    category: category?.id ?? builtIns.find((c) => c.id === group)!.id,
    basis,
    ...(servings === 0 ? {} : { servings }),
    grams,
    protein,
    kcal,
    salt,
    fiber,
    fat,
    saturatedFat,
    carbohydrate,
    sugars,
    priceCents,
    priceCurrency,
    priceConfirmedAt: date(priceConfirmedAt),
    retailer,
    importedAt: date(importedAt),
    url: source && offPage + source,
    origins: kilojoules ? { kcal: kjOrigin } : {},
  }
  return { p, category, spare: crypto.randomUUID() }
}

const base64 = (bytes: string) => btoa(bytes).replace(/=+$/, '')
const convert = (data: BlobPart, through: CompressionStream | DecompressionStream) =>
  new Response(new Blob([data]).stream().pipeThrough(through))

/** A link that carries the products. Browsers never send the part after # to a server. */
export async function shareLink(products: Product[], { categories }: Pick<Data, 'categories'>) {
  const json = JSON.stringify(products.map((p) => pack(p, categories)))
  const zipped = await convert(json, new CompressionStream('deflate')).arrayBuffer()
  const text = Array.from(new Uint8Array(zipped), (byte) => String.fromCharCode(byte)).join('')
  // Chat apps can restyle _ and drop closing punctuation. Use plain Base64 and end on a digit.
  return location.origin + '/#import=' + base64(text) + '&v=1'
}

const pattern = /#import=([A-Za-z0-9+/]*)(?:&v=(\d+))?/
export const isShareLink = (text: string) => text.includes('#import=')
/** The link in a pasted message, without the text around it. */
export const linkIn = (message: string) => location.origin + '/' + pattern.exec(message)![0]

/** Read the products from a link. Never trust its contents. */
export async function readLink(link: string): Promise<Shared[]> {
  const [, payload = '', version] = pattern.exec(link) ?? []
  if (version && version !== '1')
    throw new Error(
      'This link comes from a newer version of proteinz. Open the app online to update it, then try again.',
    )
  try {
    // The zlib checksum catches changed contents. The size limit bounds the work.
    if (!version || payload.length > 4 * maxLink) throw new Error('Incomplete link')
    const text = atob(payload)
    // The last character can have spare bits, which decoding ignores.
    if (base64(text) !== payload) throw new Error('Altered link')
    const bytes = Uint8Array.from(text, (char) => char.charCodeAt(0))
    const rows: Packed[] = JSON.parse(await convert(bytes, new DecompressionStream('deflate')).text())
    if (!Array.isArray(rows) || !rows.length) throw new Error('Unexpected contents')
    const customs: Category[] = []
    const shared = rows.map((row) =>
      unpack(row, (name) => {
        const known = customs.find((c) => sameName(c.name, name))
        if (known) return known
        const created = newCategory(name, [...builtIns, ...customs])
        customs.push(created)
        return created
      }),
    )
    const { settings, categories, ...collection } = fresh()
    validate({
      ...collection,
      settings: { ...settings, currencyPending: false },
      categories: [...categories, ...customs],
      products: shared.map(({ p }) => p),
    })
    return shared
  } catch {
    throw new Error(
      'This link is incomplete or damaged. Open the full message and tap the link again, or ask for a new one.',
    )
  }
}
