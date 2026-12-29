import { describe, expect, it } from 'vitest'
import { starters } from './test-products'
import { type Product } from './model'
import { euros, money } from './money'
import { delta, limit, listing, metrics, rank, threshold } from './math'

const weights = { price: 40, calories: 40, quality: 20 }
const euro = (n: number) => money(n, 'EUR')
const [usual, arla, creamy, quark] = starters
const saved = [usual, creamy, quark]
const offer = (priceCents: number) => ({ ...arla, priceCents })
const calculate = (p: Product, target = 25) => metrics(p, target, weights)
const index = (p: Product, reference: Product) => (100 * calculate(p).utility) / calculate(reference).utility

it('rounds half cents for display', () => {
  expect(euro(1.005)).toBe('€1.01')
  expect(euro(1.00499)).toBe('€1.00')
})

it('measures the signed change in cost for equal protein before rounding or ranking', () => {
  // €1.10 for 49.5 g protein versus €1.29 for 53 g.
  const gap = (p: Product, reference: Product) => delta(p, reference, 25).cost
  expect(gap(offer(110), usual)).toBeCloseTo(27.5 / 49.5 - 32.25 / 53, 12)
  expect(gap(offer(118), usual)).toBeLessThan(0)
  expect(gap(offer(120), usual)).toBe(0)
  expect(gap(offer(121), usual)).toBe(0)
  expect(gap(offer(123), usual)).toBeGreaterThan(0)
  expect(gap(usual, usual)).toBe(0)
  expect(gap(offer(110), quark)).toBeGreaterThan(0)
  expect(gap(offer(0), usual)).toBeNaN()
  expect(gap(offer(110), { ...usual, priceCurrency: 'USD' })).toBeNaN()
})

describe('opening collection, unmodified starter data', () => {
  it.each([
    [199, '€1.01', 2, 3, '84.1'],
    [110, '€0.56', 1, 2, '106.6'],
    [99, '€0.50', 1, 1, '111.2'],
  ] as const)('checks a %i-cent Arla offer', (price, cost, category, overall, score) => {
    const candidate = offer(price)
    const m = calculate(candidate)
    expect(euro(m.cost)).toBe(cost)
    expect(Math.round(m.calories)).toBe(143)
    expect(Math.round(m.foodGrams)).toBe(227)
    expect(index(candidate, usual).toFixed(1)).toBe(score)
    const scopes = [saved.filter((p) => p.category === candidate.category), saved]
    for (const [i, peers] of scopes.entries()) {
      for (const sort of ['cost', 'calories'] as const) {
        const rows = rank(peers, candidate, sort, weights)
        expect(rows).toHaveLength(i + 3)
        expect(rows.find((row) => row.product.id === candidate.id)?.rank).toBe(
          sort === 'calories' ? 1 : [category, overall][i],
        )
      }
    }
    // At 49.5 g per pack, compare with 53 g for €1.29, 38.4 g for €1.99 and 59 g for €1.19.
    expect(saved.map((p) => threshold(candidate, p).max)).toEqual([120, 256, 99])
  })

  it('computes differences before rounding', () => {
    const d = delta(offer(110), usual, 25)
    expect(d.cost).toBeCloseTo((1.1 * 25) / 49.5 - (1.29 * 25) / 53, 12)
    expect(d.calories).toBeCloseTo(25 * (63 / 11 - 65 / 10.6), 12)
    expect(d.foodGrams).toBeCloseTo(2500 / 11 - 2500 / 10.6, 12)
    expect(euro(calculate(quark).cost)).toBe('€0.50')
    const tiny = delta(offer(99), quark, 25).cost
    expect(tiny).toBe(0)
    expect(rank(saved, offer(99), 'cost', weights).map((r) => r.rank)).toEqual([1, 1, 3, 4])
  })

  it('retains the old price when replacing a saved entry in the ranking', () => {
    const sale = { ...usual, priceCents: 99 }
    const rows = rank(saved, sale, 'cost', weights)
    expect(rows).toHaveLength(3)
    expect(rows[0]).toEqual({ product: sale, rank: 1 })
    expect(usual.priceCents).toBe(129)
    expect(delta(sale, usual, 25).cost).toBeCloseTo((-0.3 * 25) / 53)
    expect(threshold(sale, usual)).toMatchObject({ match: 129, max: 129, reduction: 0 })
  })

  it('checks a different category with no saved category peer', () => {
    const refs = [usual, quark, starters[17]]
    const whey = { ...starters[10], grams: 1000, protein: 80, kcal: 372 }
    for (const [priceCents, cost, position] of [
      [2500, '€0.78', 3],
      [1875, '€0.59', 2],
      [1500, '€0.47', 1],
    ] as const) {
      const item = { ...whey, priceCents }
      expect(euro(calculate(item).cost)).toBe(cost)
      const rows = rank(refs, item, 'cost', weights)
      expect(rows).toHaveLength(4)
      expect(rows.find((row) => row.product.id === item.id)?.rank).toBe(position)
      expect(refs.map((p) => threshold(item, p).max)).toEqual([1947, 1613, 3936])
    }
  })
})

