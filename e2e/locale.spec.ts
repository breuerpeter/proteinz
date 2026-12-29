import { expect, test } from '@playwright/test'
import { activeRow, addPack } from './labels'
import { button, dialog, field } from './navigation'

test.beforeEach(async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (route) => route.fulfill({ status: 503 }))
  await page.goto('/')
})

for (const [locale, currency, digits, price] of [
  ['de-CH', 'CHF', '350', 'CHF 3.50'],
  ['fr-CA', 'CAD', '350', 'CAD 3,50'],
  ['en-NZ', 'NZD', '350', 'NZD 3.50'],
  ['ja-JP', 'JPY', '350', '¥350'],
]) {
  test.describe(locale, () => {
    test.use({ locale })
    test('a pack uses the regional currency and number format', async ({ page }) => {
      await button(page, 'Settings').click()
      await expect(field(page, 'Currency')).toHaveValue(currency)
      await button(page, 'Close').click()
      await addPack(page, '25', digits)
      await expect(activeRow(page).locator('.shelf')).toHaveText(price + ' · 25 g protein')
      await expect(activeRow(page).locator('.amount')).toHaveText(price)
    })
  })
}

for (const locale of ['en', 'es-AR']) {
  test.describe(locale, () => {
    test.use({ locale })
    test('an unresolved currency can be set in Settings and changed later', async ({ page }) => {
      await button(page, 'Settings').click()
      const currency = dialog(page).getByRole('combobox', { name: 'Currency' })
      await expect(currency).toHaveValue('')
      for (const code of ['EUR', 'GBP']) {
        await currency.selectOption(code)
        await button(page, 'Close').click()
        await page.reload()
        await button(page, 'Settings').click()
        await expect(currency).toHaveValue(code)
      }
    })
  })
}
