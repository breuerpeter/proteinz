import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  activeRow,
  addPack,
  arla,
  collection,
  comparison,
  failNextWrite,
  finishPrice,
  ja,
  limit,
  openMore,
  openProduct,
  priceTile,
  quark,
  row,
  rows,
  save,
} from './labels'
import { button, dialog, expectUncovered, exportBackup, field, prompts, settled } from './navigation'
import { another, linkTo, receive, waiting } from './shared-link'

async function open(page: Page) {
  await collection(page, ['p02'], { prices: { p02: 110 } })
  await openProduct(page)
}

test('a short phone shows the price, pack and label before any scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await open(page)
  await settled(page)
  expect(await dialog(page).evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(320)
  await expectUncovered(priceTile(page))
  for (const name of ['Pack weight (g)', 'Name', 'Category', 'Protein (g)'])
    await expectUncovered(field(page, name))
  await expect(dialog(page).locator('.result')).toHaveText('€0.56for 25 g protein143kcal–best value up to')
  await expect(button(page, 'Save')).toHaveCount(0)
  await field(page, 'Protein (g)').fill('10')
  await expectUncovered(button(page, 'Save'))
  await expect(dialog(page).locator('.result dd').first()).toHaveText('€0.61')
  await expect(activeRow(page).locator('.amount')).toHaveText('€0.56')
  await save(page)
  await expect(activeRow(page).locator('.amount')).toHaveText('€0.61')
})

test('the sheet uses the limit of the category in view, unless the product belongs elsewhere', async ({
  page,
}) => {
  await comparison(page)
  await field(page, 'Category').selectOption({ label: 'Skyr' })
  await expect(limit(page)).toHaveText('Best value up to €1.20')
  await openProduct(page)
  const max = dialog(page).locator('.result dd').last()
  await expect(max).toHaveText('€1.20')
  await dialog(page).getByLabel('Category', { exact: true }).selectOption({ label: 'Low-fat quark' })
  await expect(max).toHaveText('€0.99')
})

test('Save names the first problem, opens its section and changes nothing until it is solved', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 700 })
  await open(page)
  await openMore(page)
  const salt = field(page, 'Salt (g)')
  await salt.fill('110')
  await expect(salt).toHaveAttribute('aria-invalid', 'true')
  // The Save bar arrives with the same keystroke and must not hide the message.
  const box = async (item: Locator) => (await item.boundingBox())!
  await expect
    .poll(async () => {
      const { y, height } = await box(page.getByRole('alert'))
      return (await box(page.locator('.sheet-foot'))).y - y - height
    })
    .toBeGreaterThanOrEqual(0)
  await dialog(page).locator('summary').click()
  await expect(salt).toBeHidden()
  await button(page, 'Save').click()
  await expect(salt).toBeFocused()
  await expectUncovered(salt)
  await expect(page.getByRole('alert')).toHaveText('Use 0–100.')
  await salt.fill('<0,01')
  await field(page, 'Name').fill('  ')
  await button(page, 'Save').click()
  await expect(field(page, 'Name')).toBeFocused()
  await expectUncovered(field(page, 'Name'))
  await expect(page.getByRole('alert')).toHaveText('Enter a name.')
  await field(page, 'Name').fill('Skyr')
  await field(page, 'Pack weight (g)').fill('0')
  await button(page, 'Save').click()
  await expect(field(page, 'Pack weight (g)')).toBeFocused()
  await field(page, 'Pack weight (g)').fill('4')
  await field(page, 'Protein (g)').fill('101')
  await expect(page.getByRole('alert').last()).toBeVisible()
  await button(page, 'Save').click()
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await field(page, 'Protein (g)').fill('11')
  await field(page, 'Pack weight (g)').fill('450')
  await save(page)
  await expect(activeRow(page).locator('.name')).toHaveText('Skyr')
})

test('zero, a missing value, an upper bound and notes survive a save', async ({ page }) => {
  await open(page)
  await openMore(page)
  await field(page, 'Notes').fill('Keep chilled')
  await expectUncovered(field(page, 'Notes'))
  await field(page, 'Fiber (g)').fill('0')
  await field(page, 'Salt (g)').fill('<0,01')
  await field(page, 'Weight basis').selectOption('drained')
  await save(page)
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.10 · 450 g drained')
  await openProduct(page)
  await openMore(page)
  await expect(field(page, 'Notes')).toHaveValue('Keep chilled')
  await expect(field(page, 'Fiber (g)')).toHaveValue('0')
  await expect(field(page, 'Fat (g)')).toHaveValue('')
  await expect(field(page, 'Salt (g)')).toHaveValue('<0.01')
})