describe('normalization and balanced ranking', () => {
  it('scales only target metrics when the amount of protein doubles', () => {
    const p = offer(110)
    const small = calculate(p)
    const large = calculate(p, 50)
    expect(small.packProtein).toBe(49.5)
    expect(calculate(usual).packProtein).toBe(53)
    expect(calculate(starters[23]).packProtein).toBe(39)
    expect(small.x).toBeCloseTo(45)
    expect(small.y).toBeCloseTo(1100 / 63)
    for (const key of ['cost', 'calories', 'foodGrams'] as const) {
      expect(large[key]).toBeCloseTo(2 * small[key], 12)
    }
    for (const key of ['packProtein', 'x', 'y', 'q', 'utility'] as const) {
      expect(large[key]).toBe(small[key])
    }
  })

  it('uses the geometric mean, normalizes weights and rejects invalid weights', () => {
    const item = {
      ...usual,
      grams: 100,
      protein: 10,
      priceCents: 250,
      kcal: 125,
      diaas: 144,
      diaasConfidence: 50,
    }
    const expected = 4 ** 0.4 * 8 ** 0.4 * 1.2 ** 0.2
    expect(calculate(item).utility).toBeCloseTo(expected, 12)
    expect(metrics(item, 25, { price: 2, calories: 2, quality: 1 }).utility).toBeCloseTo(expected, 12)
    expect(metrics(item, 25, { price: 100, calories: 0, quality: 0 }).utility).toBe(4)
    for (const w of [
      { price: 0, calories: 0, quality: 0 },
      { ...weights, quality: -1 },
      { ...weights, calories: Infinity },
      { ...weights, price: 101 },
    ]) {
      expect(metrics(item, 25, w).utility).toBeNaN()
      expect(rank(saved, item, 'balanced', w)).toEqual([])
    }
  })

  it.each([
    [144, 50, 120],
    [64, 50, 80],
    [64, 0, 100],
    [144, 100, 144],
    [null, 100, 100],
    [64, null, 100],
  ] as const)('adjusts DIAAS %s at confidence %s', (diaas, diaasConfidence, expected) => {
    expect(100 * calculate({ ...usual, diaas, diaasConfidence }).q).toBeCloseTo(expected, 12)
  })

  it('uses the entire collection for utility order and ignores secondary nutrients', () => {
    const p = offer(110)
    const ids = (item: Product) => rank(saved, item, 'balanced', weights).map((r) => r.product.id)
    expect(ids(p)).toEqual([quark.id, p.id, usual.id, creamy.id])
    expect(ids({ ...p, leucineMgPerG: 1000, salt: 3, fiber: 20 })).toEqual(ids(p))
  })

  it('computes only metrics with all required inputs', () => {
    const blank = offer(0)
    const m = calculate(blank)
    expect(m.cost).toBeNaN()
    expect(m.x).toBeNaN()
    expect(m.utility).toBeNaN()
    expect(m.calories).toBeCloseTo((63 * 25) / 11)
    expect(m.foodGrams).toBeCloseTo(2500 / 11)
    expect(rank(saved, blank, 'calories', weights)).toHaveLength(4)
    expect(rank(saved, blank, 'cost', weights)).toHaveLength(3)
    expect(metrics(blank, 25, { price: 0, calories: 1, quality: 0 }).utility).toBe(m.y)
    expect(threshold(blank, usual)).toMatchObject({ max: 120, match: null, reduction: NaN })
    expect(delta(blank, usual, 25).cost).toBeNaN()
    expect(delta(blank, usual, 25).calories).toBeCloseTo(25 * (63 / 11 - 65 / 10.6), 12)
    for (const kcal of [0, -1, 1001, NaN, Infinity]) {
      expect(calculate({ ...arla, kcal }).calories).toBeNaN()
      expect(calculate({ ...arla, kcal }).cost).toBeCloseTo((1.99 * 25) / 49.5)
      expect(delta({ ...offer(110), kcal }, usual, 25)).toMatchObject({
        cost: delta(offer(110), usual, 25).cost,
        calories: NaN,
      })
    }
    for (const protein of [0, -1, 101, NaN, Infinity]) {
      const invalid = { ...arla, protein }
      expect(calculate(invalid).cost).toBeNaN()
      expect(calculate(invalid).calories).toBeNaN()
      expect(threshold(invalid, usual).max).toBeNaN()
    }
    expect(calculate({ ...arla, grams: 0 }).cost).toBeNaN()
    expect(calculate({ ...arla, priceCents: 123.4 }).cost).toBeNaN()
  })
})

