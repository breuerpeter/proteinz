import { expect, test } from '@playwright/test'
import { activeRow, dock, fillLabel, finishPrice, openLabel } from './labels'
import { button, dialog, field, settled } from './navigation'

test.beforeEach(async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (route) => route.fulfill({ status: 503 }))
  await page.goto('/')
})

test('each basis asks for only what it needs, and a price can follow later', async ({ page }) => {
  await openLabel(page)
  const next = button(page, 'Next: price')
  await expect(button(page, 'Per 100 g')).toHaveAttribute('aria-pressed', 'true')
  await expect(field(page, 'Pack weight')).toBeVisible()
  await expect(next).toBeDisabled()
  await button(page, 'Per serving').click()
  await expect(field(page, 'Pack weight')).toHaveCount(0)
  await expect(field(page, 'Servings in pack')).toBeVisible()
  await button(page, 'Per pack').click()
  await expect(dialog(page).getByRole('textbox')).toHaveCount(1)
  await field(page, 'Protein, g').fill('20')
  await next.click()
  await expect(dialog(page)).toContainText('20 g protein')
  await button(page, 'Skip price').click()
  await expect(activeRow(page).locator('.shelf')).toHaveText('No price · 20 g protein')
  await dock(page).click()
  await finishPrice(page, '120')
  await expect(activeRow(page).locator('.amount')).toHaveText('€1.50')
  await expect(page.locator('.dock-facts')).not.toContainText('kcal')
})

test('a serving count can be a decimal, and an error never moves the fields', async ({ page }) => {
  await openLabel(page)
  await fillLabel(page, 'Per serving', '8', '2,5')
  await settled(page)
  const places = () =>
    dialog(page)
      .locator('input, .big')
      .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON()))
  const before = await places()
  const count = field(page, 'Servings in pack')
  await count.fill('0')
  await expect(count).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('alert')).toHaveText('Check the number of servings.')
  await expect(button(page, 'Next: price')).toBeDisabled()
  expect(await places()).toEqual(before)
  await count.fill('2,5')
  await count.press('Enter')
  await finishPrice(page, '120')
  await expect(activeRow(page).locator('.amount')).toHaveText('€1.50')
})

for (const [unit, amount, cost] of [
  ['g', '50', '€1.50'],
  ['kg', '0,05', '€1.50'],
  ['oz', '2', '€1.32'],
  ['lb', '0.125', '€1.32'],
]) {
  test('per 100 g accepts a pack weight in ' + unit, async ({ page }) => {
    await openLabel(page)
    await field(page, 'Weight unit').selectOption(unit)
    await fillLabel(page, 'Per 100 g', '40', amount)
    await button(page, 'Next: price').click()
    await finishPrice(page, '120')
    // 2 oz = 1/8 lb = 56.69904625 g. At 40% protein 25 g costs €1.3228.
    await expect(activeRow(page).locator('.amount')).toHaveText(cost)
  })
}

test('protein above the possible amount is rejected per 100 g only', async ({ page }) => {
  await openLabel(page)
  await fillLabel(page, 'Per 100 g', '101', '50')
  await expect(page.getByRole('alert')).toHaveText('Enter up to 100 g protein, above zero.')
  await expect(button(page, 'Next: price')).toBeDisabled()
  await button(page, 'Per pack').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(button(page, 'Next: price')).toBeEnabled()
})

for (const [locale, code, digits, shelf, amount] of [
  ['en', 'JPY', '100', '¥100', '¥125'],
  ['es-AR', 'EUR', '120', '€1,20', '€1,50'],
]) {
  test.describe('a browser set to ' + locale, () => {
    test.use({ locale })
    test('asks for the currency before the first price', async ({ page }) => {
      await openLabel(page)
      await fillLabel(page, 'Per pack', '20')
      await button(page, 'Next: price').click()
      await expect(page.locator('.keys')).toHaveCount(0)
      await page.keyboard.type('5')
      await field(page, 'Currency').selectOption(code)
      await expect(page.locator('.till')).toHaveText(/0$/)
      await finishPrice(page, digits)
      await expect(activeRow(page).locator('.shelf')).toHaveText(shelf + ' · 20 g protein')
      await expect(activeRow(page).locator('.amount')).toHaveText(amount)
    })
    test('allows a pack without a price or a currency', async ({ page }) => {
      await openLabel(page)
      await fillLabel(page, 'Per pack', '20')
      await button(page, 'Next: price').click()
      await button(page, 'Skip price').click()
      await expect(activeRow(page).locator('.shelf')).toContainText('No price')
      await dock(page).click()
      await expect(field(page, 'Currency')).toBeVisible()
    })
  })
}
