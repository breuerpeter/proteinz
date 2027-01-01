import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { camera } from './camera'
import {
  addPack,
  collection,
  drag,
  ja,
  openLabel,
  openMore,
  openProduct,
  openScan,
  priceTile,
  quark,
  row,
} from './labels'
import { button, expectReady, field, wheel, settled } from './navigation'

for (const colorScheme of ['light', 'dark'] as const) {
  for (const [width, height] of [
    [320, 740],
    [390, 844],
    [430, 932],
    [768, 1024],
    [1440, 1050],
  ]) {
    test(`every screen at ${width} px in ${colorScheme}`, async ({ page, context }, info) => {
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme })
      await page.goto('/')
      await expectReady(page)
      async function review(name: string) {
        await settled(page)
        const overflow = await page.evaluate(() => document.body.scrollWidth - innerWidth)
        expect.soft(overflow, name).toBeLessThanOrEqual(0)
        await page.screenshot({
          animations: 'disabled',
          path: join(
            process.env.SCREENSHOTS ?? info.outputDir,
            [colorScheme, width, name].join('-') + '.png',
          ),
        })
      }
      await review('1-first')
      await openLabel(page)
      await review('2-label')
      await button(page, 'Close').click()
      await addPack(page, '50', '300')
      await review('3-solo')
      await collection(page, ['p01', 'p03', 'p04', 'p05', 'p02'], { prices: { p02: 110 } })
      for (const name of [ja, quark]) await drag(row(page, name), 100)
      await expect(page.locator('.flash, .spark')).toHaveCount(0)
      await review('4-list')
      await openProduct(page)
      await review('5-product')
      await openMore(page)
      await review('6-more')
      await priceTile(page).click()
      await review('7-keypad')
      await button(page, 'Back').click()
      await button(page, 'Close').click()
      await openScan(page)
      await field(page, 'Name or barcode').fill('skyr')
      await review('8-search')
      await button(page, 'Close').click()
      await button(page, 'Settings').click()
      await review('9-settings')
      await page.route('**/api/off/product', (route) => route.fulfill({ json: { product: null } }))
      await camera(page, '', ['3017620422003'])
      await page.reload()
      await button(page, 'Scan a pack').click()
      await expect(button(page, 'Yes')).toBeVisible()
      await review('10-check')
      await button(page, 'Close').click()
      await wheel(page).press('End')
      await context.setOffline(true)
      await page.reload()
      await expect(button(page, 'Offline')).toBeVisible()
      await review('11-offline')
    })
  }
}
