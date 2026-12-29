import { expect, test } from '@playwright/test'
import {
  activeRow,
  addPack,
  arla,
  backup,
  collection,
  comparison,
  cremige,
  dock,
  fillLabel,
  finishPrice,
  ja,
  openLabel,
  openProduct,
  openScan,
  priceTile,
  quark,
  restore,
  row,
  rows,
  save,
  select,
  submitCode,
  typePrice,
} from './labels'
import { button, dialog, expectUncovered, field, positions, prompts, settled, stored } from './navigation'

const code = '034000470693'

test('scan, label and keypad replace each other in one sheet, and Back keeps the label', async ({ page }) => {
  await page.goto('/')
  await openLabel(page)
  await expect(page.locator('dialog')).toHaveCount(1)
  await fillLabel(page, 'Per serving', '10', '2')
  await button(page, 'Next: price').click()
  await expect(dialog(page)).toHaveAccessibleName('Pack 1')
  await expect(page.locator('dialog')).toHaveCount(1)
  await button(page, 'Back').click()
  await expect(field(page, 'Protein, g')).toHaveValue('10')
  await expect(field(page, 'Servings in pack')).toHaveValue('2')
  await field(page, 'Servings in pack').fill('3')
  await button(page, 'Next: price').click()
  await expect(dialog(page)).toContainText('30 g protein')
  await finishPrice(page, '120')
  await expect(rows(page)).toHaveCount(1)
  await expect(activeRow(page).locator('.amount')).toHaveText('€1.00')
})

test('Escape steps back from the keypad, then closes, and Undo returns the typed label', async ({ page }) => {
  const messages = prompts(page)
  await page.goto('/')
  await openLabel(page)
  await fillLabel(page, 'Per 100 g', '11', '450')
  await button(page, 'Next: price').click()
  await expect(page.locator('.keys')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(field(page, 'Pack weight')).toHaveValue('450')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator('.toast')).toContainText('Label discarded')
  await expect(rows(page)).toHaveCount(0)
  await button(page, 'Undo').click()
  await expect(field(page, 'Protein, g')).toHaveValue('11')
  await expect(field(page, 'Pack weight')).toHaveValue('450')
  await button(page, 'Next: price').click()
  await finishPrice(page, '110')
  await expect(activeRow(page).locator('.amount')).toHaveText('€0.56')
  expect(messages).toEqual([])
})

test('the keypad fills from the right, replaces an earlier price and judges every digit', async ({
  page,
}) => {
  await comparison(page)
  await openProduct(page)
  await priceTile(page).click()
  const till = page.locator('.till')
  const live = page.locator('.live')
  await expect(page.getByRole('status').filter({ has: page.locator('b') })).toBeVisible()
  await expect(till).toHaveAccessibleName('Shelf price (EUR)')
  await expect(till).toHaveText('€1.10')
  // €1.10 is €0.05 more than the cheapest pack for 25 g.
  await expect(live).toHaveText('€0.56 for 25 g protein€0.05 more than ' + quark)
  const keys = () => page.locator('.keys').boundingBox()
  await settled(page)
  const before = await keys()
  await button(page, '9').click()
  await expect(till).toHaveText('€0.09')
  expect(await keys()).toEqual(before)
  await button(page, '9').click()
  await expect(till).toHaveText('€0.99')
  await expect(live).toHaveText('€0.50 for 25 g proteinTies for cheapest on your list')
  await button(page, 'Delete digit').click()
  await expect(live).toHaveText('€0.05 for 25 g proteinCheapest on your list')
  await page.keyboard.press('Backspace')
  await expect(till).toHaveText('€0.00')
  await expect(live).toHaveText('Best value up to €0.99')
  await expect(button(page, 'Remove price')).toBeEnabled()
  expect(await keys()).toEqual(before)
  await page.keyboard.type('120')
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.20 · 450 g')
})

