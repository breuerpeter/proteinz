import { activeRow, enterPack, shelfInput as price, setPrice } from './labels'
import { expect, test, type Page } from '@playwright/test'
import { expectEmptyFooter, expectSoloFooter, openSearch } from './navigation'
import { readFile } from 'node:fs/promises'
import type { Data } from '../src/model'

const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const input = (page: Page, name: string) => page.getByLabel(name, { exact: true })
const rows = (page: Page) => page.locator('.ranked')
const row = (page: Page, name: string) => rows(page).filter({ hasText: name })
async function savePack(page: Page, name = 'ja! Skyr Natur', amount = '1.29', preferred = false) {
  await enterPack(page, name, amount, 'Save product')
  if (preferred) await click(page, 'Make preferred')
}

type Backup = Data & { format: string; schemaVersion: number; exportedAt: string }
async function exportBackup(page: Page): Promise<Backup> {
  await click(page, 'Settings')
  const download = page.waitForEvent('download')
  await click(page, 'Export backup')
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^proteinz-\d{4}-\d{2}-\d{2}\.json$/)
  const backup = JSON.parse(await readFile(await file.path(), 'utf8'))
  await click(page, 'Close')
  return backup
}

async function preview(page: Page, backup: Backup) {
  await page.locator('input[type=file]').setInputFiles({
    name: 'collection.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('offline barcode entry, private drafts, invalid restore, reset and recovery', async ({
  context,
  page,
}) => {
  await expect(page.getByTitle('Ready offline', { exact: true }).first()).toBeVisible()
  await context.setOffline(true)
  await page.reload()
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/')) requests.push(request.url())
  })
  await click(page, 'Add first product')
  await input(page, 'Barcode').fill('034000470693')
  await click(page, 'Use barcode')
  await expect(input(page, 'Protein on the label')).toBeVisible()
  await click(page, 'Full label')
  await expect(input(page, 'Barcode')).toHaveValue('034000470693')
  await page
    .getByRole('combobox', { name: 'Category', exact: true })
    .selectOption({ label: 'Whey concentrate' })
  await input(page, 'Usable grams').fill('1000')
  await input(page, 'Protein (g)').fill('80')
  await input(page, 'Energy (kcal)').fill('372')
  await price(page).fill('18,75')
  await input(page, 'Name').fill('Vanille – Großpackung')
  await expect(page.getByRole('button', { name: 'Make preferred' })).toHaveCount(0)
  await click(page, 'Save product')
  await expect(activeRow(page).locator('.cost')).toHaveText('€0.59')
  await enterPack(page)
  await row(page, 'Vanille – Großpackung').click()
  await click(page, 'Make preferred')
  await expect(page.getByRole('button', { name: 'Unset preferred', exact: true })).toBeVisible()

  await page.reload()
  await openSearch(page)
  await page.getByRole('searchbox').fill('00034000470693')
  await page.getByRole('searchbox').press('Enter')
  await click(page, 'Edit label')
  await expect(price(page)).toHaveValue('18.75')
  await price(page).fill('15')
  await click(page, 'Close')
  const backup = await exportBackup(page)
  expect(backup).toMatchObject({
    format: 'protein-compare-collection',
    schemaVersion: 2,
    products: [{ name: 'Vanille – Großpackung', barcode: '034000470693', priceCents: 1875, category: 4 }],
    preferred: { 4: backup.products[0].id },
  })
  expect(backup.categories).toHaveLength(14)
  expect(backup.categories).toContainEqual(expect.objectContaining({ name: 'Other', diaas: null }))
  expect(Object.keys(backup).sort()).toEqual([
    'catalogVersion',
    'categories',
    'exportedAt',
    'format',
    'preferred',
    'products',
    'schemaVersion',
    'settings',
  ])
  await expect(activeRow(page).locator('.shelf')).toHaveText('€18.75')
  await click(page, 'Settings')
  await preview(page, { ...backup, preferred: { 0: backup.products[0].id } })
  await expect(page.getByText(/missing or belongs to another category/)).toBeVisible()
  await click(page, 'Close')
  expect((await exportBackup(page)).products).toEqual(backup.products)
  await click(page, 'Settings')
  page.once('dialog', (dialog) => dialog.accept())
  await click(page, 'Reset personal data')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expectEmptyFooter(page)
  expect((await exportBackup(page)).products).toEqual([])
  const target = page.getByRole('slider')
  await target.press('End')
  await expect(target).toHaveAttribute('aria-valuenow', '100')
  await click(page, 'Settings')
  await preview(page, backup)
  await expect(page.getByRole('dialog')).toContainText(/1 product/)
  page.once('dialog', (dialog) => dialog.accept())
  await click(page, 'Restore backup')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(target).toHaveAttribute('aria-valuenow', '25')
  await page.reload()
  await expectSoloFooter(page)
  const restored = await exportBackup(page)
  expect(restored.products).toEqual(backup.products)
  expect(restored.preferred).toEqual(backup.preferred)
  expect(restored.settings).toEqual(backup.settings)
  expect(requests).toEqual([])
})

