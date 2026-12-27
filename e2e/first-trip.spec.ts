import { expect, test, type Page } from '@playwright/test'
import { activeRow, setPrice, shelfInput } from './labels'
import { addProduct, expectSoloFooter, openSearch } from './navigation'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const row = (page: Page, name: string) => page.locator('.ranked').filter({ hasText: name })
const theBar = '034000470693'
const yogurt = '012345678905'
async function scan(page: Page, code: string) {
  await addProduct(page).click()
  await page.getByLabel('Barcode', { exact: true }).fill(code)
  await button(page, 'Use barcode').click()
  await expect(activeRow(page).locator('.name')).toHaveText(code === yogurt ? 'Plain yogurt' : 'Cocoa bar')
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/off/product', (route) => {
    const { code } = route.request().postDataJSON()
    const tub = code === yogurt
    return route.fulfill({
      json: {
        product: {
          code,
          product_name: tub ? 'Plain yogurt' : 'Cocoa bar',
          quantity: tub ? '500 g' : '50 g',
          nutriments: { proteins_100g: tub ? 10 : 40, ...(tub && { 'energy-kcal_100g': 60 }) },
        },
      },
    })
  })
  await page.goto('/')
  await expect(activeRow(page).locator('.name')).toHaveText('Greek yogurt')
})

test('two scans compare in place without saving or copying prices to the blank product', async ({ page }) => {
  const dialogs: string[] = []
  page.on('dialog', (d) => {
    dialogs.push(d.message())
    void d.dismiss()
  })
  await scan(page, yogurt)
  const tub = row(page, 'Plain yogurt'),
    bar = row(page, 'Cocoa bar')
  await expect(page.locator('.ranked')).toHaveCount(1)
  await expect(tub.locator('.shelf')).toHaveText('No price')
  await setPrice(page, '3')
  await expect(tub.locator('.cost')).toHaveText('€1.50')
  await scan(page, theBar)
  await expect(page.locator('.ranked')).toHaveCount(2)
  await expect(bar.locator('.shelf')).toHaveText('No price')
  await expect(bar.locator('.kcal')).toBeEmpty()
  await expect(tub.locator('.delta')).toBeEmpty()
  await tub.click()
  // The bar provides 20 g vs. 50 g in the €3 tub. Break-even is €3 × 20 / 50.
  await expect(bar.locator('.pack')).toHaveText('Pay up to €1.20')
  await expect(bar.locator('.shelf')).toHaveText('No price')
  await expect(bar.locator('.cost')).toHaveText('—')
  await expect(bar.locator('.difference')).toBeEmpty()
  await tub.click()
  const details = page.getByRole('dialog')
  for (const detail of ['500 g', '€3.00', 'This trip']) await expect(details).toContainText(detail)
  await button(page, 'Close').click()
  await bar.click()
  await button(page, 'Edit label').click()
  await expect(shelfInput(page)).toHaveValue('')
  await button(page, 'Close').click()
  for (const [amount, delta] of [
    ['1.19', '−€0.01'],
    ['1.20', 'Same'],
    ['1.21', '+€0.01'],
  ]) {
    await setPrice(page, amount)
    await tub.click()
    await expect(bar.locator('.pack')).toHaveText('Pay up to €1.20')
    await expect(bar.locator('.delta')).toHaveText(delta)
    await bar.click()
  }
  expect(dialogs).toEqual([])
})

test('temporary packs survive a reload and barcode reuse but only explicitly saved items enter a backup or last past expiry', async ({
  page,
  context,
}) => {
  await scan(page, yogurt)
  await setPrice(page, '3')
  await scan(page, theBar)
  await expect(page.locator('main[title="Ready offline"]')).toBeAttached()
  await context.setOffline(true)
  await page.reload()
  await expect(activeRow(page).locator('.name')).toHaveText('Cocoa bar')
  await expect(page.locator('.ranked')).toHaveCount(2)
  await scan(page, yogurt)
  await expect(activeRow(page).locator('.shelf')).toHaveText('€3.00')
  await button(page, 'Edit label').click()
  await button(page, 'Save product').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.ranked')).toHaveCount(2)
  await button(page, 'Settings').click()
  const file = page.waitForEvent('download')
  await button(page, 'Export backup').click()
  const stream = await (await file).createReadStream()
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  const backup = JSON.parse(Buffer.concat(chunks).toString())
  expect(backup.products).toMatchObject([{ name: 'Plain yogurt', priceCents: 300 }])
  await button(page, 'Close').click()
  await page.clock.install()
  await page.clock.fastForward(24 * 60 * 60 * 1000 + 1000)

  await expect(page.locator('.ranked')).toHaveCount(2)
  await page.reload()
  await expect(activeRow(page).locator('.name')).toHaveText('Plain yogurt')
  await expectSoloFooter(page)
  await expect(page.locator('.ranked')).toHaveCount(1)
  await openSearch(page)
  await expect(page.locator('.product-row')).toHaveCount(1)
  await expect(page.locator('.product-row')).toContainText('Plain yogurt')
  await expect(page.getByRole('dialog')).not.toContainText('This trip')
})

test('cancelling a full label leaves a temporary comparison intact', async ({ page }) => {
  await scan(page, yogurt)
  await setPrice(page, '3.00')
  await scan(page, theBar)
  await setPrice(page, '1.19')
  await button(page, 'Add product').click()
  await button(page, 'Enter manually').click()
  await button(page, 'Full label').click()
  await button(page, 'Close').click()
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.19')
  await expect(row(page, 'Plain yogurt').locator('.delta')).toHaveText('+€0.01')
})
test('keeps printed servings after editing, saving and reopening a counted pack', async ({ page }) => {
  await button(page, 'Add first product').click()
  await button(page, 'Enter manually').click()
  await page.getByLabel('Protein on the label').selectOption({ label: 'Per serving' })
  await page.getByLabel('Protein (g)', { exact: true }).fill('10')
  await page.getByLabel('Servings in pack').fill('2')
  await button(page, 'Use label').click()
  await setPrice(page, '1.20', 'Save product')
  await page.reload()
  await expect(activeRow(page)).toContainText('1.25 packs')
  await button(page, 'Edit label').click()
  await page.getByLabel('Usable grams').fill('50')
  await page.getByLabel('Name', { exact: true }).fill('Snack')
  await page.getByLabel('Energy (kcal)').fill('100')
  await button(page, 'Save changes').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(activeRow(page)).toContainText('250 kcal')
  await expect(activeRow(page)).toContainText('63 g')
  await page.reload()
  await expect(activeRow(page).locator('.name')).toHaveText('Snack')
  await expect(activeRow(page)).toContainText('€1.50')
})