test('Backspace edits the earlier price, and a removed price keeps the product', async ({ page }) => {
  await comparison(page)
  await openProduct(page)
  await priceTile(page).click()
  await page.keyboard.press('Backspace')
  await expect(page.locator('.till')).toHaveText('€0.11')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await button(page, 'Remove price').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect(activeRow(page).locator('.shelf')).toHaveText('No price · 450 g')
  await expect(activeRow(page).locator('.amount')).toHaveText('–')
  expect((await stored(page)).products.at(-1)).toMatchObject({ priceCents: 0, priceConfirmedAt: null })
})

test('stepping back from the keypad leaves the stored price alone', async ({ page }) => {
  await comparison(page)
  await openProduct(page)
  await priceTile(page).click()
  await typePrice(page, '5')
  await button(page, 'Back').click()
  await expect(priceTile(page)).toContainText('€1.10')
  await button(page, 'Close').click()
  await expect(page.locator('.toast')).toHaveCount(0)
})

test('a known barcode selects its product, asks for the price and never adds a duplicate', async ({
  page,
}) => {
  await collection(page, ['p02', 'p01'], { prices: { p02: 110 }, patch: { p02: { barcode: '0' + code } } })
  await submitCode(page, code)
  await expect(dialog(page)).toHaveAccessibleName(arla)
  await expect(page.locator('.till')).toHaveText('€1.10')
  await expect(page.locator('input:focus')).toHaveCount(0)
  await typePrice(page, '99')
  await button(page, 'Close').click()
  await expect(page.locator('.toast')).toContainText('Changes discarded')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.10 · 450 g')
  await button(page, 'Undo').click()
  await expect(page.locator('.till')).toHaveText('€0.99')
  await button(page, 'Done').click()
  await expect(activeRow(page).locator('.shelf')).toHaveText('€0.99 · 450 g')
  await expect(rows(page)).toHaveCount(2)
})

test('the keypad of a product leads to its label', async ({ page }) => {
  await collection(page, ['p02'], { prices: { p02: 110 }, patch: { p02: { barcode: code } } })
  await submitCode(page, code)
  await dialog(page)
    .getByRole('button', { name: /^Label, 450 g/ })
    .click()
  await field(page, 'Name').fill('My Skyr')
  await save(page)
  await expect(activeRow(page).locator('.name')).toHaveText('My Skyr')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.10 · 450 g')
  // Digits typed before looking at the label stay, and wait for Save there.
  await submitCode(page, code)
  await typePrice(page, '99')
  await dialog(page)
    .getByRole('button', { name: /^Label, 450 g/ })
    .click()
  await expect(priceTile(page)).toContainText('€0.99')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.10 · 450 g')
  await save(page)
  await expect(activeRow(page).locator('.shelf')).toHaveText('€0.99 · 450 g')
})

test('pack names use the next free number and never change afterwards', async ({ page }) => {
  await page.goto('/')
  for (const protein of ['50', '20', '30']) await addPack(page, protein, '100')
  await row(page, 'Pack 2').click()
  await openProduct(page)
  await button(page, 'Delete').click()
  await expect(rows(page)).toHaveCount(2)
  await addPack(page, '25', '100')
  await expect(activeRow(page).locator('.name')).toHaveText('Pack 2')
  await expect(activeRow(page).locator('.shelf')).toContainText('25 g protein')
  await openProduct(page)
  await field(page, 'Name').fill('Bar')
  await save(page)
  await addPack(page, '40', '100')
  await expect(activeRow(page).locator('.name')).toHaveText('Pack 2')
  await expect(rows(page).locator('.name')).toHaveText(['Pack 1', 'Pack 2', 'Pack 3', 'Bar'])
})

test('a new pack outside the category in view shows the whole list again', async ({ page }) => {
  await comparison(page)
  await field(page, 'Category').selectOption({ label: 'Skyr' })
  await expect(rows(page)).toHaveCount(3)
  await addPack(page, '50', '300')
  await expect(rows(page)).toHaveCount(5)
  await expect(activeRow(page).locator('.name')).toHaveText('Pack 1')
  await expect(field(page, 'Category')).toHaveValue('')
})

const long = Array.from({ length: 18 }, (_, i) => 'p' + String(i + 1).padStart(2, '0'))

