import { activeRow, enterPack, shelfInput as price, setPrice } from './labels'
import { test, expect, type Page } from '@playwright/test'
import { expectEmptyFooter, expectSoloFooter, expectUncovered } from './navigation'

const action = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const row = (page: Page, name: string) => page.locator('.ranked').filter({ hasText: name })
async function saveSample(page: Page) {
  await page.goto('/')
  await enterPack(page, 'Arla Skyr Natur', '1.10', 'Save product')
}
async function savePair(page: Page) {
  await saveSample(page)
  await enterPack(page, 'ja! Skyr Natur', '1.29', 'Save product')
}

test('one edit saves name and price, updates comparisons and leaves favorites independent', async ({
  page,
}) => {
  await savePair(page)
  const current = activeRow(page)
  const other = row(page, 'Arla Skyr Natur')
  await expect(
    page.getByRole('button', { name: /Done|Reset price|Update saved price|My Products/ }),
  ).toHaveCount(0)
  await expect(page.locator('.dial button')).toHaveAccessibleName('Settings')
  await expect(other.locator('.delta')).toHaveText('−€0.05')
  const prompts: string[] = []
  page.on('dialog', (d) => {
    prompts.push(d.message())
    void d.dismiss()
  })
  await action(page, 'Edit label').click()
  await price(page).fill('0.78')
  await page.getByLabel('Name', { exact: true }).fill('My skyr')
  await action(page, 'Save changes').click()
  await expect(current.locator('.shelf')).toHaveText('€0.78')
  await expect(current.locator('.name')).toHaveText('My skyr')
  await expect(other.locator('.delta')).toHaveText('+€0.19')
  await action(page, 'Make preferred').click()
  await expect(action(page, 'Unset preferred')).toBeVisible()
  expect(prompts).toEqual([])
  await page.reload()
  await expect(current.locator('.shelf')).toHaveText('€0.78')
  await expect(current.locator('.name')).toHaveText('My skyr')
  await expect(action(page, 'Unset preferred')).toBeVisible()
})

test('one click after typing a whole price saves or cancels even while formatting on blur', async ({
  page,
}) => {
  await page.goto('/')
  await enterPack(page)
  await setPrice(page, '2', 'Save product')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€2.00')
  await action(page, 'Edit label').click()
  await price(page).fill('3')
  await action(page, 'Close').click()
  await expect(activeRow(page).locator('.shelf')).toHaveText('€2.00')
  await setPrice(page, '4', 'Save changes')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€4.00')
})

test('exact ties and sub-cent differences affect cost badges and ranks but never the break-even price', async ({
  page,
}) => {
  await savePair(page)
  const arla = row(page, 'Arla Skyr Natur')
  for (const [amount, gap, rank] of [
    ['1.18', '−€0.01', '1'],
    ['1.19', 'Same', '1'],
    ['1.20', 'Same', '1'],
    ['1.21', 'Same', '1'],
    ['1.22', 'Same', '1'],
    ['1.23', '+€0.01', '2'],
  ]) {
    await arla.click()
    await setPrice(page, amount, 'Save changes')
    await row(page, 'ja! Skyr Natur').click()
    await expect(arla.locator('.delta')).toHaveText(gap)
    await expect(arla.locator('.rank-number')).toHaveText(rank)
    await expect(arla.locator('.difference')).toHaveText('−10')
    await expect(arla.locator('.pack')).toHaveText('Pay up to €1.20')
  }
  await arla.click()
  await setPrice(page, '1.19', 'Save changes')
  await row(page, 'ja! Skyr Natur').click()
  await expect(arla.locator('.delta')).toHaveText('Same')
  const ruler = page.getByRole('slider', { name: 'Grams of protein' })
  for (const key of ['PageUp', 'PageUp', ...Array(5).fill('ArrowRight')]) await ruler.press(key)
  await expect(arla.locator('.delta')).toHaveText('−€0.01')
  await expect(arla.locator('.pack')).toHaveText('Pay up to €1.20')
})

test('cancelled category change preserves rank scope, selection and prices', async ({ page }) => {
  await savePair(page)
  await action(page, 'Edit label').click()
  await page.getByLabel('Category', { exact: true }).selectOption('1')
  await price(page).fill('1.50')
  await action(page, 'Close').click()
  await expect(page.getByRole('group', { name: 'Ranking scope' })).toHaveCount(0)
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.29')
  await expect(row(page, 'Arla Skyr Natur').locator('.delta')).toHaveText('−€0.05')
})
test('copying a size drops the identity and keeps per-100 g corrections', async ({ page }) => {
  await saveSample(page)
  await action(page, 'Edit label').click()
  await page.getByLabel('DIAAS', { exact: true }).fill('123')
  await page.getByLabel('Barcode', { exact: true }).fill('96385074')
  await action(page, 'Save changes').click()
  await action(page, 'Add product').click()
  await action(page, 'Scan barcode').click()
  await action(page, 'Copy for another size').click()
  const weight = page.getByLabel('Usable grams')
  await expect(weight).toBeFocused()
  await expect(weight).toHaveValue('')
  await expect(weight).toHaveAttribute('placeholder', /450/)
  await expect(price(page)).toHaveValue('')
  await price(page).fill('2.20')
  await expect(action(page, 'Save product')).toBeDisabled()
  await weight.fill('450')
  await expect(action(page, 'Save product')).toBeDisabled()
  await page.getByLabel('Barcode', { exact: true }).fill('96385074')
  await action(page, 'New variant without the old barcode').click()
  await expect(weight).toHaveValue('')
  await weight.fill('450')
  await price(page).fill('2.20')
  await expect(action(page, 'Save product')).toBeDisabled()
  await weight.fill('900')
  await expect(action(page, 'Save product')).toBeEnabled()
  await expect(page.getByLabel('DIAAS', { exact: true })).toHaveValue('123')
  await action(page, 'Save product').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.ranked')).toHaveCount(2)
  await expect(page.locator('.ranked').filter({ hasText: '450 g' })).toContainText('€1.10')
  await expect(page.locator('.ranked').filter({ hasText: '900 g' })).toContainText('€2.20')
})