test('closing drops label edits without a prompt, and Undo brings them back', async ({ page }) => {
  await open(page)
  const messages = prompts(page)
  await field(page, 'Name').fill('Revised')
  await field(page, 'Protein (g)').fill('12')
  await page.keyboard.press('Escape')
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect(page.locator('.toast')).toContainText('Changes discarded')
  await button(page, 'Undo').click()
  await expect(field(page, 'Name')).toHaveValue('Revised')
  await expect(field(page, 'Protein (g)')).toHaveValue('12')
  await save(page)
  await expect(activeRow(page).locator('.name')).toHaveText('Revised')
  await openProduct(page)
  await field(page, 'Name').fill('Again')
  await field(page, 'Name').fill('Revised')
  await expect(button(page, 'Save')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('.toast')).toHaveCount(0)
  expect(messages).toEqual([])
})

test('a price is stored at once, and open label edits continue on top of it', async ({ page }) => {
  await open(page)
  await field(page, 'Name').fill('My Skyr')
  await priceTile(page).click()
  await page.keyboard.type('99')
  await button(page, 'Done').click()
  await expect(field(page, 'Name')).toHaveValue('My Skyr')
  await expect(priceTile(page)).toContainText('€0.99')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€0.99 · 450 g')
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await save(page)
  await expect(activeRow(page).locator('.name')).toHaveText('My Skyr')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€0.99 · 450 g')
})

test('implausible energy is questioned once and can still be saved', async ({ page }) => {
  await open(page)
  await field(page, 'Energy (kcal)').fill('20')
  await button(page, 'Save').click()
  await expect(page.getByRole('alert')).toContainText('20 kcal is low for 11 g protein')
  await expect(activeRow(page)).toHaveCount(1)
  await button(page, 'Save anyway').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator('.dock-facts')).toHaveText('45 kcal · 227 g to eat')
  await openProduct(page)
  await field(page, 'Name').fill('Diet Skyr')
  await save(page)
})

test('Delete removes the stored product, and Undo restores it without the open edits', async ({ page }) => {
  await collection(page, ['p01', 'p02'], { starred: ['p02'] })
  const messages = prompts(page)
  await openProduct(page)
  await field(page, 'Name').fill('Half an edit')
  await button(page, 'Delete').click()
  await expect(rows(page).locator('.name')).toHaveText([ja])
  await button(page, 'Undo').click()
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect(activeRow(page)).toHaveAttribute('data-starred')
  expect(messages).toEqual([])
})

test('New creates a category beside the select and stores it only with the product', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await comparison(page)
  await openProduct(page)
  const category = dialog(page).getByLabel('Category', { exact: true })
  const name = field(page, 'Category name')
  await button(page, 'New').click()
  await expect(name).toBeFocused()
  await expect(category).toHaveCount(0)
  await expect(name).not.toHaveAttribute('aria-invalid', 'true')
  await name.fill('Never stored')
  await field(page, 'Name').fill('My Skyr')
  await button(page, 'Cancel').click()
  await expect(category).toHaveValue('0')
  await expect(category).not.toContainText('Never stored')
  await expect(field(page, 'Name')).toHaveValue('My Skyr')
  await button(page, 'New').click()
  await button(page, 'Save').click()
  await expect(name).toBeFocused()
  await expect(page.getByRole('alert')).toHaveText('Enter a category name.')
  await name.fill('  Thick yogurt ')
  await button(page, 'Close').click()
  expect((await exportBackup(page)).categories).toHaveLength(14)
  await button(page, 'Undo').click()
  await openMore(page)
  await expect(dialog(page)).toContainText('Protein qualityUnknown')
  await save(page)
  await field(page, 'Category').selectOption({ label: 'Thick yogurt' })
  await expect(rows(page).locator('.name')).toHaveText(['My Skyr'])
  const { categories, products } = await exportBackup(page)
  expect(categories.at(-1)).toMatchObject({ name: 'Thick yogurt', diaas: null })
  expect(products.at(-1)).toMatchObject({ category: categories.at(-1)!.id, diaas: null })
})

test('a move to another category keeps the star, the price and the reference', async ({ page }) => {
  await comparison(page)
  await row(page, ja).click()
  await field(page, 'Category').selectOption({ label: 'Skyr' })
  const before = (await exportBackup(page)).products.find((p) => p.name === ja)!
  await openProduct(page)
  await dialog(page).getByLabel('Category', { exact: true }).selectOption({ label: 'Low-fat quark' })
  await openMore(page)
  await expect(dialog(page)).toContainText(/Protein quality\w+, estimated from Low-fat quark/)
  await save(page)
  // The product left the category in view, so the whole list returns.
  await expect(rows(page)).toHaveCount(4)
  await expect(activeRow(page).locator('.name')).toHaveText(ja)
  await expect(activeRow(page)).toHaveAttribute('data-starred')
  expect((await exportBackup(page)).products.find((p) => p.name === ja)).toMatchObject({
    id: before.id,
    category: 1,
    priceCents: 129,
    priceConfirmedAt: before.priceConfirmedAt,
  })
  await field(page, 'Category').selectOption({ label: 'Low-fat quark' })
  await expect(rows(page).locator('.name')).toHaveText([quark, ja])
})