describe('parity, exact ties and competition ranking', () => {
  it('rounds break-even down to a payable price and keeps portion differences independent', () => {
    // Exact parity is 129 × 49.5 / 53 = 120.481… cents. At 25 g, €1.20 and €1.21 both tie.
    expect(threshold(offer(120), usual)).toMatchObject({ max: 120, match: null, reduction: 0 })
    expect(threshold(offer(121), usual)).toMatchObject({ max: 120, match: null, reduction: 1 })
    expect(threshold(offer(110), quark).reduction).toBe(11)
    expect(threshold(usual, usual)).toMatchObject({ max: 129, match: 129, reduction: 0 })
    expect(delta(offer(118), usual, 25).cost).toBeLessThanOrEqual(-0.01)
    expect(delta(offer(123), usual, 25).cost).toBeGreaterThanOrEqual(0.01)
    expect(threshold(offer(99), { ...usual, priceCents: 1 })).toMatchObject({
      max: 0,
      match: null,
      reduction: NaN,
    })
  })

  it('matches €1.50 for 20 g at €3.75 for 50 g, even as the one-cent difference changes', () => {
    const bar = { ...usual, grams: 50, protein: 40, priceCents: 150 }
    const tub = { ...arla, grams: 500, protein: 10, priceCents: 374 }
    expect(threshold(tub, bar)).toEqual({ max: 375, match: 375, reduction: 0 })
    expect(delta(tub, bar, 25).cost).toBe(0)
    expect(delta(tub, bar, 50).cost).toBe(-0.01)
    expect(delta({ ...tub, priceCents: 375 }, bar, 50).cost).toBe(0)
    expect(threshold({ ...tub, priceCents: 376 }, bar)).toEqual({ max: 375, match: 375, reduction: 1 })
  })

  it('never claims an exact payable match outside the safe price range', () => {
    const high = { ...usual, priceCents: Number.MAX_SAFE_INTEGER }
    const result = threshold({ ...usual, grams: 1000 }, high)
    expect(result.max).toBeGreaterThan(Number.MAX_SAFE_INTEGER)
    expect(result.match).toBeNull()
    expect(result.reduction).toBeNaN()
  })

  it('ties €1.19–€1.22 at 25 g and recomputes when the portion changes', () => {
    // The reference costs 60.849… cents per 25 g. Arla at €1.19 costs 60.101… cents.
    for (const price of [119, 120, 121, 122]) {
      const item = offer(price)
      expect(delta(item, usual, 25).cost).toBe(0)
      expect(rank([usual], item, 'cost', weights).map((row) => row.rank)).toEqual([1, 1])
    }
    const item = offer(119)
    expect(threshold(item, usual, euros).max).toBe(120)
    // 119 × 50 ÷ 49.5 − 129 × 50 ÷ 53 = −1.496 cents
    expect(delta(item, usual, 50).cost).toBeCloseTo(-0.01496, 5)
    expect(rank([usual], item, 'cost', weights, euros, 50).map((row) => row.rank)).toEqual([1, 2])
  })

  it('counts exact one-cent savings and ranks without chaining small differences', () => {
    const item = (id: string, priceCents: number) => ({ ...usual, id, grams: 1000, protein: 25, priceCents })
    // Ten portions per pack produce exact costs of €0.500, €0.507 and €0.514.
    const first = item('z', 500),
      second = item('b', 507),
      third = item('a', 514)
    expect(rank([third, first, second], null, 'cost', weights)).toEqual([
      { product: first, rank: 1 },
      { product: second, rank: 1 },
      { product: third, rank: 2 },
    ])
    const fullCent = item('d', 510)
    expect(threshold(first, fullCent)).toEqual({ max: 510, match: 510, reduction: 0 })
    expect(delta(fullCent, first, 25).cost).toBe(0.01)
    expect(delta(first, fullCent, 25).cost).toBe(-0.01)
    expect(rank([fullCent, first], null, 'cost', weights).map((row) => row.rank)).toEqual([1, 2])
    expect(index(first, second)).toBeGreaterThan(100)
  })

  it('treats equivalent decimal ratios as exact ties, sorted by ID', () => {
    // Decimal arithmetic gives 4.1 × 30 = 12.3 × 10 and 41 ÷ 4.1 = 123 ÷ 12.3.
    const a = { ...usual, id: 'a', protein: 4.1, grams: 30, kcal: 41 }
    const b = { ...usual, id: 'b', protein: 12.3, grams: 10, kcal: 123 }
    const c = { ...a, id: 'c', priceCents: 130, kcal: 42 }
    expect(threshold(a, b)).toMatchObject({ max: 129, match: 129 })
    expect(delta(a, b, 25)).toMatchObject({ cost: 0, calories: 0 })
    for (const sort of ['cost', 'calories', 'balanced'] as const) {
      const expected = [
        { product: a, rank: 1 },
        { product: b, rank: 1 },
        { product: c, rank: 3 },
      ]
      expect(rank([b, c], a, sort, weights)).toEqual(expected)
      expect(rank([c, a, b], null, sort, weights)).toEqual(expected)
    }
  })

  it('keeps the independent Balanced tolerance for nearly identical products', () => {
    const a = { ...usual, id: 'a', grams: 100 }
    const b = { ...a, id: 'b', grams: 100.00000000001 }
    expect(rank([a, b], null, 'cost', weights).map((r) => r.rank)).toEqual([1, 1])
    expect(rank([a, b], null, 'balanced', weights).map((r) => r.rank)).toEqual([1, 1])
  })
})