test('a new pack comes into view, and choosing a visible one never scrolls', async ({ page }) => {
  await collection(page, long)
  // At €99 it ranks after everything else.
  await addPack(page, '20', '9900')
  await expect(rows(page).last().locator('.name')).toHaveText('Pack 1')
  await settled(page)
  await expectUncovered(activeRow(page).locator('.name'))
  const list = page.locator('.rank-list')
  await list.evaluate((el) => el.scrollTo(0, 151))
  await settled(page)
  const before = await positions(page)
  const names = await rows(page).evaluateAll((all) =>
    all
      .filter((el) => {
        const { top, bottom } = el.getBoundingClientRect()
        const view = el.closest('.rank-list')!.getBoundingClientRect()
        const dock = document.querySelector('.dock')!.getBoundingClientRect()
        // Rows cut off by the heading or the dock are the ones a browser would like to scroll to.
        return bottom > view.top + 24 && top < dock.top - 24
      })
      .map((el) => el.getAttribute('data-id')!),
  )
  expect(names.length).toBeGreaterThan(4)
  for (const id of [names[0], names.at(-1), names[2]]) {
    const box = (await page.locator(`.row[data-id="${id}"]`).boundingBox())!
    const view = (await list.boundingBox())!
    const end = (await page.locator('.dock').boundingBox())!.y
    const y = Math.min(Math.max(box.y + box.height / 2, view.y + 12), end - 12)
    await page.mouse.click(box.x + 80, y)
    await expect(page.locator(`.row[data-id="${id}"]`)).toHaveAttribute('data-selected')
    await settled(page)
    expect(await positions(page)).toEqual(before)
  }
})

test('a product picked from the search comes into view', async ({ page }) => {
  await collection(page, long)
  const last = (await rows(page).last().locator('.name').textContent())!
  await openScan(page)
  await field(page, 'Name or barcode').fill(last)
  await dialog(page)
    .getByRole('button', { name: new RegExp('^' + last.replace(/[^\w ]/g, '.')) })
    .first()
    .click()
  await expect(activeRow(page).locator('.name')).toHaveText(last)
  await settled(page)
  await expectUncovered(activeRow(page).locator('.name'))
})

test('a deleted product far down the list comes back into view', async ({ page }) => {
  await collection(page, long)
  await select(rows(page).last())
  const name = (await activeRow(page).locator('.name').textContent())!
  await openProduct(page)
  await button(page, 'Delete').click()
  await page.locator('.rank-list').evaluate((el) => el.scrollTo(0, 0))
  await button(page, 'Undo').click()
  await expect(activeRow(page).locator('.name')).toHaveText(name)
  await settled(page)
  await expectUncovered(activeRow(page).locator('.name'))
})

test('packs from the former one-day trip join the list once, without a price date', async ({ page }) => {
  const [mine, pack] = backup(['p02', 'p03']).products
  await page.goto('/')
  await restore(page, { ...backup(['p02']), products: [mine] })
  const item = { p: { ...pack, starterId: null, priceConfirmedAt: null } }
  await page.evaluate(
    ([item, id]) => {
      localStorage.setItem(
        'proteinz.trip',
        JSON.stringify({ updated: Date.now(), items: [item], fallback: id }),
      )
      localStorage.setItem('proteinz.tripProduct', String(id))
    },
    [item, pack.id],
  )
  await page.reload()
  await expect(rows(page).locator('.name')).toHaveText([arla, cremige])
  await expect(activeRow(page).locator('.name')).toHaveText(cremige)
  expect((await stored(page)).products).toMatchObject([
    { id: mine.id },
    { id: pack.id, priceConfirmedAt: null },
  ])
  expect(await page.evaluate(() => localStorage.getItem('proteinz.trip'))).toBeNull()
  await row(page, arla).click()
  await page.reload()
  await expect(rows(page)).toHaveCount(2)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
})

test('two shops, one after the other, stay on one list', async ({ page }) => {
  await comparison(page)
  await addPack(page, '45', '119')
  await expect(rows(page)).toHaveCount(5)
  await page.reload()
  await expect(rows(page)).toHaveCount(5)
  await expect(row(page, ja).locator('.shelf')).toHaveText('€1.29 · 500 g')
  await expect(dock(page)).toContainText('Pack 1')
})
