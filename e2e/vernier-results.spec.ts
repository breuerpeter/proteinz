import { activeRow, setPrice, comparison, enterPack } from './labels'
import { positions } from './navigation'
import { expect, test, type Page } from '@playwright/test'
test('nutrition groups label values under a single unit heading', async ({ page }) => {
  await comparison(page)
  await page.getByRole('button', { name: 'Nutrition & sources' }).click()
  const facts = page.getByRole('dialog')
  await expect(facts.getByRole('heading', { name: /per 100 g/i })).toHaveCount(1)
  await expect(facts.getByText('Salt', { exact: true })).toBeVisible()
  await expect(facts.getByText(/Not listed/i)).toContainText(
    /Fiber, Fat, Saturated fat, Carbohydrate, Sugars/i,
  )
  await expect(facts.getByText('Product details')).toHaveCount(0)
  const source = facts.getByRole('link', { name: /Product source/ })
  await expect(source).toBeVisible()
  expect(await source.evaluate((link) => (link as HTMLElement).offsetHeight)).toBeGreaterThanOrEqual(44)
})

const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
test('nutrition retains zero, upper bounds and entered product details', async ({ page }) => {
  await page.goto('/')
  await enterPack(page, 'Arla Skyr Natur', '1.10', 'Save product')
  await click(page, 'Edit label')
  await page.getByLabel('Salt (g)', { exact: true }).fill('<0.01')
  await page.getByLabel('Fiber (g)', { exact: true }).fill('0')
  await page.getByLabel('Notes', { exact: true }).fill('Sold chilled')
  await click(page, 'Save changes')
  await activeRow(page).click()
  const facts = page.getByRole('dialog')
  await expect(facts.locator('dl > div').filter({ hasText: 'Salt' })).toContainText('<0.01 g')
  await expect(facts.locator('dl > div').filter({ hasText: 'Fiber' })).toContainText('0 g')
  await expect(facts.getByText('Sold chilled')).toBeVisible()
  await expect(facts.getByText('Barcode', { exact: true })).toHaveCount(0)
  await expect(facts.getByText('Retailer', { exact: true })).toHaveCount(0)
})

test('all packs compare against one selected row, by signed cost and calories independently', async ({
  page,
}) => {
  await comparison(page)
  const rows = page.locator('.ranked')
  await expect(rows.locator('.name')).toHaveText([
    'ja! Speisequark Magerstufe',
    'Arla Skyr Natur',
    'ja! Skyr Natur',
    'Arla Der Cremige Natur',
  ])
  const quark = rows.first()
  await expect(quark.locator('.pack-facts')).toContainText('€1.19 / 500 g pack')
  await expect(quark.locator('.identity')).not.toContainText('protein')
  await expect(quark.locator('.cost')).toHaveText('€0.50')
  await expect(quark.locator('.delta')).toHaveText('−€0.05')
  await expect(quark.locator('.kcal')).toHaveText('144 kcal')
  await expect(quark.locator('.difference')).toHaveText('+0.9')
  await expect(quark.locator('.portion')).toHaveText('212 g portion')
  await expect(quark.locator('.pack')).toHaveText('Pay up to €1.31')
  await expect(quark.locator('.difference')).toHaveAttribute('data-dir', 'more')
  await expect(quark.locator('.delta')).toHaveAttribute('data-dir', 'less')
  const color = (e: Element) => getComputedStyle(e).color
  expect(await quark.locator('.delta').evaluate(color)).not.toEqual(
    await quark.locator('.difference').evaluate(color),
  )
  await rows.nth(2).press('Enter')
  await expect(rows.nth(2)).toBeFocused()
  await expect(activeRow(page)).toHaveAttribute('aria-label', /ja! Skyr Natur/)
  await expect(rows.nth(1).locator('.difference')).toHaveText('−10')
  expect(await rows.nth(1).locator('.difference').evaluate(color)).toEqual(
    await quark.locator('.delta').evaluate(color),
  )
  await expect(rows.nth(1).locator('.pack')).toHaveText('Pay up to €1.20')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await activeRow(page).press('Enter')
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Nutrition & sources')
  await expect(page.getByRole('row')).toHaveCount(4)
})

test('the one-cent boundary affects portion gaps and rank but never changes the pack limit', async ({
  page,
}) => {
  await comparison(page)
  const arla = page.locator('.ranked').filter({ hasText: 'Arla Skyr Natur' })
  const ja = page.locator('.ranked').filter({ hasText: 'ja! Skyr Natur' })
  await setPrice(page, '1.19', 'Save changes')
  await ja.click()
  await expect(arla.locator('.delta')).toHaveText('Same')
  await expect(arla.locator('.rank-number')).toHaveText('2')
  await expect(ja.locator('.rank-number')).toHaveText('2')
  const before = await positions(page)
  const ruler = page.getByRole('slider')
  await ruler.press('PageUp')
  await ruler.press('PageUp')
  await ruler.press('PageUp')
  await expect(arla.locator('.delta')).toHaveText('−€0.02')
  await expect(ja.locator('.rank-number')).toHaveText('3')
  await expect(arla.locator('.pack')).toHaveText('Pay up to €1.20')
  expect(await positions(page)).toEqual(before)
})

test('the category filter scopes the same list and sorting updates ranks with no extra controls', async ({
  page,
}) => {
  await comparison(page)
  const rows = page.locator('.ranked')
  await click(page, 'Skyr')
  await expect(rows).toHaveCount(3)
  await expect(activeRow(page).locator('.rank-number')).toHaveText('1')
  const row = rows.filter({ hasText: 'ja! Skyr Natur' })
  await row.click()
  const rank = page.getByLabel('Rank by')
  for (const option of ['calories', 'balanced', 'cost']) {
    await rank.selectOption(option)
    await expect(rank).toHaveValue(option)
    await expect(activeRow(page)).toContainText('ja! Skyr Natur')
    await expect(rows).toHaveCount(3)
    await expect(page.locator('.slab,.result-unit,.answer,.rank-pair')).toHaveCount(0)
  }
  await click(page, 'All products')
  await expect(rows).toHaveCount(4)
})

test('an unknown price leave room for the rest of the comparison', async ({ page }) => {
  await comparison(page)
  await enterPack(page, 'Miil Magerquark')
  await expect(activeRow(page).locator('.cost')).toHaveText('—')
  await expect(activeRow(page).locator('.shelf')).toHaveText('No price')
  const before = await positions(page)
  await page.locator('.ranked').filter({ hasText: 'Arla Skyr Natur' }).click()
  const missing = page.locator('.ranked').filter({ hasText: 'Miil' })
  await expect(missing.locator('.pack')).toHaveText('Pay up to €0.66')
  await expect(missing.locator('.delta')).toHaveText('')
  await expect(missing.locator('.difference')).toHaveText('−6')
  expect(await positions(page)).toEqual(before)
})