describe('cost and calorie differences', () => {
  // At this protein density, one pack supplies exactly the comparison target.
  const ref = { ...usual, grams: 100, protein: 25, kcal: 100, priceCents: 100 }
  it.each([
    [95, 90, -0.05, -10],
    [76, 138, -0.24, 38],
    [117, 63, 0.17, -37],
    [108, 112, 0.08, 12],
    [100, 100, 0, 0],
    [100, 100.999, 0, 0.999],
    [99, 100, -0.01, 0],
    [101, 100.1, 0.01, 0.1],
  ] as const)('compares %i cents at %s kcal', (priceCents, kcal, cost, calories) => {
    const d = delta({ ...ref, priceCents, kcal }, ref, 25)
    expect(d.cost).toBeCloseTo(cost, 12)
    expect(d.calories).toBeCloseTo(calories, 12)
  })

  it('keeps the calorie comparison when prices are effectively tied', () => {
    const item = { ...ref, grams: 101, kcal: 100.9 }
    // 100 ÷ 101 = 0.99 cents less than the reference, just under one cent.
    expect(delta(item, ref, 25).cost).toBe(0)
    expect(delta(item, ref, 25).calories).toBeCloseTo(0.9, 12)
    expect(delta({ ...item, kcal: 98 }, ref, 25).calories).toBeCloseTo(-2, 12)
  })
})

