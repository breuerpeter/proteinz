import { expect, test, type Page } from '@playwright/test'
import {
  activeRow,
  arla,
  collection,
  comparison,
  cremige,
  dock,
  ja,
  limit,
  quark,
  row,
  rows,
  select,
  setPrice,
} from './labels'
import { dialog, field, positions, wheel, settled } from './navigation'

const facts = (page: Page) => page.locator('.dock-facts')

// The table in SPEC.md, section 1. Differences use Arla as the reference.
const oracle = [
  {
    name: quark,
    pack: '€1.19 · 500 g',
    cost: '€0.50',
    gap: '€0.05 less',
    all: '€1.31',
    skyr: '',
    kcal: 144,
    food: 212,
  },
  {
    name: arla,
    pack: '€1.10 · 450 g',
    cost: '€0.56',
    gap: '',
    all: '€0.99',
    skyr: '€1.20',
    kcal: 143,
    food: 227,
  },
  {
    name: ja,
    pack: '€1.29 · 500 g',
    cost: '€0.61',
    gap: '€0.05 more',
    all: '€1.06',
    skyr: '€1.17',
    kcal: 153,
    food: 236,
  },
  {
    name: cremige,
    pack: '€1.99 · 400 g',
    cost: '€1.30',
    gap: '€0.74 more',
    all: '€0.77',
    skyr: '€0.85',
    kcal: 266,
    food: 260,
  },
]

test('rows show one amount and its difference, and the dock shows the rest of the worked example', async ({
  page,
}) => {
  await comparison(page)
  await expect(rows(page).locator('.name')).toHaveText(oracle.map(({ name }) => name))
  for (const { name, pack, cost, gap } of oracle) {
    // Nothing else is on a row, so its whole text is the expectation.
    await expect(row(page, name)).toHaveText(name + pack + cost + gap)
  }
  await expect(row(page, quark)).toHaveAttribute('data-leads')
  await expect(page.locator('[data-leads]')).toHaveCount(1)
  for (const { name, all, kcal, food } of oracle) {
    await select(row(page, name))
    await expect(limit(page)).toHaveText('Best value up to ' + all)
    await expect(facts(page)).toHaveText(`${kcal} kcal · ${food} g to eat`)
    await expect(activeRow(page).locator('.gap')).toBeEmpty()
  }
  await row(page, ja).click()
  await field(page, 'Category').selectOption({ label: 'Skyr' })
  await expect(rows(page)).toHaveCount(3)
  for (const { name, skyr } of oracle.slice(1)) {
    await select(row(page, name))
    await expect(limit(page)).toHaveText('Best value up to ' + skyr)
  }
  await expect(dialog(page)).toHaveCount(0)
})

test('Leanest ranks and compares calories, and moves the cost to the dock', async ({ page }) => {
  await comparison(page)
  await field(page, 'Rank by').selectOption('calories')
  await expect(page.locator('.rank-by')).toContainText('Leanest')
  for (const [i, text] of [
    arla + '€1.10 · 450 g143 kcal',
    quark + '€1.19 · 500 g144 kcal<1 kcal more',
    ja + '€1.29 · 500 g153 kcal10 kcal more',
    cremige + '€1.99 · 400 g266 kcal122 kcal more',
  ].entries())
    await expect(rows(page).nth(i)).toHaveText(text)
  await expect(facts(page)).toHaveText('€0.56 · 227 g to eat')
  await expect(activeRow(page)).toHaveAttribute('data-leads')
  await page.reload()
  await expect(field(page, 'Rank by')).toHaveValue('calories')
})

