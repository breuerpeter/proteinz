import { deflateSync, inflateSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import { blank, fresh, unknown, type Data, type Product } from './model'
import { validate } from './storage'
import { starters } from './test-products'
import { accept, propose } from './proposals'
import { isShareLink, linkIn, maxLink, readLink, shareLink, type Shared } from './shareLink'

// The compared amounts follow the browser's locale, which is read on import.
vi.hoisted(() => {
  vi.stubGlobal('navigator', { languages: ['en-IE'] })
  vi.stubGlobal('location', { origin: 'https://protei.nz' })
})

// The products are written by hand from the documented order. The link below was made from them
// with Python's zlib and base64, so it also checks that old links stay readable.
const skyrRow = [
  ...['0b5af1de8c3d4c5e9f00112233445566', 'ja! Skyr Natur', 'ja!', '4337256114837', 0, 'as sold', 0, 500],
  ...[10.6, 65, 0.1, null, 0.2, '<0.1', 4, 4, 129, 'EUR', 1797069600000, 'REWE'],
  ...[1796896800000, '4337256114837', 0],
]
const barRow = [
  ...['7d44408a1f0c4e2b8a6655443322110f', 'Käse-Riegel', '', '', 'Snacks', 'as sold', 2, 0],
  ...[20, 150, null, null, null, null, null, null, 250, 'CHF', null, '', null, '', 1],
]
const quarkRow = [
  ...['1f0e9d8c7b6a4544b3322110ffeeddcc', 'Magerquark', 'Milbona', '20005122', 1, 'as sold', 0, 500],
  ...[12, 67, null, null, null, null, null, null, 0, 'EUR', null, 'Lidl', null, '', 0],
]
const link =
  'https://protei.nz/#import=eNqFkM1KA0EMx1+l5hxLkp2PXfAmFcGPQ4t4KD3MzsyW2qXFXXvwfXwTX8ysW6ko4kzI5B9C8pssl0C1DQ2nXMYimWhz1RAxixSFMdY6BwhP4Wyy2L52k/vwcujGhHpTFF6sYzZl4QEJIfSTft+mIbZEyDR16CzSlHF3aFsNBOFCJaDRy1IhzB7mgOwrT65yNByE+exx9pl0pdox+XPcCpfgkzGGysANRZOlLoNz1hotFWGmRilv3t/6fD7f5HVuVY622IW47eEbsSizKLKlEfVPJ1oBl9dXMEo4vTwQKUmuUhl97YJRkvoLpck5pRh15l1Y5+75ELrtIDZtvd8FjUR/aXXx2uj3JgWd/weMjrsccW43qT2h0Wr1Ab1ag3c&v=1'
const skyr: Product = {
  ...blank(),
  id: '0b5af1de-8c3d-4c5e-9f00-112233445566',
  name: 'ja! Skyr Natur',
  brand: 'ja!',
  barcode: '4337256114837',
  category: 0,
  basis: 'as sold',
  diaas: 141,
  diaasConfidence: 50,
  leucineMgPerG: 96,
  leucineConfidence: 50,
  grams: 500,
  protein: 10.6,
  kcal: 65,
  salt: 0.1,
  fat: 0.2,
  saturatedFat: '<0.1',
  carbohydrate: 4,
  sugars: 4,
  priceCents: 129,
  priceCurrency: 'EUR',
  priceConfirmedAt: '2026-12-12T10:00:00.000Z',
  retailer: 'REWE',
  importedAt: '2026-12-10T10:00:00.000Z',
  url: 'https://world.openfoodfacts.org/product/4337256114837',
  origins: { diaas: 'Category estimate', leucineMgPerG: 'Category estimate' },
}
const bar: Product = {
  ...blank(),
  id: '7d44408a-1f0c-4e2b-8a66-55443322110f',
  name: 'Käse-Riegel',
  category: 500,
  basis: 'as sold',
  servings: 2,
  protein: 20,
  kcal: 150,
  priceCents: 250,
  priceCurrency: 'CHF',
  origins: { kcal: 'Open Food Facts · converted from kJ' },
}
const quark: Product = {
  ...blank(),
  id: '1f0e9d8c-7b6a-4544-b332-2110ffeeddcc',
  name: 'Magerquark',
  brand: 'Milbona',
  barcode: '20005122',
  category: 1,
  basis: 'as sold',
  grams: 500,
  protein: 12,
  kcal: 67,
  retailer: 'Lidl',
}
const snacks = { ...unknown, id: 500, name: 'Snacks', basis: 'as sold' }

const encode = (json: string) =>
  'https://protei.nz/#import=' + deflateSync(json).toString('base64').replace(/=+$/, '') + '&v=1'
const linkTo = (...rows: unknown[]) => encode(JSON.stringify(rows))
const rowsIn = (url: string) =>
  JSON.parse(inflateSync(Buffer.from(/#import=(.*)&/.exec(url)![1], 'base64')).toString('utf8'))
const patch = (row: unknown[], values: Record<number, unknown>) =>
  row.map((value, i) => (i in values ? values[i] : value))

describe('share links', () => {
  it('reads the documented version 1 link, also inside a whole message', async () => {
    const message = 'ja! Skyr Natur, Käse-Riegel, Magerquark\n' + link + ' See you at 5'
    const items = await readLink(message)
    const { category } = items[1]
    // A link never carries DIAAS or leucine.
    expect(items.map(({ p }) => p)).toEqual([
      { ...skyr, ...unknown, origins: {} },
      { ...bar, category: category!.id },
      quark,
    ])
    expect(category).toEqual({ ...snacks, id: category!.id })
    expect(category!.id).toBeGreaterThan(12)
    expect(linkIn(message)).toBe(link)
    // A single-line field drops the line break between the names and the link.
    expect(await readLink('Magerquark' + link)).toHaveLength(3)
  })

  it('writes the documented order and leaves private details on the device', async () => {
    const mine = {
      ...skyr,
      starterId: 'p01',
      notes: 'Private note',
      diaas: 90,
      leucineMgPerG: 115,
      origins: { name: 'Edited', diaas: 'Edited', leucineMgPerG: 'Edited' },
    }
    const typedSource = { ...bar, url: 'https://shop.example/private' }
    const url = await shareLink([mine, typedSource, quark], { categories: [...fresh().categories, snacks] })
    expect(rowsIn(url)).toEqual([skyrRow, barRow, quarkRow])
    // Chat apps can restyle _, * and ~, and can leave closing punctuation out of a link.
    expect(url).toMatch(/^https:\/\/protei\.nz\/#import=[A-Za-z0-9+/]+&v=1$/)
  })

  it('keeps every fact of every historical label, with and without a price', async () => {
    const shared = starters.map((p, i) => ({
      ...p,
      id: crypto.randomUUID(),
      priceCents: i % 3 ? p.priceCents : 0,
      priceConfirmedAt: i % 3 === 1 ? '2026-12-20T10:11:12.345Z' : null,
    }))
    for (const p of shared) {
      const [item] = await readLink(await shareLink([p], fresh()))
      expect(item.p).toEqual({ ...p, ...unknown, starterId: null, notes: '', url: '', origins: {} })
    }
  })

  it('credits the product page of an imported label, whatever its barcode says now', async () => {
    for (const barcode of ['', '4006381333931']) {
      const [{ p }] = await readLink(await shareLink([{ ...skyr, barcode }], fresh()))
      expect([p.barcode, p.url, p.importedAt]).toEqual([barcode, skyr.url, skyr.importedAt])
    }
    const manual = { ...skyr, importedAt: null }
    const [{ p }] = await readLink(await shareLink([manual], fresh()))
    expect([p.url, p.importedAt]).toEqual(['', null])
    // A link that the sender typed stays private, and the label is still credited.
    const [typed] = await readLink(await shareLink([{ ...skyr, url: 'https://shop.example/a' }], fresh()))
    expect([typed.p.url, typed.p.importedAt]).toEqual(['', skyr.importedAt])
    // So does one that happens to be another product page.
    const page = { url: skyr.url.replace('4337256114837', '20005122'), origins: { url: 'Edited' } }
    const [other] = await readLink(await shareLink([{ ...skyr, ...page }], fresh()))
    expect([other.p.url, other.p.importedAt]).toEqual(['', skyr.importedAt])
  })

  it('fits about 20 complete labels in one link', async () => {
    const complete = starters.slice(0, 19).map((p, i) => {
      const barcode = String(4000000000000 + i * 829348951)
      return {
        ...p,
        id: crypto.randomUUID(),
        brand: p.name.split(' ')[0],
        barcode,
        retailer: ['REWE', 'dm', 'Lidl'][i % 3],
        priceConfirmedAt: new Date(1797069600000 + i * 977123).toISOString(),
        fat: 0.2 + i / 10,
        saturatedFat: 0.1,
        carbohydrate: 4 + i / 10,
        sugars: 3.9,
      }
    })
    const length = async (n: number) => (await shareLink(complete.slice(0, n), fresh())).length
    expect(await length(1)).toBeLessThan(230)
    expect(await length(19)).toBeLessThanOrEqual(maxLink)
  })

  it('explains a link that was cut short, at any length', async () => {
    const full = linkTo(skyrRow, barRow)
    for (let end = full.indexOf('=') + 1; end < full.length; end++) {
      expect(isShareLink(full.slice(0, end))).toBe(true)
      await expect(readLink(full.slice(0, end))).rejects.toThrow(/incomplete/)
    }
    expect(isShareLink('https://protei.nz/')).toBe(false)
  })

  it('rejects altered and invalid contents without a partial import', async () => {
    const full = linkTo(skyrRow)
    const at = Math.floor(full.length / 2)
    const altered = full.slice(0, at) + (full[at] === 'A' ? 'B' : 'A') + full.slice(at + 1)
    for (const bad of [
      altered,
      encode('{'),
      encode('null'),
      encode('{"products":[]}'),
      linkTo(),
      linkTo(null),
      linkTo(skyrRow, 'product'),
      linkTo(skyrRow, skyrRow),
      linkTo(skyrRow, patch(skyrRow, { 0: barRow[0], 3: '04337256114837' })),
      linkTo(patch(skyrRow, { 0: 'x'.repeat(32) })),
      linkTo(patch(skyrRow, { 1: ' ' })),
      linkTo(patch(skyrRow, { 1: { name: 'Skyr' } })),
      linkTo(patch(skyrRow, { 1: 'x'.repeat(501) })),
      linkTo(patch(skyrRow, { 3: '4337256114830' })),
      linkTo(patch(skyrRow, { 4: 4000 })),
      linkTo(patch(skyrRow, { 4: ' ' })),
      linkTo(patch(skyrRow, { 5: 0 })),
      linkTo(patch(skyrRow, { 6: -1 })),
      linkTo(patch(skyrRow, { 7: 0 })),
      linkTo(patch(skyrRow, { 8: 101 })),
      linkTo(patch(skyrRow, { 13: '<b>' })),
      linkTo(patch(skyrRow, { 16: -1 })),
      linkTo(patch(skyrRow, { 16: 1.5 })),
      linkTo(patch(skyrRow, { 16: null })),
      linkTo(patch(skyrRow, { 17: 'XXX' })),
      linkTo(patch(skyrRow, { 18: 1e18 })),
      linkTo(patch(skyrRow, { 18: false })),
      linkTo(patch(skyrRow, { 18: '2026-12-12' })),
      linkTo(patch(skyrRow, { 20: true })),
      linkTo(patch(skyrRow, { 20: null })),
      linkTo(patch(skyrRow, { 21: 4337256114837 })),
      linkTo(patch(skyrRow, { 21: '../../shop.example' })),
      linkTo(patch(skyrRow, { 21: 'https://shop.example' })),
      linkTo(patch(skyrRow, { 21: null })),
      linkTo(patch(skyrRow, { 22: 2 })),
      linkTo(skyrRow.slice(0, -1)),
      linkTo([...skyrRow, 0]),
    ]) {
      await expect(readLink(bad), bad.slice(0, 100)).rejects.toThrow(/incomplete/)
    }
  })

  it('never takes a changed character for other products', async () => {
    const contents = (shared: Shared[]) =>
      JSON.stringify(shared.map(({ p, category }) => [{ ...p, category: 0 }, category?.name]))
    const sent = contents(await readLink(link))
    const last = link.indexOf('&v=1') - 1
    for (let at = link.indexOf('=') + 1; at <= last; at++)
      for (const letter of 'AQgwdef/') {
        if (letter === link[at]) continue
        const altered = link.slice(0, at) + letter + link.slice(at + 1)
        const got = await readLink(altered).then(contents, (e: Error) => e.message)
        // Compressed data has a few unused bits. A change there still brings the same products.
        if (got !== sent) expect(got).toMatch(/incomplete/)
        // So can the last character. It ends in c here, and only such bits make it d, e or f.
        if (at === last) expect(got, letter).toMatch(/incomplete/)
      }
  })

  it('refuses a link far longer than the app would make', async () => {
    const rows = Array.from({ length: 400 }, () =>
      patch(skyrRow, { 0: crypto.randomUUID().replaceAll('-', ''), 3: '' }),
    )
    expect(await readLink(linkTo(...rows.slice(0, 40)))).toHaveLength(40)
    expect(linkTo(...rows).length).toBeGreaterThan(4 * maxLink)
    await expect(readLink(linkTo(...rows))).rejects.toThrow(/incomplete/)
  })

  it('asks for an update when a newer app made the link', async () => {
    await expect(readLink(link.replace('v=1', 'v=2'))).rejects.toThrow(/newer version/)
  })
})

describe('shared products and the list', () => {
  const mine: Product = {
    ...skyr,
    id: crypto.randomUUID(),
    starterId: 'p01',
    // The same code, as another scanner reports it.
    barcode: '04337256114837',
    priceCents: 110,
    priceConfirmedAt: '2026-12-03T09:00:00.000Z',
    retailer: 'Lidl',
    url: 'https://shop.example/skyr',
    notes: 'Bottom shelf',
    origins: { name: 'Edited' },
  }
  const base = fresh()
  const list = (...products: Product[]): Data => ({
    ...base,
    settings: { ...base.settings, currencyPending: false },
    products,
    starred: products.slice(0, 1).map((p) => p.id),
  })
  /** Tick everything that is offered and check that the result can be stored. */
  function acceptAll(data: Data, shared: Shared[]) {
    const next = accept(
      data,
      shared,
      propose(data, shared).map(({ key }) => key),
    )!
    expect(() => validate(next)).not.toThrow()
    return next
  }

  it('offers new products as they were shared', async () => {
    const shared = await readLink(link)
    const offers = propose(list(), shared)
    expect(offers[0]).toMatchObject({ p: skyr, changes: [] })
    expect(offers.map((offer) => offer.mine)).toEqual([undefined, undefined, undefined])
    const next = acceptAll(list(), shared)
    expect(next.products.map((p) => [p.name, p.priceCents, p.priceCurrency, p.priceConfirmedAt])).toEqual([
      ['ja! Skyr Natur', 129, 'EUR', '2026-12-12T10:00:00.000Z'],
      ['Käse-Riegel', 250, 'CHF', null],
      ['Magerquark', 0, 'EUR', null],
    ])
    expect(next.categories.at(-1)).toMatchObject({ name: 'Snacks', id: next.products[1].category })
    expect(next.starred).toEqual([])
  })

  it('finds a match by barcode and lists only what would change', async () => {
    const data = list(mine)
    const shared = await readLink(linkTo(skyrRow))
    const [offer] = propose(data, shared)
    expect(offer.mine).toBe(mine)
    expect(offer.changes).toEqual([
      ['Price', '€1.10', '€1.29'],
      ['Price date', '3 Dec 2026', '12 Dec 2026'],
      ['Shop', 'Lidl', 'REWE'],
    ])
    const next = acceptAll(data, shared)
    expect(next.products).toEqual([
      {
        ...skyr,
        id: mine.id,
        starterId: 'p01',
        barcode: '04337256114837',
        url: 'https://shop.example/skyr',
        notes: 'Bottom shelf',
        origins: { name: 'Edited' },
      },
    ])
    expect(next.starred).toEqual([mine.id])
    expect(data.products).toEqual([mine])
  })

  it('stores nothing if a ticked product is no longer the one that was shown', async () => {
    const shared = await readLink(linkTo(skyrRow, quarkRow))
    const ticked = propose(list(mine), shared).map(({ key }) => key)
    // The price, the match itself or a new product can change in another tab.
    expect(accept(list({ ...mine, priceCents: 119 }), shared, ticked)).toBeUndefined()
    expect(accept(list(), shared, ticked)).toBeUndefined()
    expect(accept(list(mine, { ...quark, id: crypto.randomUUID() }), shared, ticked)).toBeUndefined()
    // Anything else, such as a note, takes part in the update.
    const next = accept(list({ ...mine, notes: 'Top shelf' }, bar), shared, ticked)!
    expect(next.products.map((p) => [p.name, p.priceCents, p.notes])).toEqual([
      ['ja! Skyr Natur', 129, 'Top shelf'],
      ['Käse-Riegel', 250, ''],
      ['Magerquark', 0, ''],
    ])
    // Every product keeps its ID when a refused change runs again.
    expect(accept(list(), shared, [JSON.stringify([quark.id])])!.products[0].id).toBe(quark.id)
  })

  it('prefers the barcode to a product ID, so an update cannot duplicate a barcode', async () => {
    const sameId = { ...skyr, barcode: '', name: 'Renamed' }
    const shared = await readLink(linkTo(skyrRow))
    expect(propose(list(sameId, mine), shared)[0].mine).toBe(mine)
    acceptAll(list(sameId, mine), shared)
    const [byId] = propose(list(sameId), shared)
    expect(byId.mine).toBe(sameId)
    expect(byId.changes).toEqual([
      ['Name', 'Renamed', 'ja! Skyr Natur'],
      ['Barcode', '–', '4337256114837'],
    ])
  })

  it('replaces a product only once when its old barcode now belongs to another', async () => {
    const corrected = patch(skyrRow, { 3: '4006381333931' })
    const successor = patch(skyrRow, { 0: barRow[0], 1: 'Skyr Vanille' })
    const data = list(skyr)
    const shared = await readLink(linkTo(corrected, successor))
    const offers = propose(data, shared)
    expect(offers.map((offer) => offer.mine)).toEqual([undefined, skyr])
    for (const { key } of offers) expect(() => validate(accept(data, shared, [key]))).not.toThrow()
    const next = acceptAll(data, shared)
    expect(next.products.map((p) => [p.name, p.barcode])).toEqual([
      ['Skyr Vanille', '4337256114837'],
      ['ja! Skyr Natur', '4006381333931'],
    ])
    // The new product needs another ID, and gets the same one every time.
    expect(acceptAll(data, shared)).toEqual(next)
  })

  it('never replaces a known barcode, brand or shop with a blank', async () => {
    const shared = await readLink(linkTo(patch(skyrRow, { 2: '', 3: '', 19: '' })))
    const known = { ...skyr, barcode: '012345678905', brand: 'Own brand', retailer: 'Lidl' }
    const [offer] = propose(list(known), shared)
    expect(offer.changes).toEqual([])
    expect(offer.p).toMatchObject({ barcode: '012345678905', brand: 'Own brand', retailer: 'Lidl' })
    // Another price must not be credited to the recipient's shop.
    expect(propose(list({ ...known, priceCents: 119 }), shared)[0].changes).toContainEqual([
      'Shop',
      'Lidl',
      '–',
    ])
  })

  it('keeps the later date for an unchanged price, and shows an older date for another price', async () => {
    const shared = await readLink(linkTo(skyrRow))
    const seen = (priceConfirmedAt: string | null, priceCents = 129, retailer = 'REWE') =>
      propose(list({ ...skyr, priceConfirmedAt, priceCents, retailer }), shared)[0]
    expect(seen('2026-12-20T10:00:00.000Z')).toMatchObject({
      changes: [],
      p: { priceConfirmedAt: '2026-12-20T10:00:00.000Z' },
    })
    expect(seen('2026-12-01T10:00:00.000Z').changes).toEqual([['Price date', '1 Dec 2026', '12 Dec 2026']])
    expect(seen(null).changes).toEqual([['Price date', 'Date unknown', '12 Dec 2026']])
    expect(seen('2026-12-20T10:00:00.000Z', 119).changes).toEqual([
      ['Price', '€1.19', '€1.29'],
      ['Price date', '20 Dec 2026', '12 Dec 2026'],
    ])
    // The shop goes with the date, so nobody appears to have seen a price where they did not.
    expect(seen('2026-12-20T10:00:00.000Z', 129, 'Lidl')).toMatchObject({
      changes: [],
      p: { retailer: 'Lidl', priceConfirmedAt: '2026-12-20T10:00:00.000Z' },
    })
    expect(seen('2026-12-20T10:00:00.000Z', 129, '').changes).toEqual([['Shop', '–', 'REWE']])
    expect(seen('2026-12-01T10:00:00.000Z', 129, 'Lidl').changes).toEqual([
      ['Price date', '1 Dec 2026', '12 Dec 2026'],
      ['Shop', 'Lidl', 'REWE'],
    ])
    // With the same date the sender's correction shows. Backups can store that date without milliseconds.
    for (const date of ['2026-12-12T10:00:00.000Z', '2026-12-12T10:00:00Z'])
      expect(seen(date, 129, 'Lidl').changes).toEqual([['Shop', 'Lidl', 'REWE']])
  })

  it('keeps the recipient’s price, date and shop when the shared product has no price', async () => {
    const unpriced = patch(skyrRow, { 9: 66, 16: 0, 18: null, 19: 'Edeka' })
    const shared = await readLink(linkTo(unpriced))
    const [offer] = propose(list(mine), shared)
    expect(offer.changes).toEqual([['Energy', '65 kcal', '66 kcal']])
    expect(acceptAll(list(mine), shared).products).toMatchObject([
      { kcal: 66, priceCents: 110, priceConfirmedAt: '2026-12-03T09:00:00.000Z', retailer: 'Lidl' },
    ])
    // The other way round the shared price fills the gap.
    const empty = { ...mine, priceCents: 0, priceConfirmedAt: null, retailer: '' }
    expect(propose(list(empty), await readLink(linkTo(skyrRow)))[0].changes).toEqual([
      ['Price', '–', '€1.29'],
      ['Price date', '–', '12 Dec 2026'],
      ['Shop', '–', 'REWE'],
    ])
  })

  it('shows a different printed basis and facts missing from the shared label', async () => {
    const perPack = patch(skyrRow, { 6: 1, 7: 0, 8: 53, 9: 0, 12: null })
    const shared = await readLink(linkTo(perPack))
    expect(propose(list(skyr), shared)[0].changes).toEqual([
      ['Weight', '500 g', '–'],
      ['Label', 'Per 100 g', 'Per pack'],
      ['Protein', '10.6 g', '53 g'],
      ['Energy', '65 kcal', '–'],
      ['Fat', '0.2 g', '–'],
    ])
    expect(acceptAll(list(skyr), shared).products[0].servings).toBe(1)
    // Back to a label per 100 g, which has no count at all.
    const counted = { ...skyr, servings: 5, grams: 500 }
    expect(acceptAll(list(counted), await readLink(linkTo(skyrRow))).products).toEqual([skyr])
  })

  it('lists every fact that an update would change', async () => {
    const shared = await readLink(linkTo(skyrRow))
    const listed = (own: Partial<Product>) =>
      propose(list({ ...skyr, ...own }), shared)[0].changes.map(([fact]) => fact)
    expect(listed({})).toEqual([])
    const facts: [string, Partial<Product>][] = [
      ['Price', { priceCents: 119 }],
      ['Price', { priceCurrency: 'CHF' }],
      ['Price date', { priceConfirmedAt: null }],
      ['Shop', { retailer: 'Edeka' }],
      ['Name', { name: 'Skyr' }],
      ['Brand', { brand: 'REWE' }],
      ['Barcode', { barcode: '4006381333931' }],
      ['Weight', { grams: 450 }],
      ['Weight basis', { basis: 'drained' }],
      ['Label', { servings: 1 }],
      ['Protein', { protein: 11 }],
      ['Energy', { kcal: 66 }],
      ['Salt', { salt: null }],
      ['Fiber', { fiber: 0 }],
      ['Fat', { fat: 0.3 }],
      ['Saturated fat', { saturatedFat: 0.1 }],
      ['Carbohydrate', { carbohydrate: 5 }],
      ['Sugars', { sugars: '<4' }],
    ]
    for (const [fact, own] of facts) expect(listed(own), fact).toEqual([fact])
    // One ounce is 28.349523125 g. Rounding would hide that the pack weighs something else.
    const ounce = await readLink(linkTo(patch(skyrRow, { 7: 28.349523125 })))
    expect(propose(list({ ...skyr, grams: 28.35 }), ounce)[0].changes).toEqual([
      ['Weight', '28.35 g', '28.349523125 g'],
    ])
  })

  it('reuses a category with the same name and otherwise creates it once', async () => {
    const second = patch(barRow, { 0: skyrRow[0], 1: 'Second bar' })
    const shared = await readLink(linkTo(barRow, second))
    const created = acceptAll(list(), shared)
    expect(created.categories.filter((c) => c.name === 'Snacks')).toHaveLength(1)
    expect(new Set(created.products.map((p) => p.category)).size).toBe(1)
    const spelled = await readLink(linkTo(barRow, patch(second, { 4: 'snacks' })))
    expect(acceptAll(list(), spelled).categories).toHaveLength(base.categories.length + 1)
    // The recipient's category also provides the estimates.
    const estimates = { diaas: 95, diaasConfidence: 80, leucineMgPerG: 90, leucineConfidence: 70 }
    const own = { ...snacks, ...estimates, name: 'snacks ' }
    const known = { ...list(), categories: [...base.categories, own] }
    const reused = acceptAll(known, shared)
    expect(reused.categories).toEqual(known.categories)
    expect(reused.products).toMatchObject([
      { category: 500, ...estimates },
      { category: 500, ...estimates },
    ])
  })

  it('leaves an updated product in its category, with its star, estimates and marks', async () => {
    const estimates = { diaas: 120, diaasConfidence: 90, leucineMgPerG: 88, leucineConfidence: null }
    const marks = { diaas: 'Edited', diaasConfidence: 'Edited', notes: 'Edited', salt: 'Edited' }
    const own = { ...skyr, ...estimates, category: 1, priceCents: 119, notes: 'Mine' }
    const data = list({ ...own, origins: { ...marks, protein: 'Edited', basis: 'Edited' } })
    // Another weight basis says nothing about the protein quality either.
    const shared = await readLink(linkTo(patch(skyrRow, { 5: 'drained', 8: 11 })))
    expect(propose(data, shared)[0].changes).toEqual([
      ['Price', '€1.19', '€1.29'],
      ['Weight basis', 'as sold', 'drained'],
      ['Protein', '10.6 g', '11 g'],
    ])
    const next = acceptAll(data, shared)
    expect(next.starred).toEqual([skyr.id])
    expect(next.products).toMatchObject([{ ...estimates, category: 1, priceCents: 129, notes: 'Mine' }])
    // Only the replaced values lose the mark that the recipient edited them.
    expect(next.products[0].origins).toEqual(marks)
  })

  it('credits a new label to its source, and lists that beside the facts that bring it', async () => {
    const imported = await readLink(linkTo(patch(skyrRow, { 16: 119 })))
    const typed = { ...skyr, importedAt: null, url: '', origins: { protein: 'Edited' } }
    // The label is the same, so it stays the recipient’s own. Only the price is new.
    const [{ p, changes }] = propose(list(typed), imported)
    expect(changes).toEqual([['Price', '€1.29', '€1.19']])
    expect(p).toEqual({ ...typed, priceCents: 119 })
    const source = 'Open Food Facts · 10 Dec 2026'
    expect(propose(list({ ...typed, kcal: 66 }), imported)[0].changes).toEqual([
      ['Price', '€1.29', '€1.19'],
      ['Energy', '66 kcal', '65 kcal'],
      ['Source', '–', source],
    ])
    const earlier = { ...skyr, importedAt: '2026-11-01T10:00:00.000Z' }
    expect(propose(list(earlier), await readLink(linkTo(skyrRow)))[0].changes).toEqual([])
    expect(propose(list({ ...earlier, kcal: 66 }), imported)[0].changes).toContainEqual([
      'Source',
      'Open Food Facts · 1 Nov 2026',
      source,
    ])
  })

  it('keeps a typed source link and never drops the credit for an imported label', async () => {
    const imported = await readLink(linkTo(skyrRow))
    const manual = await readLink(linkTo(patch(skyrRow, { 16: 119, 20: null, 21: '' })))
    const page = (code: string) => 'https://world.openfoodfacts.org/product/' + code
    const after = (own: Partial<Product>, shared: Shared[]) => {
      const { url, importedAt } = propose(list({ ...skyr, kcal: 66, ...own }), shared)[0].p
      return [url, importedAt]
    }
    const typed = 'https://shop.example/skyr'
    const earlier = '2026-11-01T10:00:00.000Z'
    expect(after({ url: typed, importedAt: null }, imported)).toEqual([typed, skyr.importedAt])
    expect(after({ url: '', importedAt: null }, imported)).toEqual([skyr.url, skyr.importedAt])
    const typedPage = { url: page('20005122'), importedAt: null, origins: { url: 'Edited' } }
    expect(after(typedPage, imported)).toEqual([page('20005122'), skyr.importedAt])
    expect(after({ ...typedPage, url: '' }, imported)).toEqual([skyr.url, skyr.importedAt])
    expect(after({ url: page('20005122'), importedAt: earlier }, imported)).toEqual([
      skyr.url,
      skyr.importedAt,
    ])
    expect(after({ url: page('20005122'), importedAt: earlier }, manual)).toEqual([page('20005122'), earlier])
  })
})
