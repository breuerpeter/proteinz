import { activeRow, comparison, enterPack, starSelected } from './labels'
import { expectSoloFooter, openSearch, positions } from './navigation'
import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

const row = (page: Page, name: string) => page.locator('.ranked').filter({ hasText: name })
const save = (page: Page, name: string, price: string) => enterPack(page, name, price, 'Save product')

test('the keyboard reaches every product, one inline edit and the star in details', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await page.goto('/')
  await save(page, 'Arla Skyr Natur', '1.10')
  await save(page, 'ja! Skyr Natur', '1.29')
  const rows = page.locator('.rank-list')
  await expect(rows.getByRole('button')).toHaveCount(3)
  await expect(rows.getByRole('button', { name: 'Edit label' })).toHaveText('Edit')
  await expect(page.getByRole('navigation').getByRole('button')).toHaveText(['Add'])
  await expect(rows).toHaveAccessibleName('Compared with ja! Skyr Natur per 25 g protein')
  await expect(page.getByRole('button', { name: /^(Manage |Delete|Checked today|My Products)/ })).toHaveCount(
    0,
  )
  expect(await rows.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(320)
  await activeRow(page).press('Enter')
  await button(page, 'Star').press('Space')
  await expect(button(page, 'Unstar')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(activeRow(page).locator('.star')).toBeVisible()
  await row(page, 'Arla Skyr Natur').press('Enter')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.10')
  await activeRow(page).press('Enter')
  await expect(button(page, 'Star')).toBeVisible()
  await page.keyboard.press('Escape')
  await button(page, 'Edit label').press('Enter')
  await expect(button(page, 'Delete product')).toBeVisible()
})

test('the active product stays distinct from a favorite after switching rows or changing sort', async ({
  page,
}) => {
  await page.goto('/')
  await save(page, 'ja! Skyr Natur', '1.29')
  await enterPack(page, 'Arla Skyr Natur')
  const arla = row(page, 'Arla Skyr Natur')
  const ja = row(page, 'ja! Skyr Natur')
  await expect(activeRow(page)).toContainText('Arla Skyr Natur')
  await expect(button(page, 'Edit label')).toHaveText('Enter price')
  await arla.click()
  await expect(page.getByRole('dialog', { name: 'Nutrition & sources' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^(Star|Save & star|Unstar)$/ })).toHaveCount(0)
  await button(page, 'Close').click()
  await ja.click()
  await starSelected(page)
  await expect(ja).toHaveAccessibleDescription(/Favorite/)
  await arla.click()
  await expect(activeRow(page)).toContainText('Arla Skyr Natur')
  await expect(ja).toHaveAccessibleDescription(/Favorite/)
  await expect(page.locator('.ranked .name')).toHaveText(['ja! Skyr Natur', 'Arla Skyr Natur'])
  await page.getByLabel('Rank by').selectOption('calories')
  await expect(page.locator('.ranked .name')).toHaveText(['Arla Skyr Natur', 'ja! Skyr Natur'])
  await expect(arla).toHaveAttribute('aria-current', 'true')
  await expect(ja).toHaveAccessibleDescription(/Favorite/)
  await ja.click()
  await expect(activeRow(page).locator('.star')).toBeVisible()
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.29')
})

test('one category keeps local search and sorting without a filter', async ({ page }) => {
  await page.goto('/')
  await save(page, 'ja! Skyr Natur', '1.29')
  await enterPack(page, 'Arla Skyr Natur')
  await expect(page.locator('.rank-head .segments')).toHaveCount(0)
  await button(page, 'Search products').click()
  await page.getByRole('searchbox').fill('ja!')
  const before = await positions(page)
  await row(page, 'ja! Skyr Natur').click()
  await expect(activeRow(page)).toContainText('ja! Skyr Natur')
  await expect(page.locator('.ranked')).toHaveCount(2)
  expect(await positions(page)).toEqual(before)
  await page.getByRole('searchbox').press('Escape')
  await expect(page.getByLabel('Rank by')).toBeVisible()
  await expect(button(page, 'Search products')).toBeFocused()
})

test('trip and saved groups separate their headings and align prices in Add search', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/')
  await save(page, 'ja! Skyr Natur', '1.29')
  await enterPack(page, 'Arla Skyr Natur', '1.10')
  await page.evaluate(() => document.fonts.ready)
  await openSearch(page)
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByText('Pack prices', { exact: true })).toBeVisible()
  await expect(sheet.getByRole('heading', { level: 3 })).toHaveText(['This trip', 'Saved'])
  const { gaps, prices } = await sheet.locator('.product-picker').evaluate((picker) => ({
    gaps: Array.from(
      picker.querySelectorAll('h3'),
      (heading) =>
        heading.getBoundingClientRect().top - heading.previousElementSibling!.getBoundingClientRect().bottom,
    ),
    prices: Array.from(picker.querySelectorAll('.amount'), (price) => price.getBoundingClientRect().right),
  }))
  for (const gap of gaps) expect.soft(gap).toBeGreaterThanOrEqual(12)
  expect.soft(prices[0]).toBeCloseTo(prices[1], 0)
})