test('Best balance orders by the weighted score and still shows the cost', async ({ page }) => {
  await comparison(page)
  await field(page, 'Rank by').selectOption('balanced')
  // X^0.4 × Y^0.4 × Q^0.2 gives 15.45, 14.89, 13.98 and 8.29.
  await expect(rows(page).locator('.name')).toHaveText([quark, arla, ja, cremige])
  await expect(activeRow(page).locator('.amount')).toHaveText('€0.56')
  await setPrice(page, '99')
  // €0.99 instead of €1.10 raises Arla by (1.10 ÷ 0.99)^0.4 to 15.54.
  await expect(rows(page).locator('.name')).toHaveText([arla, quark, ja, cremige])
})

test('one cent decides ties and leaders, and never the limit or the order', async ({ page }) => {
  await comparison(page)
  await field(page, 'Category').selectOption({ label: 'Skyr' })
  const [mine, other] = [row(page, arla), row(page, ja)]
  for (const [digits, gap, leaders] of [
    ['118', '€0.01 less', 1],
    ['119', 'same', 2],
    ['122', 'same', 2],
    ['123', '€0.01 more', 1],
    ['119', 'same', 2],
  ] as const) {
    await select(mine)
    await setPrice(page, digits)
    await expect(limit(page)).toHaveText('Best value up to €1.20')
    await select(other)
    await expect(mine.locator('.gap')).toHaveText(gap)
    await expect(page.locator('[data-leads]')).toHaveCount(leaders)
    await expect(page.locator('[data-tall]')).toHaveCount(1)
  }
  await settled(page)
  const before = await positions(page)
  for (let i = 0; i < 3; i++) await wheel(page).press('PageUp')
  await expect(mine.locator('.gap')).toHaveText('€0.02 less')
  await expect(page.locator('[data-leads]')).toHaveCount(1)
  await settled(page)
  expect(await positions(page)).toEqual(before)
  await mine.click()
  await expect(limit(page)).toHaveText('Best value up to €1.20')
})

test('a category that excludes the selected product selects its own leader', async ({ page }) => {
  await comparison(page)
  await row(page, quark).click()
  await field(page, 'Category').selectOption({ label: 'Skyr' })
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect(activeRow(page)).toHaveAttribute('data-leads')
  await field(page, 'Category').selectOption({ label: 'All products' })
  await expect(rows(page)).toHaveCount(4)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
})

test('missing prices and energy stay after the ranked packs and never become zero', async ({ page }) => {
  await collection(page, ['p06', 'p01', 'p02'], { prices: { p02: 110, p06: 0 }, patch: { p01: { kcal: 0 } } })
  const unpriced = rows(page).last()
  await expect(unpriced.locator('.shelf')).toHaveText('No price · 250 g')
  await expect(unpriced.locator('.amount')).toHaveText('–')
  await expect(unpriced.locator('.gap')).toBeEmpty()
  await settled(page)
  const before = await positions(page)
  await unpriced.click()
  // 110 × 30 ÷ 49.5 = 66.67 cents
  await expect(limit(page)).toHaveText('Best value up to €0.66')
  await expect(page.locator('.gap')).toHaveText(['', '', ''])
  await settled(page)
  expect(await positions(page)).toEqual(before)
  await row(page, ja).click()
  await expect(facts(page)).toHaveText('236 g to eat')
  await field(page, 'Rank by').selectOption('calories')
  await expect(rows(page).last().locator('.name')).toHaveText(ja)
  await expect(activeRow(page).locator('.amount')).toHaveText('–')
  await expect(page.locator('.gap')).toHaveText(['', '', ''])
})

test('one product shows no ranking, difference or limit', async ({ page }) => {
  await collection(page, ['p02'])
  await expect(page.locator('.rank-head, [data-leads], [data-tall]')).toHaveCount(0)
  await expect(activeRow(page).locator('.gap')).toBeEmpty()
  await expect(limit(page)).toBeEmpty()
  await expect(dock(page)).toContainText('227 g to eat')
})

test('products of one category need no category picker', async ({ page }) => {
  await collection(page, ['p01', 'p02'])
  await expect(field(page, 'Rank by')).toBeVisible()
  await expect(field(page, 'Category')).toHaveCount(0)
})