test('personal collections and preferences stay in their own browser profiles', async ({ browser, page }) => {
  await enterPack(page)
  await savePack(page, 'ja! Skyr Natur', '1.29', true)
  const other = await browser.newContext()
  try {
    const separate = await other.newPage()
    await separate.goto(page.url())
    await expectEmptyFooter(separate)
    const empty = await exportBackup(separate)
    expect(empty.products).toEqual([])
    expect(empty.preferred).toEqual({})
  } finally {
    await other.close()
  }
  await page.reload()
  await expect(rows(page)).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Unset preferred', exact: true })).toBeVisible()
})

test('a single saved product can cancel and update without ever comparing with itself', async ({ page }) => {
  await savePack(page)
  const before = await exportBackup(page)
  const saved = before.products[0]
  expect(saved.priceConfirmedAt).toMatch(/Z$/)
  const selected = activeRow(page)
  await expect(selected.locator('.delta, .difference, .pack')).toHaveText(['', '', ''])
  await click(page, 'Edit label')
  await expect(price(page)).toHaveValue('1.29')
  await price(page).fill('0.99')
  await click(page, 'Close')
  await expect(selected.locator('.shelf')).toHaveText('€1.29')
  expect((await exportBackup(page)).products).toEqual(before.products)
  await setPrice(page, '0.99', 'Save changes')
  await expect(selected.locator('.shelf')).toHaveText('€0.99')
  await expect(selected.locator('.cost')).toHaveText('€0.47')
  await expect(selected.locator('.delta, .difference, .pack')).toHaveText(['', '', ''])
  await page.reload()
  const after = await exportBackup(page)
  expect(after.products).toHaveLength(1)
  expect(after.products[0]).toMatchObject({ id: saved.id, priceCents: 99 })
  expect(after.products[0].priceConfirmedAt).not.toEqual(saved.priceConfirmedAt)
  expect(after.preferred).toEqual(before.preferred)
})

test('editing a label, moving a favorite and deleting it never promote another item', async ({ page }) => {
  await savePack(page)
  await savePack(page, 'Arla Skyr Natur', '1.99')
  await row(page, 'ja! Skyr Natur').click()
  await click(page, 'Make preferred')
  await expect(page.getByRole('button', { name: 'Unset preferred', exact: true })).toBeVisible()
  const before = await exportBackup(page)
  await click(page, 'Edit label')
  await expect(price(page)).toHaveValue('1.29')
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: 'Low-fat quark' })
  await input(page, 'Name').fill('Corrected label')
  await click(page, 'Save changes')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.29')
  const moved = await exportBackup(page)
  expect(moved.preferred).toEqual({})
  expect(moved.products).toHaveLength(2)
  expect(moved.products.find((p) => p.name === 'Corrected label')).toMatchObject({
    id: before.products[0].id,
    category: 1,
    priceCents: 129,
    priceConfirmedAt: before.products[0].priceConfirmedAt,
  })
  await click(page, 'Make preferred')
  await click(page, 'Unset preferred')
  await click(page, 'Make preferred')
  await expect(page.getByRole('button', { name: 'Unset preferred', exact: true })).toBeVisible()
  await click(page, 'Edit label')
  page.once('dialog', (d) => d.dismiss())
  await click(page, 'Delete product')
  await expect(input(page, 'Name')).toHaveValue('Corrected label')
  page.once('dialog', (d) => d.accept())
  await click(page, 'Delete product')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(activeRow(page).locator('.name')).toHaveText('Arla Skyr Natur')
  await expectSoloFooter(page)
  const remaining = await exportBackup(page)
  expect(remaining.preferred).toEqual({})
  expect(remaining.products).toEqual([before.products[1]])
})