test('local search stays in the active category and leaves rank and controls in place', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await comparison(page)
  const controls = page.locator('.rank-head')
  const initial = await controls.boundingBox()
  await expect(page.locator('.ranked')).toHaveCount(4)
  await button(page, 'Skyr').click()
  await expect(page.locator('.ranked')).toHaveCount(3)
  await expect(activeRow(page).locator('.rank-number')).toHaveText('1')
  await button(page, 'Search products').click()
  const search = page.getByRole('searchbox')
  const searchBox = await search.boundingBox()
  await search.fill('quark')
  await expect(page.getByText('No matches', { exact: true })).toBeVisible()
  await expect(page.locator('.ranked')).toHaveCount(1)
  await expect(activeRow(page).locator('.name')).toHaveText('Arla Skyr Natur')
  await search.fill('cremige')
  await expect(page.locator('.ranked')).toHaveCount(2)
  await expect(row(page, 'Arla Der Cremige').locator('.rank-number')).toHaveText('3')
  expect(await search.boundingBox()).toEqual(searchBox)
  await button(page, 'Close search').click()
  await expect(page.locator('.ranked')).toHaveCount(3)
  expect(await controls.boundingBox()).toEqual(initial)
  await button(page, 'All products').click()
  await expect(page.locator('.ranked')).toHaveCount(4)
  await expect(activeRow(page).locator('.rank-number')).toHaveText('2')
  expect(await controls.boundingBox()).toEqual(initial)
})

test('tapping a partially visible row keeps both the scroll offset and row order', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 })
  await comparison(page)
  const list = page.locator('.rank-list')
  const rows = page.locator('.ranked')
  await expect(rows).toHaveCount(4)
  const scroll = () => list.evaluate((el) => el.scrollTop)
  await list.evaluate((el) => {
    el.scrollTop = 39
  })
  const offset = await scroll()
  expect(offset).toBe(39)
  const first = rows.first()
  const point = await first.boundingBox()
  const before = await positions(page)
  // Playwright's locator.click() can scroll a partial target into view before dispatching.
  await page.mouse.click(point!.x + 30, point!.y + point!.height - 19)
  await expect(first).toHaveAttribute('aria-current', 'true')
  expect(await scroll()).toBe(offset)
  expect(await positions(page)).toEqual(before)
  await page.getByRole('slider', { name: 'Grams of protein' }).press('End')
  expect(await scroll()).toBe(offset)
  expect(await positions(page)).toEqual(before)
})

test.describe('Currency conversion', () => {
  // In WebKit a controlling service worker can bypass Playwright's provider routes.
  test.use({ serviceWorkers: 'block' })

  test('converted amounts keep the original price and saved date in details', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 680 })
    await page.route('https://api.frankfurter.dev/**', (route) =>
      route.fulfill({ json: [{ base: 'EUR', quote: 'USD', rate: 1.25, date: '2025-03-10' }] }),
    )
    await page.clock.setFixedTime(new Date('2025-03-10T12:00:00Z'))
    await page.goto('/')
    await save(page, 'ja! Skyr Natur', '1.29')
    await enterPack(page)
    await button(page, 'Settings').click()
    await page.getByRole('combobox', { name: 'Currency' }).selectOption('USD')
    await button(page, 'Close').click()
    await page.clock.setFixedTime(new Date('2025-04-04T12:00:00Z'))
    const saved = row(page, 'ja! Skyr Natur')
    await expect(saved.locator('.shelf')).toHaveText('$1.61')
    await expect(saved).not.toContainText('€1.29')
    await saved.click()
    await activeRow(page).click()
    const sheet = page.getByRole('dialog', { name: 'Nutrition & sources' })
    await expect(sheet).toContainText('$1.61 (€1.29)')
    await expect(sheet).toContainText('10 Mar 2025')
    expect(await sheet.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(320)
  })
})

test('deleting a filtered pack returns to the lone product without a library or favorite button', async ({
  page,
}) => {
  await page.goto('/')
  await save(page, 'Arla Skyr Natur', '1.10')
  await save(page, 'ja! Speisequark Magerstufe', '1.19')
  const rows = page.locator('.ranked')
  const remaining = rows.filter({ hasText: 'Speisequark' })
  // 500 g × 11.8% yields 59 g of protein. €1.19 × 25 / 59 rounds to €0.50.
  await expect(remaining.locator('.cost')).toHaveText('€0.50')
  await page.getByLabel('Rank by').selectOption('calories')
  await expect(remaining.locator('.kcal')).toHaveText('144 kcal')
  await button(page, 'Search products').click()
  await page.getByRole('searchbox').fill('Arla')
  await row(page, 'Arla Skyr Natur').click()
  await button(page, 'Edit label').click()
  page.once('dialog', (d) => d.accept())
  await button(page, 'Delete product').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expectSoloFooter(page)
  await expect(page.getByRole('searchbox')).toHaveCount(0)
  await expect(activeRow(page).locator('.name')).toHaveText('ja! Speisequark Magerstufe')
  await expect(activeRow(page).locator('.cost')).toHaveText('€0.50')
  await button(page, 'Edit label').click()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('ja! Speisequark Magerstufe')
})
