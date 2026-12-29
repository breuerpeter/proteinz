import { expect, test, type Page } from '@playwright/test'
import {
  activeRow,
  addPack,
  arla,
  backup,
  chooseBackup,
  collection,
  comparison,
  dock,
  drag,
  fillLabel,
  finishPrice,
  ja,
  openProduct,
  priceTile,
  quark,
  restore,
  row,
  rows,
  save,
  select,
  setPrice,
  submitCode,
  typePrice,
} from './labels'
import {
  button,
  comeBack,
  dialog,
  expectFirstRun,
  expectReady,
  exportBackup,
  field,
  wheel,
} from './navigation'

test('an offline shop survives a backup, a rejected file, a reset and a restore', async ({
  context,
  page,
}) => {
  await page.goto('/')
  await expectReady(page)
  await context.setOffline(true)
  await page.reload()
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/')) requests.push(request.url())
  })
  await submitCode(page, '034000470693')
  await fillLabel(page, 'Per 100 g', '80', '1000')
  await button(page, 'Next: price').click()
  await finishPrice(page, '1875')
  await openProduct(page)
  await field(page, 'Name').fill('Vanille – Großpackung')
  await field(page, 'Category').selectOption({ label: 'Whey concentrate' })
  await field(page, 'Energy (kcal)').fill('372')
  await save(page)
  await expect(activeRow(page).locator('.amount')).toHaveText('€0.59')
  await drag(activeRow(page), 100)
  await addPack(page, '20')
  const before = await exportBackup(page)
  expect(before).toMatchObject({
    format: 'protein-compare-collection',
    schemaVersion: 3,
    products: [
      { name: 'Vanille – Großpackung', barcode: '034000470693', priceCents: 1875, category: 4 },
      { name: 'Pack 1', priceCents: 0, priceConfirmedAt: null },
    ],
    starred: [before.products[0].id],
  })
  expect(before.categories).toHaveLength(14)
  expect(before.categories).toContainEqual(expect.objectContaining({ name: 'Other', diaas: null }))
  expect(Object.keys(before).sort()).toEqual([
    'catalogVersion',
    'categories',
    'exportedAt',
    'format',
    'products',
    'schemaVersion',
    'settings',
    'starred',
  ])
  await chooseBackup(page, { ...before, starred: ['missing'] })
  await expect(page.getByRole('alert')).toHaveText('A starred product is missing or listed twice.')
  await expect(button(page, 'Restore backup')).toHaveCount(0)
  await button(page, 'Close').click()
  await expect(rows(page)).toHaveCount(2)
  await button(page, 'Settings').click()
  page.once('dialog', (d) => d.dismiss())
  await button(page, 'Reset personal data').click()
  await expect(dialog(page)).toBeVisible()
  page.once('dialog', (d) => d.accept())
  await button(page, 'Reset personal data').click()
  await expect(dialog(page)).toHaveCount(0)
  await expectFirstRun(page)
  await wheel(page).press('End')
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '100')
  await restore(page, before)
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '25')
  await page.reload()
  await expect(row(page, 'Vanille')).toHaveAttribute('data-starred')
  expect(await exportBackup(page)).toEqual({ ...before, exportedAt: expect.any(String) })
  expect(requests).toEqual([])
})

test('products and stars stay in their own browser profile', async ({ browser, page }) => {
  await comparison(page)
  const other = await browser.newContext()
  try {
    const separate = await other.newPage()
    await separate.goto(page.url())
    await expectFirstRun(separate)
    expect(await exportBackup(separate)).toMatchObject({ products: [], starred: [] })
  } finally {
    await other.close()
  }
  await page.reload()
  await expect(rows(page)).toHaveCount(4)
  await expect(row(page, ja)).toHaveAttribute('data-starred')
})