test('deleting the active item never turns it into a new unsaved product', async ({ page }) => {
  await saveSample(page)
  await expectSoloFooter(page)
  await action(page, 'Edit label').click()
  page.once('dialog', (d) => d.accept())
  await action(page, 'Delete product').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expectEmptyFooter(page)
  await expect(page.getByText('Example', { exact: true })).toBeVisible()
  await expect(action(page, 'Save product')).toHaveCount(0)
})

test('delete from Edit targets the saved product and keeps an edited label on dismissal', async ({
  page,
}) => {
  await saveSample(page)
  await action(page, 'Edit label').click()
  const editor = page.getByRole('dialog', { name: 'Edit label' })
  await expect(editor.getByRole('button', { name: 'Cancel' })).toHaveCount(0)
  const name = editor.getByLabel('Name', { exact: true })
  await name.fill('Unsaved rename')
  const remove = action(page, 'Delete product')
  const save = action(page, 'Save changes')
  await remove.scrollIntoViewIfNeeded()
  const right = (await remove.boundingBox())!
  const left = (await save.boundingBox())!
  expect(right.width).toBeGreaterThanOrEqual(44)
  expect(right.height).toBeGreaterThanOrEqual(44)
  expect(right.x).toBeGreaterThanOrEqual(left.x + left.width)
  expect(Math.abs(right.y - left.y)).toBeLessThan(4)
  page.once('dialog', (dialog) => {
    expect(dialog.message()).toContain('Delete Arla Skyr Natur')
    return dialog.dismiss()
  })
  await remove.click()
  await expect(name).toHaveValue('Unsaved rename')
  await action(page, 'Close').click()
  await expect(activeRow(page).locator('.name')).toHaveText('Arla Skyr Natur')
  await action(page, 'Edit label').click()
  page.once('dialog', (d) => d.accept())
  await remove.click()
  await expect(editor).toHaveCount(0)
  await expect(page.getByText('Example', { exact: true })).toBeVisible()
  await page.reload()
  await expectEmptyFooter(page)
})

test('declining to discard a manual entry retains the in-progress label and previous comparison', async ({
  page,
}) => {
  await savePair(page)
  await action(page, 'Add product').click()
  await action(page, 'Enter manually').click()
  await action(page, 'Full label').click()
  await page.getByLabel('Name', { exact: true }).fill('New skyr')
  page.once('dialog', (d) => d.dismiss())
  await action(page, 'Close').click()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('New skyr')
  page.once('dialog', (d) => d.accept())
  await action(page, 'Close').click()
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.29')
  await expect(row(page, 'Arla Skyr Natur').locator('.delta')).toHaveText('−€0.05')
})

test('Add never offers to copy an unrelated saved pack while trying another product', async ({ page }) => {
  await saveSample(page)
  await enterPack(page, 'ja! Skyr Natur', '1.29')
  await action(page, 'Add product').click()
  await action(page, 'Scan barcode').click()
  await expect(action(page, 'Copy for another size')).toHaveCount(0)
  await action(page, 'Close').click()
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.29')
})

test.describe('touch price entry', () => {
  test.use({ hasTouch: true, isMobile: true })
  test('switching products and opening Edit leave the keypad closed until the price is tapped', async ({
    page,
  }) => {
    await savePair(page)
    await page.evaluate(() => {
      document.addEventListener('focusin', (event) => {
        if (event.target instanceof HTMLInputElement) document.body.dataset.keyboard = 'yes'
      })
    })
    const arla = row(page, 'Arla Skyr Natur')
    await expectUncovered(arla)
    await arla.tap()
    await expect(arla).toHaveAttribute('aria-current', 'true')
    await page.getByRole('slider', { name: 'Grams of protein' }).tap({ position: { x: 90, y: 30 } })
    await expect(price(page)).toHaveCount(0)
    await action(page, 'Edit label').tap()
    await expectUncovered(price(page))
    expect(await page.locator('body').getAttribute('data-keyboard')).toBeNull()
    await price(page).tap()
    await expect(price(page)).toBeFocused()
    await page.keyboard.type('0.78')
    await expect(price(page)).toHaveValue('0.78')
    await price(page).tap({ position: { x: 8, y: 25 } })
    const caret = await price(page).evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])
    expect(caret[0]).toBe(caret[1])
    await action(page, 'Save changes').tap()
    await expect(arla.locator('.shelf')).toHaveText('€0.78')
    await expect(price(page)).toHaveCount(0)
  })
})
