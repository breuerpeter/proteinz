import { test, expect, type Page } from '@playwright/test'
import { addProduct, expectSoloFooter, discard } from './navigation'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
import { activeRow, setPrice, starSelected } from './labels'
async function enter(page: Page, protein: string, amount?: string) {
  await addProduct(page).click()
  await button(page, 'Enter manually').click()
  await page.getByLabel('Protein (g)', { exact: true }).fill(protein)
  if (amount) await page.getByLabel('Shelf price (EUR)').fill(amount)
  await button(page, 'Use label').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(activeRow(page).locator('.name')).toHaveText('Greek yogurt')
  await page.evaluate(() => document.fonts.ready)
})

test('the example has one full-width action until the first usable label, including across discard', async ({
  page,
}) => {
  const first = page.locator('.offer-actions')
  await expect(first.getByRole('button')).toHaveCount(1)
  await expect(page.locator('.rank-head h2')).toHaveText('Example')
  const start = button(page, 'Add first product')
  await expect(start).toHaveText('Add first product')
  expect((await start.boundingBox())!.width).toBeGreaterThan((await first.boundingBox())!.width * 0.85)
  await start.click()
  await button(page, 'Close').click()
  await expect(start).toBeVisible()
  await enter(page, '20')
  await expectSoloFooter(page)
  await expect(page.getByText('Enter a shelf price.', { exact: true })).toBeVisible()
  await expect(button(page, 'Edit label')).toHaveText('Enter price')
  await button(page, 'Edit label').click()
  await expect(page.getByRole('button', { name: /^(Star|Save & star|Unstar)$/ })).toHaveCount(0)
  await button(page, 'Discard offer').click()
  await expect(start).toBeVisible()
  await expect(button(page, 'My Products')).toHaveCount(0)
})

test('a lone favorite stays saved when another item leaves and rejoins the trip', async ({ page }) => {
  await enter(page, '20', '1.50')
  await button(page, 'Edit label').click()
  await button(page, 'Save product').click()
  await expectSoloFooter(page)
  await enter(page, '50')
  const saved = page.locator('.ranked').filter({ hasText: 'Pack 1' })
  await saved.click()
  await starSelected(page)
  await expect(saved.locator('.star')).toBeVisible()
  await page.locator('.ranked').filter({ hasText: 'Pack 2' }).click()
  await discard(page)
  await expectSoloFooter(page)
  await page.reload()
  await expectSoloFooter(page)
  await expect(saved.locator('.star')).toBeVisible()
  await saved.click()
  await expect(page.getByRole('dialog', { name: 'Nutrition & sources' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^(Star|Save & star|Unstar)$/ })).toHaveCount(0)
  await button(page, 'Close').click()
  await enter(page, '30')
  await saved.click()
  await activeRow(page).click()
  await expect(button(page, 'Unstar')).toBeVisible()
})

test('identical bars keep distinct names across save, edits and reopening', async ({ page }) => {
  await enter(page, '20', '1.50')
  await setPrice(page, '1.50', 'Save product')
  await enter(page, '20')
  await expect(activeRow(page).locator('.name')).toHaveText('Pack 2')
  await setPrice(page, '1.29')
  await expect(page.locator('.ranked').filter({ hasText: 'Pack 1' }).locator('.delta')).toHaveText('+€0.26')
  await page.reload()
  await expect(activeRow(page).locator('.name')).toHaveText('Pack 2')
  await enter(page, '20', '1.00')
  await expect(page.locator('.ranked .name')).toHaveText(['Pack 3', 'Pack 2', 'Pack 1'])
  await button(page, 'Edit label').click()
  await page.getByLabel('Name', { exact: true }).fill('Mint bar')
  await button(page, 'Use label').click()
  await page.reload()
  await expect(activeRow(page).locator('.name')).toHaveText('Mint bar')
})

test.describe('Online search', () => {
  // WebKit can route fetches through the service worker before Playwright's mock sees them.
  test.use({ serviceWorkers: 'block' })
  test('an empty profile never reports no local matches while searching online', async ({ page }) => {
    await page.route('**/api/off/search', (route) =>
      route.fulfill({ json: { products: [{ code: '012345678905', product_name: 'Yogurt' }] } }),
    )
    await addProduct(page).click()
    await button(page, 'Search products').click()
    const input = page.getByRole('searchbox')
    await input.fill('Yogurt')
    await expect(page.getByText('No local matches.')).toHaveCount(0)
    await input.press('Enter')
    await expect(page.getByRole('button', { name: /Yogurt/ })).toBeVisible()
    await expect(page.getByText('No local matches.')).toHaveCount(0)
  })
})