test('manual entry checks bounds, creates a category and distinguishes a multipack', async ({ page }) => {
  await openSearch(page)
  await click(page, 'Enter manually')
  await click(page, 'Full label')
  await click(page, 'New')
  await input(page, 'Category name').fill('Protein snacks')
  await input(page, 'Usable grams').fill('100')
  await input(page, 'Protein (g)').fill('101')
  await input(page, 'Energy (kcal)').fill('200')
  await price(page).fill('1,25')
  await expect(page.getByRole('button', { name: 'Save product' })).toBeDisabled()
  await input(page, 'Protein (g)').fill('25')
  await click(page, 'Save product')
  await expect(page.getByText('Enter a name before saving.')).toBeVisible()
  await input(page, 'Name').fill('Protein snack')
  await input(page, 'Barcode').fill('96385074')
  await input(page, 'Salt (g)').fill('<0,01')
  await input(page, 'Fiber (g)').fill('0')
  await input(page, 'Source URL (HTTPS)').fill('http://example.org')
  await click(page, 'Save product')
  await expect(page.getByText(/Enter a valid HTTPS link/)).toBeVisible()
  await input(page, 'Source URL (HTTPS)').fill('https://example.org')
  await click(page, 'Save product')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const single = await exportBackup(page)
  expect(single.categories).toHaveLength(15)
  const category = single.categories.find((c) => c.name === 'Protein snacks')!
  expect(category.diaas).toBeNull()
  expect(single.products[0]).toMatchObject({
    category: category.id,
    salt: '<0.01',
    fiber: 0,
    diaas: null,
    barcode: '96385074',
    priceCents: 125,
  })

  await click(page, 'Edit label')
  await input(page, 'Usable grams').fill('300')
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  await expect(page.getByRole('button', { name: /New variant|Copy for another size/ })).toHaveCount(0)
  await click(page, 'Correct existing pack')
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeEnabled()
  await click(page, 'Close')
  await click(page, 'Add product')
  await click(page, 'Scan barcode')
  await click(page, 'Copy for another size')
  await expect(input(page, 'Usable grams')).toBeFocused()
  await expect(input(page, 'Usable grams')).toHaveValue('')
  await expect(input(page, 'Barcode')).toHaveValue('')
  await expect(price(page)).toHaveValue('')
  await input(page, 'Usable grams').fill('300')
  await price(page).fill('3.50')
  await click(page, 'Save product')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const multi = await exportBackup(page)
  expect(multi.products).toHaveLength(2)
  expect(multi.products[0]).toEqual(single.products[0])
  expect(multi.products[1].id).not.toEqual(single.products[0].id)
  expect(multi.products[1]).toMatchObject({ barcode: '', grams: 300, priceCents: 350, category: category.id })
  await expect(page.getByRole('group', { name: 'Ranking scope' })).toHaveCount(0)
  await expect(rows(page)).toHaveCount(2)
})