test('only a changed price gets a new date', async ({ page }) => {
  await collection(page, ['p01'], { starred: ['p01'] })
  const [saved] = (await exportBackup(page)).products
  await openProduct(page)
  await field(page, 'Name').fill('My Skyr')
  await save(page)
  await openProduct(page)
  await priceTile(page).click()
  await finishPrice(page, '129')
  expect((await exportBackup(page)).products[0]).toMatchObject({
    name: 'My Skyr',
    priceConfirmedAt: saved.priceConfirmedAt,
  })
  await setPrice(page, '99')
  await expect(activeRow(page).locator('.amount')).toHaveText('€0.47')
  await page.reload()
  const after = await exportBackup(page)
  expect(after.products).toMatchObject([{ id: saved.id, priceCents: 99 }])
  expect(after.products[0].priceConfirmedAt).not.toBe(saved.priceConfirmedAt)
  expect(after.starred).toEqual([saved.id])
})

async function twoTabs(page: Page) {
  await collection(page, ['p01', 'p02'], { prices: { p02: 110 } })
  const other = await page.context().newPage()
  await other.goto('/')
  await expect(activeRow(other).locator('.name')).toHaveText(arla)
  return other
}
const notice = (page: Page) => page.getByRole('alert')

test('additions in another tab arrive without a question, even during an edit', async ({ page }) => {
  const other = await twoTabs(page)
  await openProduct(page)
  await field(page, 'Name').fill('My Skyr')
  await addPack(other, '20', '119')
  await save(page)
  await expect(rows(page)).toHaveCount(3)
  await other.reload()
  await expect(rows(other).locator('.name')).toHaveText(['My Skyr', ja, 'Pack 1'])
})

test('a copy that stayed open catches up on coming back, even after a failed read', async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', ({ message }) => problems.push(message))
  const other = await twoTabs(page)
  await select(row(page, ja))
  await addPack(other, '20', '119')
  await page.evaluate(() => {
    const { get } = IDBObjectStore.prototype
    IDBObjectStore.prototype.get = function () {
      Object.assign(window, { failed: true })
      IDBObjectStore.prototype.get = get
      throw new DOMException('Connection lost', 'UnknownError')
    }
  })
  await comeBack(page)
  await page.waitForFunction(() => 'failed' in window)
  await expect(rows(page)).toHaveCount(2)
  await expect(notice(page)).toHaveCount(0)
  // A window beside the other one never leaves the screen. It only gets the focus.
  await page.evaluate(() => void window.dispatchEvent(new Event('focus')))
  await expect(rows(page).locator('.name')).toHaveText([arla, ja, 'Pack 1'])
  await expect(activeRow(page).locator('.name')).toHaveText(ja)
  expect(problems).toEqual([])
})

test('coming back keeps typed input, and asks at once if its product changed', async ({ page }) => {
  const other = await twoTabs(page)
  await openProduct(page)
  await field(page, 'Name').fill('My Skyr')
  await addPack(other, '20', '119')
  await comeBack(page)
  await expect(rows(page)).toHaveCount(3)
  await expect(notice(page)).toHaveCount(0)
  await expect(field(page, 'Name')).toHaveValue('My Skyr')
  await select(row(other, arla))
  await openProduct(other)
  await field(other, 'Protein (g)').fill('10.9')
  await save(other)
  await comeBack(page)
  await expect(notice(page)).toContainText('This product changed in another tab.')
  await expect(field(page, 'Name')).toHaveValue('My Skyr')
  await expect(button(page, 'Save')).toBeDisabled()
})

for (const [change, docked] of [
  ['deletes', quark],
  ['moves', arla],
] as const) {
  test(`the dock shows a product in view after another tab ${change} the selected one`, async ({ page }) => {
    await collection(page, ['p01', 'p02', 'p04'], { prices: { p02: 110 } })
    await select(row(page, arla))
    await field(page, 'Category').selectOption({ label: 'Skyr' })
    await expect(rows(page).locator('.name')).toHaveText([arla, ja])
    const other = await page.context().newPage()
    await other.goto('/')
    await openProduct(other)
    if (change === 'deletes') {
      await button(other, 'Delete').click()
      await expect(button(other, 'Undo')).toBeVisible()
    } else {
      await dialog(other).getByLabel('Category', { exact: true }).selectOption({ label: 'Low-fat quark' })
      await save(other)
    }
    await comeBack(page)
    await expect(activeRow(page).locator('.name')).toHaveText(docked)
    await expect(dock(page)).toContainText(docked)
    await expect(rows(page)).toHaveCount(change === 'deletes' ? 2 : 3)
  })
}

