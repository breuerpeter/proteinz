import { test, expect, type Page } from '@playwright/test'
import { addProduct, expectEmptyFooter, expectSoloFooter, positions, expectSavedTarget } from './navigation'
import { activeRow, setPrice } from './labels'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const manual = (page: Page) => button(page, 'Enter manually').click()

async function pack(page: Page, protein: string, amount?: string) {
  await addProduct(page).click()
  await manual(page)
  await page.getByLabel('Protein (g)', { exact: true }).fill(protein)
  if (amount) await page.getByLabel('Shelf price (EUR)').fill(amount)
  await button(page, 'Use label').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: async () => {
          throw new DOMException('Denied', 'NotAllowedError')
        },
      },
    })
  })
  await page.goto('/')
  await expect(activeRow(page).locator('.name')).toHaveText('Greek yogurt')
})

test('the example is interactive and disappears with the first real label', async ({ page }) => {
  await expectEmptyFooter(page)
  await expect(page.getByText('Example', { exact: true })).toBeVisible()
  const bar = page.locator('.ranked').filter({ hasText: 'Protein bar' })
  const yogurt = page.locator('.ranked').filter({ hasText: 'Greek yogurt' })
  await expect(bar.locator('.pack')).toHaveText('Pay up to €1.20')
  await expect(bar.locator('.delta')).toHaveText('+€0.38')
  await expect(bar.locator('.difference')).toHaveText('+100')
  const before = await positions(page)
  await bar.click()
  await expect(yogurt.locator('.pack')).toHaveText('Pay up to €3.75')
  await expect(yogurt.locator('.difference')).toHaveText('−100')
  expect(await positions(page)).toEqual(before)
  await pack(page, '50', '3')
  await expectSoloFooter(page)
  await expect(page.locator('.ranked')).toHaveCount(1)
  await expect(page.locator('.ranked .name')).toHaveText('Pack 1')
  await expect(page.getByText('Example', { exact: true })).toHaveCount(0)
})

test('camera fallback and the selected pack survive a trip interruption', async ({ page }) => {
  await addProduct(page).click()
  await expect(page.getByText('Camera unavailable')).toBeVisible()
  await manual(page)
  await page.getByLabel('Protein (g)', { exact: true }).fill('50')
  await page.getByLabel('Shelf price (EUR)').fill('3')
  await button(page, 'Use label').click()
  await expectSoloFooter(page)
  await page.reload()
  await addProduct(page).click()
  await expect(button(page, 'Enter manually')).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('Protein (g)', { exact: true }).fill('20')
  await button(page, 'Use label').click()
  await expect(activeRow(page).locator('.name')).toHaveText('Pack 2')
  await page.locator('.ranked').filter({ hasText: 'Pack 1' }).click()
  await page.reload()
  await expect(activeRow(page).locator('.name')).toHaveText('Pack 1')
  await expect(page.locator('.pack').filter({ hasText: 'Pay up to' })).toHaveText('Pay up to €1.20')
})

test('two blanks can be priced in either order without inventing costs or ranks', async ({ page }) => {
  await pack(page, '50')
  await pack(page, '20')
  const rows = page.locator('.ranked')
  await expect(rows.locator('.rank-number')).toHaveText(['', ''])
  await expect(rows.locator('.delta')).toHaveText(['', ''])
  await expect(rows.locator('.pack')).toHaveText(['', ''])
  await setPrice(page, '1.20')
  await expect(rows.locator('.rank-number')).toHaveText(['', ''])
  const empty = rows.filter({ hasText: 'Pack 1' })
  await expect(empty.locator('.pack')).toHaveText('Pay up to €3.00')
  const before = await positions(page)
  await empty.click()
  await expect(rows.locator('.pack')).toHaveText(['', ''])
  expect(await positions(page)).toEqual(before)
  await setPrice(page, '3.00')
  await expect(rows.locator('.rank-number')).toHaveText(['1', '1'])
  await expect(rows.filter({ hasText: 'Pack 2' }).locator('.delta')).toHaveText('Same')
})
test.describe('Search fallback', () => {
  // In WebKit a controlling service worker can bypass Playwright's provider routes.
  test.use({ serviceWorkers: 'block' })

  test('a failed camera remembers a successful search and permits a deliberate scan retry', async ({
    page,
  }) => {
    await page.route('**/api/off/search', (r) =>
      r.fulfill({
        json: { products: [{ code: '012345678905', product_name: 'Example yogurt', quantity: '500 g' }] },
      }),
    )
    await page.route('**/api/off/product', (r) =>
      r.fulfill({
        json: {
          product: {
            code: '012345678905',
            product_name: 'Example yogurt',
            quantity: '500 g',
            nutriments: { proteins_100g: 10 },
          },
        },
      }),
    )
    await addProduct(page).click()
    await expect(page.getByText('Camera unavailable')).toBeVisible()
    await button(page, 'Search products').click()
    await page.getByRole('searchbox').fill('yogurt')
    await page.getByRole('searchbox').press('Enter')
    await page.getByRole('button', { name: /Example yogurt/ }).click()
    await expect(activeRow(page).locator('.name')).toHaveText('Example yogurt')
    await addProduct(page).click()
    await expect(button(page, 'Search products')).toHaveAttribute('aria-pressed', 'true')
    await button(page, 'Scan barcode').click()
    await expect(page.getByText('Camera unavailable')).toBeVisible()
    await button(page, 'Close').click()
    await addProduct(page).click()
    await expect(button(page, 'Search products')).toHaveAttribute('aria-pressed', 'true')
  })
})

test('rapid target changes retain only the last choice and preserve pack guidance', async ({ page }) => {
  const ruler = page.getByRole('slider')
  await ruler.evaluate((el) => {
    for (const key of ['Home', 'End', 'PageDown', 'ArrowLeft']) {
      el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    }
  })
  await expect(ruler).toHaveAttribute('aria-valuenow', '89')
  await expect(activeRow(page).locator('.portion')).toContainText('890 g')
  await expect(page.locator('.pack').filter({ hasText: 'Pay up' })).toHaveText('Pay up to €1.20')
  await expectSavedTarget(page, 89)
  await page.reload()
  await expect(ruler).toHaveAttribute('aria-valuenow', '89')
})
test('a failed target change keeps the committed portion and allows retry', async ({ page }) => {
  const target = page.getByRole('slider')
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function () {
      IDBObjectStore.prototype.put = put
      throw new DOMException('Storage full', 'QuotaExceededError')
    }
  })
  await target.press('Home')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(target).toHaveAttribute('aria-valuenow', '25')
  await expect(page.locator('.pack').filter({ hasText: 'Pay up' })).toHaveText('Pay up to €1.20')
  await target.press('Home')
  await expect(target).toHaveAttribute('aria-valuenow', '1')
  await expect(page.getByRole('alert')).toHaveCount(0)
})
