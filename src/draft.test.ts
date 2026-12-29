import { describe, expect, it } from 'vitest'
import { starters } from './test-products'
import { fresh, type Product } from './model'
import { validate } from './storage'
import {
  start,
  save,
  complete,
  copySize,
  fill,
  hasChanges,
  lowEnergy,
  overweight,
  changeCategory,
  findMatch,
  findReturned,
  readNumber,
  star,
  remove,
  restore,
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
const data = { ...empty, products: [usual], starred: [usual.id] }
describe('draft safety', () => {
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
    const updated = save(data, p).products[0]
    expect(updated).toEqual({ ...p, priceConfirmedAt: expect.any(String) })
    expect(updated.priceConfirmedAt).not.toEqual(now)
    const labelOnly = { ...usual, name: 'Updated label', protein: 10 }
    expect(save(data, labelOnly).products[0]).toEqual(labelOnly)
    expect(save(data, { ...usual, priceCurrency: 'USD' }).products[0].priceConfirmedAt).not.toEqual(now)
    expect(usual.priceCents).toBe(129)
  })
  it('never dates a missing price', () => {
    expect(save(data, { ...usual, priceCents: 0 }).products[0].priceConfirmedAt).toBeNull()
    expect(save(empty, { ...usual, priceCents: 0 }).products[0].priceConfirmedAt).toBeNull()
  })
  it('stores a new category once, together with its first product', () => {
    const dessert = { ...data.categories[1], id: 21, name: 'Dessert' }
    const saved = save(data, { ...usual, category: 21 }, dessert)
    expect(saved.categories.at(-1)).toEqual(dessert)
    expect(save(saved, { ...usual, category: 21, name: 'Pudding' }, dessert).categories).toHaveLength(
      saved.categories.length,
    )
    expect(save(data, usual, dessert).categories).toBe(data.categories)
  })
  it('stars any number of products and survives a category change', () => {
    const second = { ...b, id: crypto.randomUUID(), category: usual.category }
    const both = star(save(data, second), second.id, true)
    expect(both.starred).toEqual([usual.id, second.id])
    expect(save(both, changeCategory(usual, data.categories[4])).starred).toEqual(both.starred)
    expect(star(both, usual.id, false).starred).toEqual([second.id])
    expect(star(both, usual.id, true)).toBe(both)
    // Another tab may have deleted it first.
    expect(star(both, crypto.randomUUID(), true)).toBe(both)
  })
  it('undoes several deletions at once, in place and with their stars', () => {
    const rows = [b, a, b].map((p) => ({ ...p, id: crypto.randomUUID(), starterId: null, barcode: '' }))
    const full = { ...data, products: [rows[0], usual, rows[1], rows[2]], starred: [usual.id, rows[2].id] }
    const one = remove(full, [usual.id])
    const { data: rest, removed } = remove(one.data, [rows[2].id, 'missing', rows[0].id])
    expect(rest).toMatchObject({ products: [rows[1]], starred: [] })
    expect(removed.map(({ product }) => product)).toEqual([rows[2], rows[0]])
    const undone = restore(rest, [...one.removed, ...removed])
    expect(undone.products).toEqual(full.products)
    expect(new Set(undone.starred)).toEqual(new Set(full.starred))
    expect(restore(full, one.removed)).toEqual(full)
    expect(remove(full, ['missing'])).toEqual({ data: full, removed: [] })
    expect(remove(full, ['missing']).data).toBe(full)
  })
  it('returns the rest of a deleted product to a newer label that has replaced it', () => {
    const own = { category: 1, notes: 'Top shelf', diaas: 120, url: 'https://shop.example/skyr' }
    const deleted = { ...usual, ...own, brand: 'Own brand', origins: { diaas: 'Edited' } }
    const { removed } = remove({ ...data, products: [deleted] }, [usual.id])
    // The same barcode, from a link or another scan.
    const newer = { ...usual, id: crypto.randomUUID(), starterId: null, brand: '', protein: 11, origins: {} }
    const price = { priceCents: 99, priceConfirmedAt: '2026-05-01T10:00:00.000Z' }
    const other = { ...b, id: crypto.randomUUID() }
    const undo = (back: Product, starred: string[] = []) =>
      restore({ ...data, products: [back, other], starred }, removed)
    const whole = { ...newer, ...own, brand: 'Own brand', origins: { diaas: 'Edited' } }
    expect(undo({ ...newer, ...price })).toEqual({
      ...data,
      products: [{ ...whole, ...price }, other],
      starred: [newer.id],
    })
    // A missing price returns with its date. Notes written since then stay.
    expect(undo({ ...newer, priceCents: 0, priceConfirmedAt: null, notes: 'New' }, [newer.id])).toEqual({
      ...data,
      products: [{ ...whole, notes: 'New' }, other],
      starred: [newer.id],
    })
    // The barcode decides before the ID. Otherwise two products would share it, and nothing could be stored.
    const sameId = { ...usual, barcode: '' }
    const both = restore({ ...data, products: [sameId, newer], starred: [] }, removed)
    expect(both.products).toEqual([sameId, whole])
    expect(findReturned(both, deleted)?.id).toBe(newer.id)
    expect(() => validate(both)).not.toThrow()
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

describe('labels in progress', () => {
  const draft = start(usual, usual)
  const { categories } = data

  it('counts a value typed back to the original as no change', () => {
    expect(hasChanges({ ...draft, changed: true })).toBe(false)
    expect(hasChanges({ ...draft, p: { ...usual, origins: { name: 'Edited' } } })).toBe(false)
    expect(hasChanges({ ...draft, p: { ...usual, protein: 11 } })).toBe(true)
    // An unreadable number keeps the old value, but the typed text still needs a decision.
    expect(hasChanges({ ...draft, invalid: ['salt'] })).toBe(true)
    expect(hasChanges(selectCategory(draft, categories[0], true))).toBe(true)
    expect(hasChanges(start(b))).toBe(false)
    expect(hasChanges({ ...start(b), changed: true })).toBe(true)
  })

  it('needs a name, a category, protein and an amount, but never a price', () => {
    const label = (patch: object, rest: object = {}) =>
      complete({ ...draft, p: { ...usual, ...patch }, ...rest }, categories)
    expect(label({ priceCents: 0, kcal: 0, barcode: '' })).toBe(true)
    for (const patch of [
      { name: ' ' },
      { category: -1 },
      { protein: 0 },
      { grams: 0 },
      { servings: 0 },
      { barcode: '012345678906' },
      { url: 'http://example.org' },
    ])
      expect(label(patch), JSON.stringify(patch)).toBe(false)
    expect(label({ grams: 0, servings: 2 })).toBe(true)
    expect(label({}, { invalid: ['salt'] })).toBe(false)
    expect(label({}, { copiedGrams: usual.grams })).toBe(false)
    expect(label({ grams: usual.grams * 2 }, { copiedGrams: usual.grams })).toBe(true)
  })

  it('checks a label against the physical limits of protein', () => {
    // 11 g of protein carry at least 3.8 × 11 = 41.8 kcal.
    expect(lowEnergy({ ...usual, protein: 11, kcal: 41.7 })).toBe(true)
    expect(lowEnergy({ ...usual, protein: 11, kcal: 41.8 })).toBe(false)
    expect(lowEnergy({ ...usual, protein: 11, kcal: 0 })).toBe(false)
    expect(overweight({ ...usual, servings: 3, protein: 20, grams: 59 })).toBe(true)
    expect(overweight({ ...usual, servings: 3, protein: 20, grams: 60 })).toBe(false)
    expect(overweight({ ...usual, servings: 3, protein: 20, grams: 0 })).toBe(false)
  })

  it('fills a draft from a lookup without touching what was typed', () => {
    const typed = start({ ...usual, name: 'Mine', grams: 500, origins: { name: 'Edited', grams: 'Edited' } })
    const next = fill(typed, { name: 'Theirs', grams: 450, protein: 12, category: 4 }, categories)
    expect(next.p).toMatchObject({ name: 'Mine', grams: 500, protein: 12, category: 4 })
    expect(next.p.diaas).toBe(categories.find((c) => c.id === 4)!.diaas)
    const chosen = start({ ...usual, origins: { category: 'Edited' } })
    expect(fill(chosen, { category: 4 }, categories).p).toMatchObject({
      category: usual.category,
      diaas: usual.diaas,
    })
    expect(fill(start({ ...usual, category: -1 }), { protein: 12 }, categories).p.category).toBe(4294967310)
  })

  it('copies a label for another size without its identity, price or weight', () => {
    const copy = copySize(draft)
    expect(copy).toMatchObject({ base: undefined, copiedGrams: usual.grams, changed: true })
    expect(copy.p).toMatchObject({
      name: usual.name,
      protein: usual.protein,
      kcal: usual.kcal,
      grams: 0,
      barcode: '',
      priceCents: 0,
      priceConfirmedAt: null,
      starterId: null,
    })
    expect(copy.p.id).not.toBe(usual.id)
    const counted = { ...usual, grams: 0, servings: 4 }
    expect(copySize(start(counted, counted))).toMatchObject({ copiedGrams: undefined, p: { servings: 4 } })
  })
})
