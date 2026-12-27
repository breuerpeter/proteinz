import { activeRow, enterPack, shelfInput } from './labels'
import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (route) => route.fulfill({ status: 503 }))
  await page.goto('/')
})

for (const [locale, currency, entry, formatted] of [
  ['de-CH', 'CHF', '3,5', '3.50'],
  ['fr-CA', 'CAD', '3.5', '3,50'],
  ['en-NZ', 'NZD', '3,5', '3.50'],
  ['ja-JP', 'JPY', '350', '350'],
]) {
  test.describe(locale, () => {
    test.use({ locale })
    test('the sample, pack and editor use the regional currency and number format', async ({ page }) => {
      await page.getByRole('button', { name: 'Settings' }).click()
      await expect(page.getByRole('combobox', { name: 'Currency' })).toHaveValue(currency)
      await page.getByRole('button', { name: 'Close', exact: true }).click()

      const prefix = afterSymbol(currency)
      const bar = page.locator('.ranked').filter({ hasText: 'Protein bar' })
      await expect(bar.locator('.shelf')).toHaveText(
        new RegExp(prefix + (currency === 'JPY' ? '150' : '1[.,]50')),
      )
      await enterPack(page, 'Arla Skyr Natur', entry)
      await expect(activeRow(page).locator('.shelf')).toHaveText(
        new RegExp(prefix + formatted.replace('.', '\\.')),
      )
      await page.getByRole('button', { name: 'Edit label' }).click()
      await expect(shelfInput(page)).toHaveAccessibleName('Shelf price (' + currency + ')')
      await expect(shelfInput(page)).toHaveValue(formatted)
    })
  })
}

function afterSymbol(currency: string) {
  return currency === 'JPY' ? '¥' : currency + '\\s'
}

for (const locale of ['en', 'es-AR']) {
  test.describe(locale, () => {
    test.use({ locale })
    test('an unresolved currency can be explicitly set to EUR and changed later', async ({ page }) => {
      const settings = page.getByRole('button', { name: 'Settings', exact: true })
      const close = page.getByRole('button', { name: 'Close', exact: true })
      const currency = page.getByRole('dialog').getByRole('combobox', { name: 'Currency' })
      await settings.click()
      await expect(currency).toHaveValue('')
      for (const code of ['EUR', 'GBP']) {
        await currency.selectOption(code)
        await close.click()
        await expect(currency).toHaveCount(0)
        await page.reload()
        await settings.click()
        await expect(currency).toHaveValue(code)
      }
    })
  })
}