test('category and All change rank scope without changing the saved pack', async ({ page }) => {
  await savePack(page)
  await savePack(page, 'Arla Skyr Natur', '1.99')
  await savePack(page, 'Speisequark', '1.19')
  await savePack(page, 'Hähnchen-Brustfilet', '6.79')
  await row(page, 'ja! Skyr Natur').click()
  await click(page, 'Make preferred')
  await row(page, 'Arla Skyr Natur').click()
  await setPrice(page, '1.10', 'Save changes')
  const selected = activeRow(page)
  await expect(selected.locator('.rank-number')).toHaveText('2')
  await click(page, 'Skyr')
  await expect(selected.locator('.rank-number')).toHaveText('1')
  await expect(rows(page)).toHaveCount(2)
  await expect(input(page, 'Rank by')).toBeVisible()
  await click(page, 'All products')
  await expect(rows(page)).toHaveCount(4)
  const quark = row(page, 'Speisequark')
  await expect(quark.locator('.delta')).toHaveText('−€0.05')
  await setPrice(page, '0.99', 'Save changes')
  await expect(quark.locator('.delta')).toHaveText('Same')
  await setPrice(page, '0.97', 'Save changes')
  await expect(quark.locator('.delta')).toHaveText('+€0.01')
  await setPrice(page, '0.99', 'Save changes')
  const ruler = page.getByRole('slider', { name: 'Grams of protein' })
  for (const key of ['PageUp', 'PageUp', ...Array(5).fill('ArrowRight')]) await ruler.press(key)
  await expect(selected.locator('.cost')).toHaveText('€1.00')
  await expect(selected.locator('.kcal')).toHaveText('286 kcal')
  await expect(selected.locator('.portion')).toContainText('455 g')
  await expect(row(page, 'ja! Skyr Natur').locator('.pack')).toHaveText('Pay up to €1.06')
  await click(page, 'Make preferred')
  await expect(page.getByRole('button', { name: 'Unset preferred', exact: true })).toBeVisible()
  const backup = await exportBackup(page)
  expect(backup.settings.targetGrams).toBe(50)
  const arla = backup.products.find((p) => p.name === 'Arla Skyr Natur')!
  expect(backup.preferred).toEqual({ 0: arla.id })
  expect(arla.priceCents).toBe(99)
  expect(backup.products).toHaveLength(4)
})

test('two tabs require a review before saving an offer against a newer collection', async ({
  context,
  page,
}) => {
  await enterPack(page, 'Arla Skyr Natur')
  await click(page, 'Edit label')
  await price(page).fill('1.10')
  const other = await context.newPage()
  await other.goto('/')
  await savePack(other, 'ja! Skyr Natur', '1.29', true)
  await click(page, 'Save product')
  await expect(page.getByText(/Saved products changed in another tab/)).toBeVisible()
  await expect(price(page)).toHaveValue('1.10')
  expect((await exportBackup(other)).products).toHaveLength(1)
  await click(page, 'Review changes')
  await click(page, 'Save product')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(row(page, 'ja! Skyr Natur').locator('.delta')).toHaveText('+€0.05')
  await expect(row(page, 'ja! Skyr Natur').locator('.difference')).toHaveText('+10')
  const backup = await exportBackup(page)
  expect(backup.products).toHaveLength(2)
  expect(backup.products.map((p) => p.priceCents).sort()).toEqual([110, 129])
  expect(backup.preferred).toEqual({ 0: backup.products.find((p) => p.name === 'ja! Skyr Natur')!.id })
})

