import { expect, it } from 'vitest'
import { starters } from './test-products'
import { fresh, other, unknown, type Product } from './model'
import { validate } from './storage'
import { withTrip } from './upgrade'

const now = 1_800_000_000_000
const day = 86_400_000
const pack = (patch: Partial<Product> = {}): Product => ({
  ...starters[1],
  id: crypto.randomUUID(),
  starterId: null,
  priceConfirmedAt: null,
  ...patch,
})
const trip = (items: object[], updated = now) => JSON.stringify({ updated, items, fallback: 'manual' })

it('moves priced and unpriced packs behind the saved ones, without inventing a price date', () => {
  const saved = { ...fresh(), products: [pack()] }
  const packs = [pack({ priceCents: 0 }), pack({ priceCents: 110 })]
  const next = withTrip(saved, trip(packs.map((p) => ({ p }))), now)
  expect(next.products).toEqual([saved.products[0], ...packs])
  expect(() => validate(next)).not.toThrow()
  // A second launch before the old entry is gone must not duplicate anything.
  expect(withTrip(next, trip(packs.map((p) => ({ p }))), now)).toBe(next)
})

it('keeps a custom category, and falls back to Other when it is missing', () => {
  const category = { ...unknown, id: 77, name: 'Dessert', basis: 'as sold' }
  const items = [{ p: pack({ category: 77 }), category }, { p: pack({ category: 78 }) }]
  const next = withTrip(fresh(), trip(items), now)
  expect(next.categories.at(-1)).toEqual(category)
  expect(next.products.map((p) => p.category)).toEqual([77, other.id])
  expect(() => validate(next)).not.toThrow()
})

it('skips a pack whose barcode is already in the list', () => {
  const saved = { ...fresh(), products: [pack({ barcode: '012345678905' })] }
  expect(withTrip(saved, trip([{ p: pack({ barcode: '00012345678905' }) }]), now)).toBe(saved)
})

it('moves nothing from an expired or broken trip, and skips only the damaged pack', () => {
  const data = fresh()
  const p = pack()
  expect(withTrip(data, trip([{ p }], now - day + 1), now).products).toEqual([p])
  for (const raw of [null, '{', 'null', '[]', '{}', trip([{ p }], now - day), trip([])])
    expect(withTrip(data, raw, now)).toBe(data)
  expect(withTrip(data, trip([{}, { p: { ...p, protein: 0 } }, { p }]), now).products).toEqual([p])
})