test('a typed pack becomes a full product, and its copy for another size starts clean', async ({ page }) => {
  await page.goto('/')
  await addPack(page, '25', '125')
  await openProduct(page)
  await button(page, 'New').click()
  await field(page, 'Category name').fill('Protein snacks')
  await field(page, 'Name').fill('Protein snack')
  await field(page, 'Pack weight (g)').fill('100')
  await openMore(page)
  await field(page, 'Barcode').fill('96385074')
  await field(page, 'Notes').fill('Crunchy')
  await save(page)
  const [single] = (await exportBackup(page)).products
  await openProduct(page)
  await button(page, 'Copy for another size').click()
  await expect(button(page, 'Copy for another size')).toHaveCount(0)
  await field(page, 'Pack weight (g)').fill('300')
  await button(page, 'Next: price').click()
  await expect(field(page, 'Servings in pack')).toBeFocused()
  await field(page, 'Servings in pack').fill('3')
  await button(page, 'Next: price').click()
  await finishPrice(page, '350')
  const { products, categories } = await exportBackup(page)
  expect(products[0]).toEqual(single)
  expect(products[1]).toMatchObject({
    name: 'Protein snack',
    barcode: '',
    grams: 300,
    servings: 3,
    priceCents: 350,
    category: categories.at(-1)!.id,
    notes: 'Crunchy',
  })
  // 3.50 ÷ 75 g × 25 g
  await expect(activeRow(page).locator('.amount')).toHaveText('€1.17')
  await expect(rows(page)).toHaveCount(2)
})

test('a very long name fits every screen at 320 px', async ({ page }) => {
  const name = 'ÜberlangePackungsbezeichnung'.repeat(12)
  await page.setViewportSize({ width: 320, height: 560 })
  await collection(page, ['p01', 'p02'], { patch: { p02: { name } } })
  const overflow = () => page.evaluate(() => document.body.scrollWidth - innerWidth)
  expect(await overflow()).toBe(0)
  await openProduct(page)
  expect(await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await expect(field(page, 'Name')).toHaveValue(name)
  await priceTile(page).click()
  expect(await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await expectUncovered(button(page, '1'))
  await expectUncovered(button(page, '0'))
  await expectUncovered(button(page, 'Done'))
})

test('a failed share or save shows its reason from the end of a long sheet', async ({ page, context }) => {
  await page.addInitScript(() => {
    navigator.share = () => Promise.reject(new DOMException('Not shared', 'NotAllowedError'))
  })
  await open(page)
  await openMore(page)
  const alert = page.getByRole('alert')
  await button(page, 'Share').click()
  await expect(alert).toHaveText('Could not share. Try again.')
  await expectUncovered(alert)
  await field(page, 'Notes').fill('Lower shelf')
  await receive(page, linkTo(another('Bar')))
  await failNextWrite(page)
  await button(page, 'Save').click()
  await expect(alert).toContainText('Storage full')
  await expectUncovered(alert)
  await expectUncovered(waiting(page))

  const other = await context.newPage()
  await other.goto('/')
  await openProduct(other)
  await field(other, 'Name').fill('Their Skyr')
  await save(other)
  await field(page, 'Notes').fill('Top shelf')
  await button(page, 'Save').click()
  await expect(alert).toContainText('This product changed in another tab.')
  await expectUncovered(alert)
})

for (const link of [false, true])
  test(
    'tabbing in both directions keeps each field clear of the header and Save' +
      (link ? ', and of a waiting link' : ''),
    async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 })
      await open(page)
      await openMore(page)
      await field(page, 'Energy (kcal)').fill('64')
      if (link) {
        await receive(page, linkTo(another('Bar')))
        await expect(waiting(page)).toBeVisible()
      }
      const labels = [
        'Fat (g)',
        'Saturated fat (g)',
        'Carbohydrate (g)',
        'Sugars (g)',
        'Fiber (g)',
        'Salt (g)',
        'Weight basis',
        'Barcode',
        'Brand',
        'Retailer',
        'Source link',
        'Notes',
      ]
      await field(page, labels[0]).focus()
      for (const [key, order] of [
        ['Tab', labels],
        ['Shift+Tab', [...labels].reverse()],
      ] as const) {
        for (const name of order.slice(1)) {
          await page.keyboard.press(key)
          await expect(field(page, name)).toBeFocused()
          await expectUncovered(field(page, name))
        }
      }
    },
  )

test('a focused field stays in view when the keyboard opens', async ({ page }) => {
  await open(page)
  await settled(page)
  const protein = field(page, 'Protein (g)')
  await protein.focus()
  await page.setViewportSize({ width: 390, height: 425 })
  await expect(protein).toBeFocused()
  await expectUncovered(protein)
  const { y } = (await protein.boundingBox())!
  await protein.press('End')
  await protein.press('Backspace')
  expect((await protein.boundingBox())!.y).toBe(y)
})