test('custom balanced weights reject all zero, affect only the index and persist', async ({ page }) => {
  await savePack(page)
  await enterPack(page, 'Arla Skyr Natur', '1.10')
  await input(page, 'Rank by').selectOption('balanced')
  await row(page, 'ja! Skyr Natur').click()
  const index = page
    .getByRole('row', { name: /Arla Skyr Natur/ })
    .locator('td')
    .last()
  await activeRow(page).click()
  await expect(index).toHaveText('106.6')
  await click(page, 'Close')
  await click(page, 'Settings')
  const settings = page.getByRole('dialog')
  const slider = (name: RegExp) => settings.getByRole('slider', { name })
  await expect(settings.getByRole('button', { name: /Apply weights|Reset weights/ })).toHaveCount(0)
  for (const name of [/Price/, /Calories/, /Quality/]) await slider(name).fill('0')
  await expect(settings.getByRole('alert')).toContainText('positive weight')
  await slider(/Price/).fill('100')
  await expect(settings.getByRole('alert')).toHaveCount(0)
  await click(page, 'Close')
  await expect(settings).toHaveCount(0)
  // Price-only utility is 45 g/€ divided by (53 g / €1.29), scaled to 100.
  await activeRow(page).click()
  await expect(index).toHaveText('109.5')
  await click(page, 'Close')
  await expect(row(page, 'Arla Skyr Natur').locator('.delta')).toHaveText('−€0.05')
  await expect(row(page, 'Arla Skyr Natur').locator('.pack')).toHaveText('Pay up to €1.20')
  await page.reload()
  expect((await exportBackup(page)).settings).toMatchObject({
    sort: 'balanced',
    weights: { price: 100, calories: 0, quality: 0 },
  })
  await click(page, 'Settings')
  await click(page, 'Reset weights')
  await expect(settings.getByRole('button', { name: 'Reset weights' })).toHaveCount(0)
  await click(page, 'Close')
  await expect(settings).toHaveCount(0)
  await page.reload()
  expect((await exportBackup(page)).settings).toMatchObject({
    sort: 'balanced',
    weights: { price: 40, calories: 40, quality: 20 },
  })
})

test('rapid slider changes and currency survive closing even if the last mix is all zero', async ({
  page,
}) => {
  await page.route('https://api.frankfurter.dev/**', (route) =>
    route.fulfill({ json: [{ base: 'EUR', quote: 'USD', rate: 1.25, date: '2024-02-29' }] }),
  )
  await click(page, 'Settings')
  const slider = (name: string) => page.getByRole('slider', { name, exact: true })
  await slider('Price').fill('0')
  await slider('Calories').fill('0')
  await page.getByRole('combobox', { name: 'Currency' }).selectOption('USD')
  await slider('Quality').fill('83')
  await slider('Quality').fill('0')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  expect((await exportBackup(page)).settings).toMatchObject({
    currency: 'USD',
    weights: { price: 0, calories: 0, quality: 83 },
  })
})
test('concurrent edits to the same label require a decision and can reload the latest committed price and label', async ({
  page,
  context,
}) => {
  await savePack(page)
  const other = await context.newPage()
  await other.goto('/')
  for (const tab of [page, other]) await click(tab, 'Edit label')
  await price(page).fill('0.99')
  await input(page, 'Energy (kcal)').fill('68')
  await input(other, 'Protein (g)').fill('10.9')
  await click(other, 'Save changes')
  await expect(other.getByRole('dialog')).toHaveCount(0)
  await click(page, 'Save changes')
  await expect(page.getByText(/Saved products changed in another tab/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  await expect(price(page)).toHaveValue('0.99')
  await click(page, 'Reload latest label')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.29')
  await click(page, 'Edit label')
  await expect(input(page, 'Protein (g)')).toHaveValue('10.9')
  await input(page, 'Energy (kcal)').fill('68')
  await click(page, 'Save changes')
  expect((await exportBackup(page)).products[0]).toMatchObject({ kcal: 68, protein: 10.9, priceCents: 129 })
})

test('reviewing a deletion in another tab lets the shopper keep edits for this trip only', async ({
  page,
  context,
}) => {
  await savePack(page)
  await click(page, 'Edit label')
  await price(page).fill('1.25')
  const other = await context.newPage()
  await other.goto('/')
  await click(other, 'Edit label')
  other.once('dialog', (dialog) => dialog.accept())
  await click(other, 'Delete product')
  await expectEmptyFooter(other)
  await click(page, 'Save changes')
  await expect(page.getByText(/deleted in another tab/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Use label' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Save product' })).toBeDisabled()
  await click(page, 'Review changes')
  await expect(price(page)).toHaveValue('1.25')
  await click(page, 'Use label')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.25')
  await page.reload()
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.25')
  expect((await exportBackup(page)).products).toEqual([])
})