it('suppresses invalid target-based results but retains pack and efficiency metrics', () => {
  for (const target of [0, -25, NaN, Infinity]) {
    const m = calculate(usual, target)
    expect(m.cost).toBeNaN()
    expect(m.calories).toBeNaN()
    expect(m.foodGrams).toBeNaN()
    expect(m.packProtein).toBe(53)
    expect(m.x).toBeCloseTo(53 / 1.29)
    expect(delta(arla, usual, target)).toEqual({ cost: NaN, calories: NaN, foodGrams: NaN })
  }
})

// Limits worked out by hand in SPEC.md: reference price x own protein / reference protein, rounded down.
describe('the most to pay for a pack', () => {
  const [p01, , p03, p04] = starters
  const p02 = { ...starters[1], priceCents: 110 }
  const all = [p01, p02, p03, p04]
  const skyr = [p01, p02, p03]
  it.each([
    ['p04', p04, all, 131],
    ['p02', p02, all, 99],
    ['p01', p01, all, 106],
    ['p03', p03, all, 77],
    ['p02 in Skyr', p02, skyr, 120],
    ['p01 in Skyr', p01, skyr, 117],
    ['p03 in Skyr', p03, skyr, 85],
  ])('%s', (_, product, products, cents) => {
    expect(limit(product, products)).toBe(cents)
    // Its own price never counts, so an unpriced pack gets the same answer.
    expect(limit({ ...product, priceCents: 0 }, products)).toBe(cents)
  })
  it('is absent without another priced pack', () => {
    expect(limit(p01, [p01])).toBeUndefined()
    expect(limit(p01, [p01, { ...p02, priceCents: 0 }])).toBeUndefined()
  })
})

describe('the list order', () => {
  const [p01, , p03, p04] = starters
  const p02 = { ...starters[1], priceCents: 110 }
  const unpriced = { ...p03, id: 'unpriced', priceCents: 0 }
  const order = (rows: ReturnType<typeof listing>) => rows.map(({ product, leads }) => [product.id, leads])

  it('puts the best first and packs without the ranked value last, in the order they were added', () => {
    const packs = [unpriced, p03, p01, { ...unpriced, id: 'later' }, p02, p04]
    expect(order(listing(packs, 'cost'))).toEqual([
      [p04.id, true],
      [p02.id, false],
      [p01.id, false],
      [p03.id, false],
      ['unpriced', false],
      ['later', false],
    ])
    // Calories need no price, so nothing is left for the end.
    expect(listing(packs, 'calories')[0].product).toBe(p02)
    expect(listing([p01, { ...p02, kcal: 0 }], 'calories').at(-1)!.product.id).toBe(p02.id)
  })

  it('marks every tied leader, and nobody when there is nothing to compare', () => {
    // €1.19 for 49.5 g and €1.29 for 53 g differ by 0.7 cents at 25 g and by 1.5 cents at 50 g.
    const tied = { ...p02, priceCents: 119 }
    expect(order(listing([p01, tied], 'cost'))).toEqual([
      [tied.id, true],
      [p01.id, true],
    ])
    expect(order(listing([p01, tied], 'cost', euros, 50))).toEqual([
      [tied.id, true],
      [p01.id, false],
    ])
    expect(order(listing([p01], 'cost'))).toEqual([[p01.id, false]])
    expect(order(listing([p01, unpriced], 'cost'))).toEqual([
      [p01.id, false],
      ['unpriced', false],
    ])
    expect(listing([], 'cost')).toEqual([])
  })
})
