import { describe, expect, it } from 'vitest'
import { starters } from './test-products'
import { fresh } from './model'
import {
  start,
  save,
  changeCategory,
  findMatch,
  readNumber,
  exampleOffer,
  exampleComparison,
  selectCategory,
  cancelCategory,
} from './draft'
const [a, b] = starters
const empty = fresh()
const now = '2026-03-19T13:02:06.815Z'
const usual = {
  ...a,
  id: crypto.randomUUID(),
  priceConfirmedAt: now,
  barcode: '012345678905',
}
const data = { ...empty, products: [usual], preferred: { 0: usual.id } }
describe('draft safety', () => {
  it('keeps both selectable examples outside the real collection', () => {
    const demo = exampleOffer()
    expect(demo).toMatchObject({ example: true, price: '3.00' })
    expect(
      exampleComparison(empty)
        .products.map((p) => p.name)
        .sort(),
    ).toEqual(['Greek yogurt', 'Protein bar'])
    expect(empty.products).toHaveLength(0)
  })
  it('cancelling a new category keeps other draft edits', () => {
    const draft = start(b)
    const changed = selectCategory(draft, data.categories[1])
    const custom = selectCategory(changed, { ...data.categories[1], id: 21, name: 'Dessert' }, true)
    const result = cancelCategory({
      ...custom,
      p: { ...custom.p, priceCents: 150 },
    })
    expect(result.p.category).toBe(1)
    expect(result.p.priceCents).toBe(150)
  })
  it('saves the price, currency and label together, dating only a changed price', () => {
    const p = {
      ...usual,
      priceCurrency: 'USD' as const,
      priceCents: 205,
      protein: 10,
    }
    expect(save(data, p, 'prefer').products[0]).toEqual(usual)
    const updated = save(data, p, 'label').products[0]
    expect(updated).toEqual({ ...p, priceConfirmedAt: expect.any(String) })
    expect(updated.priceConfirmedAt).not.toEqual(now)
    const labelOnly = { ...usual, name: 'Updated label', protein: 10 }
    expect(save(data, labelOnly, 'label').products[0]).toEqual(labelOnly)
    expect(save(data, { ...usual, priceCurrency: 'USD' }, 'label').products[0].priceConfirmedAt).not.toEqual(
      now,
    )
    expect(usual.priceCents).toBe(129)
  })
  it('replaces a pointer atomically and clears it on a move', () => {
    const next = save(data, { ...start(b).p, priceCents: 110 }, 'prefer')
    expect(next.products).toHaveLength(2)
    expect(next.preferred[0]).toEqual(next.products[1].id)
    const moved = changeCategory(usual, data.categories[4])
    expect(moved.diaas).toBe(133)
    expect(save(data, moved, 'label').preferred).toEqual({})
  })
  it('matches effectively equivalent codes, and never names', () => {
    expect(findMatch(data, { barcode: '00012345678905' })).toBe(usual)
    expect(findMatch(data, { name: a.name })).toBeUndefined()
  })
  it('rejects invalid labels and accepts literal zeros in optional fields', () => {
    for (const raw of ['1.', '-1', '1e2', 'nan', '10 01', '0', '101']) expect(readNumber(raw, 100)).toBeNull()
    expect(readNumber('0', 100, true)).toBe(0)
    expect(readNumber('10,6', 100)).toBe(10.6)
  })
})