for (const [choice, protein, name] of [
  ['Use the newer version', 10.9, arla],
  ['Keep mine', 11, 'My Skyr'],
] as const) {
  test('two edits of one label need a decision: ' + choice, async ({ page }) => {
    const other = await twoTabs(page)
    for (const tab of [page, other]) await openProduct(tab)
    await field(page, 'Name').fill('My Skyr')
    await field(other, 'Protein (g)').fill('10.9')
    await save(other)
    await button(page, 'Save').click()
    await expect(notice(page)).toContainText('This product changed in another tab.')
    await expect(field(page, 'Name')).toHaveValue('My Skyr')
    await expect(button(page, 'Save')).toBeDisabled()
    await button(page, choice).click()
    await expect(notice(page)).toHaveCount(0)
    await expect(field(page, 'Protein (g)')).toHaveValue(String(protein))
    if (choice === 'Keep mine') await save(page)
    else await button(page, 'Close').click()
    expect((await exportBackup(page)).products[1]).toMatchObject({ protein, name, priceCents: 110 })
  })
}

test('a price here and a label edit elsewhere both survive', async ({ page }) => {
  const other = await twoTabs(page)
  await openProduct(page)
  await priceTile(page).click()
  await typePrice(page, '99')
  await openProduct(other)
  await field(other, 'Name').fill('My Skyr')
  await save(other)
  await expect(notice(page)).toHaveCount(0)
  await button(page, 'Done').click()
  await expect(dialog(page)).toHaveCount(0)
  expect((await exportBackup(page)).products[1]).toMatchObject({ name: 'My Skyr', priceCents: 99 })
})

test('two prices for one product need a decision', async ({ page }) => {
  const other = await twoTabs(page)
  await openProduct(page)
  await priceTile(page).click()
  await typePrice(page, '99')
  await setPrice(other, '105')
  await button(page, 'Done').click()
  await expect(notice(page)).toContainText('This product changed in another tab.')
  await expect(button(page, 'Done')).toBeDisabled()
  await page.keyboard.press('Enter')
  await expect(page.locator('.till')).toHaveText('€0.99')
  await button(page, 'Keep mine').click()
  await button(page, 'Done').click()
  await expect(dialog(page)).toHaveCount(0)
  await other.reload()
  await expect(activeRow(other).locator('.shelf')).toHaveText('€0.99 · 450 g')
})

for (const choice of ['Leave it deleted', 'Keep mine']) {
  test('a product deleted in another tab during an edit: ' + choice, async ({ page }) => {
    const other = await twoTabs(page)
    await openProduct(page)
    await field(page, 'Name').fill('My Skyr')
    await openProduct(other)
    await button(other, 'Delete').click()
    await expect(rows(other)).toHaveCount(1)
    await expect(button(other, 'Undo')).toBeVisible()
    await button(page, 'Save').click()
    await expect(notice(page)).toContainText('This product was deleted in another tab.')
    await expect(field(page, 'Name')).toHaveValue('My Skyr')
    await expect(button(page, 'Save')).toBeDisabled()
    await button(page, choice).click()
    if (choice === 'Keep mine') await save(page)
    await expect(dialog(page)).toHaveCount(0)
    await expect(rows(page).locator('.name')).toHaveText(choice === 'Keep mine' ? ['My Skyr', ja] : [ja])
    await page.reload()
    await expect(rows(page)).toHaveCount(choice === 'Keep mine' ? 2 : 1)
  })
}

test('a restored backup from an earlier version keeps every star', async ({ page }) => {
  const { starred, settings, ...rest } = backup(['p01', 'p04'], { starred: ['p01', 'p04'] })
  await page.goto('/')
  await restore(page, {
    ...rest,
    schemaVersion: 2,
    preferred: { 0: starred[0], 1: starred[1] },
    settings: { ...settings, sort: 'balanced', weights: { price: 100, calories: 0, quality: 0 } },
  })
  await expect(page.locator('.row[data-starred]')).toHaveCount(2)
  await expect(field(page, 'Rank by')).toHaveValue('balanced')
  const next = await exportBackup(page)
  expect(next.starred).toEqual(starred)
  expect(next.settings).toEqual({ ...settings, sort: 'balanced' })
})
