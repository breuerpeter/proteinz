import { enterPack, activeRow, shelfInput, setPrice } from './labels'
import { expect, test, type Page } from '@playwright/test'
import { discard, expectEmptyFooter, openSearch, startNextTrip } from './navigation'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const row = (page: Page, name: string) => page.locator('.ranked').filter({ hasText: name })
async function seed(page: Page) {
  await enterPack(page, 'Arla Der Cremige', '1.99', 'Save product')
  await enterPack(page, 'ja! Skyr Natur', '1.29', 'Save product')
  await button(page, 'Make preferred').click()
  await expect(button(page, 'Unset preferred')).toBeVisible()
  await enterPack(page, 'Speisequark', '1.19', 'Save product')
}
test.beforeEach(async ({ page }) => {
  await page.goto('/')
})
test('the opening demo stays out of Add and real rankings', async ({ page }) => {
  await expect(page.locator('.rank-head')).toContainText('Example')
  await expect(activeRow(page).locator('.name')).toHaveText('Greek yogurt')
  await expect(page.locator('.ranked')).toHaveCount(2)
  await expect(row(page, 'Protein bar')).toBeVisible()
  await openSearch(page)
  const sheet = page.getByRole('dialog')
  await expect(sheet.locator('.product-row')).toHaveCount(0)
  await expect(sheet.getByText(/Greek yogurt|Protein bar|Examples only/)).toHaveCount(0)
  await button(page, 'Close').click()
  await enterPack(page, 'Arla Skyr Natur', '1,10')
  await expect(page.getByText('€0.56', { exact: true }).first()).toBeVisible()
  await expect(page.locator('.ranked')).toHaveCount(1)
  await expect(page.getByLabel('Rank by')).toHaveCount(0)
  await expect(page.getByText('1 of 1')).toHaveCount(0)
  await discard(page)
  await expectEmptyFooter(page)
})
test('search filters local products without moving the field or inserting example prices', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await enterPack(page, 'Arla Der Cremige Natur', '1.10', 'Save product')
  await openSearch(page)
  const sheet = page.getByRole('dialog', { name: 'Add product' })
  const field = sheet.getByRole('searchbox')
  const rows = sheet.locator('.product-row')
  await expect(sheet.getByRole('group', { name: 'Add method' }).getByRole('button')).toHaveCount(3)
  await field.fill('Arla')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('€1.10')
  const before = await sheet.locator('.search').boundingBox()
  await field.fill('Greek yogurt')
  await expect(rows).toHaveCount(0)
  await expect(sheet.getByText('No local matches.')).toBeVisible()
  await expect(button(page, 'Search Open Food Facts')).toBeVisible()
  expect(await sheet.locator('.search').boundingBox()).toEqual(before)
  expect(await sheet.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(320)
})

test('a trip price updates cost, ranks, limits and both differences without writing to the collection', async ({
  page,
}) => {
  await seed(page)
  await enterPack(page, 'Arla Skyr Natur', '1.99')
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await page.evaluate(() => {
    const write = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (args[1] === 'collection') document.body.dataset.wrote = 'yes'
      return write.apply(this, args)
    }
  })
  const history = await page.evaluate(() => window.history.length)
  const arla = row(page, 'Arla Skyr Natur')
  const ja = row(page, 'ja! Skyr Natur')
  for (const [input, cost, skyr, all] of [
    ['1.99', '€1.01', '2', '3'],
    ['1,10', '€0.56', '1', '2'],
    ['0.99', '€0.50', '1', '1'],
  ]) {
    await setPrice(page, input)
    await expect(arla.locator('.cost')).toHaveText(cost)
    await expect(arla.locator('.kcal')).toHaveText('143 kcal')
    await expect(arla.locator('.portion')).toContainText('227 g')
    await expect(arla.locator('.rank-number')).toHaveText(all)
    await button(page, 'Skyr').click()
    await expect(arla.locator('.rank-number')).toHaveText(skyr)
    await expect(page.locator('.ranked')).toHaveCount(3)
    await button(page, 'All products').click()
    if (input === '1,10') {
      await expect(ja.locator('.delta')).toHaveText('+€0.05')
      await expect(ja.locator('.difference')).toHaveText('+10')
      await expect(ja.locator('.pack')).toHaveText('Pay up to €1.17')
    }
  }
  expect(requests).toEqual([])
  expect(await page.evaluate(() => [window.history.length, document.body.dataset.wrote])).toEqual([
    history,
    undefined,
  ])
  await setPrice(page, '1.10')
  for (const [peer, maximum] of [
    ['Arla Der Cremige', '€2.56'],
    ['Speisequark', '€0.99'],
    ['ja! Skyr Natur', '€1.20'],
  ]) {
    await row(page, peer).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(arla.locator('.pack')).toHaveText('Pay up to ' + maximum)
    await expect(arla.locator('.shelf')).toHaveText('€1.10')
  }
  await page.getByLabel('Rank by').selectOption('calories')
  await expect(arla.locator('.rank-number')).toHaveText('1')
  await arla.click()
  await discard(page)
  await page.reload()
  await expect(page.locator('.ranked')).toHaveCount(3)
})
test('using a saved favorite as the reference keeps the other pack on this trip', async ({ page }) => {
  await enterPack(page, 'Speisequark')
  await enterPack(page, 'ja! Skyr Natur', '1.29', 'Save product')
  await button(page, 'Make preferred').click()
  await expect(button(page, 'Unset preferred')).toBeVisible()
  await startNextTrip(page)
  await enterPack(page, 'Arla Skyr Natur', '1.10')
  const ja = row(page, 'ja! Skyr Natur'),
    arla = row(page, 'Arla Skyr Natur')
  await expect(ja).toHaveAccessibleDescription(/Favorite/)
  await ja.click()
  await expect(arla.locator('.delta')).toHaveText('−€0.05')
  await expect(arla.locator('.difference')).toHaveText('−10')
  await arla.click()
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.10')
  await expect(ja.locator('.delta')).toHaveText('+€0.05')
})
test('simple keyboard input at 320px with a long label and 200% zoom equivalent', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 560 })
  await openSearch(page)
  await button(page, 'Enter manually').click()
  await button(page, 'Full label').click()
  await page.getByLabel('Name', { exact: true }).fill('ÜberlangePackungsbezeichnung'.repeat(12))
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('9')
  await page.getByLabel('Usable grams').fill('150')
  await page.getByLabel('Protein (g)', { exact: true }).fill('26')
  await page.getByLabel('Energy (kcal)').fill('115')
  await shelfInput(page).fill('1.59')
  await button(page, 'Use label').click()
  await expect(activeRow(page).locator('.name')).toContainText('Überlange')
  await expect(activeRow(page).locator('.facts')).toContainText('150 g')
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320)
  await activeRow(page).click()
  await expect(page.getByRole('dialog')).toContainText('drained')
  await expect(page.getByRole('dialog')).toContainText('ÜberlangePackungsbezeichnung'.repeat(12))
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320)
})
test('the shelf price field stays in place as the keyboard opens', async ({ page }) => {
  await enterPack(page, 'Arla Skyr Natur', '1.10')
  await button(page, 'Edit label').click()
  await page.getByRole('dialog').evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((anim) => anim.finished))
  })
  const price = shelfInput(page)
  await price.focus()
  await page.setViewportSize({ width: 390, height: 425 })
  await expect(price).toBeFocused()
  await expect(price).toBeInViewport({ ratio: 0.9 })
  const y = (await price.boundingBox())!.y
  await price.press('Home')
  await price.press('Delete')
  await price.press('1')
  expect((await price.boundingBox())!.y).toBe(y)
  expect(await price.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(1)
})
test('a saved barcode entered while reviewing another label never duplicates a pack', async ({ page }) => {
  await openSearch(page)
  await button(page, 'Enter manually').click()
  await button(page, 'Full label').click()
  const field = (name: string) => page.getByLabel(name, { exact: true })
  await field('Name').fill('Example')
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('0')
  await field('Usable grams').fill('500')
  await field('Protein (g)').fill('10')
  await field('Energy (kcal)').fill('60')
  await field('Barcode').fill('96385074')
  await shelfInput(page).fill('1.50')
  await button(page, 'Save product').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await enterPack(page, 'Arla Skyr Natur', '1.10')
  await button(page, 'Edit label').click()
  await field('Barcode').fill('00000096385074')
  await expect(button(page, 'Save product')).toBeDisabled()
  await expect(page.getByText(/Barcode saved for Example/)).toBeVisible()
  await expect(button(page, 'Open saved product')).toBeVisible()
  page.once('dialog', (d) => d.accept())
  await button(page, 'Open saved product').click()
  await expect(activeRow(page).locator('.name')).toHaveText('Example')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.50')
  await expect(row(page, 'Example')).toHaveCount(1)
  await activeRow(page).click()
  await expect(page.getByRole('dialog')).toContainText('96385074')
})
test('an unfinished price is isolated until applied and Balanced compares against the selected pack', async ({
  page,
}) => {
  await seed(page)
  await enterPack(page, 'Arla Skyr Natur')
  await button(page, 'Edit label').click()
  const field = shelfInput(page)
  for (const invalid of ['1,', '0', '-1', '1.101']) {
    await field.fill(invalid)
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(button(page, 'Use label')).toBeDisabled()
    await expect(button(page, 'Save product')).toBeDisabled()
  }
  await field.fill('')
  await field.pressSequentially('1.99')
  await expect(field).toHaveValue('1.99')
  await button(page, 'Close').click()
  await expect(activeRow(page).locator('.shelf')).toHaveText('No price')
  await page.getByLabel('Rank by').selectOption('balanced')
  const ja = row(page, 'ja! Skyr Natur'),
    arla = row(page, 'Arla Skyr Natur')
  for (const [amount, index] of [
    ['1.99', '84.1'],
    ['1,10', '106.6'],
    ['0.99', '111.2'],
  ]) {
    await setPrice(page, amount)
    await ja.click()
    await activeRow(page).click()
    await expect(
      page
        .getByRole('row', { name: /Arla Skyr Natur/ })
        .getByRole('cell')
        .last(),
    ).toHaveText(index)
    await button(page, 'Close').click()
    await arla.click()
  }
})
