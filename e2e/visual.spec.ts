import { activeRow, enterPack, shelfInput } from './labels'
import { test, expect, type Page } from '@playwright/test'
import { join } from 'node:path'

const sizes = [
  [320, 740],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1440, 1050],
]
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
for (const colorScheme of ['light', 'dark'] as const) {
  test('inspect all widths in ' + colorScheme, async ({ page, context }, info) => {
    test.setTimeout(110000)
    await page.emulateMedia({ colorScheme })
    await page.goto('/')
    await expect(page.getByTitle('Ready offline', { exact: true })).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    async function review(name: string, selector?: string) {
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height })
        await page.evaluate((sel) => {
          window.scrollTo(0, 0)
          if (sel) document.querySelector(sel)?.scrollIntoView({ block: 'center' })
        }, selector)
        const overflow = await page.evaluate(() => document.body.scrollWidth - innerWidth)
        expect.soft(overflow, name + ' ' + width).toBeLessThanOrEqual(0)
        if (name === 'comparison' && width === 390) {
          const box = await activeRow(page).boundingBox()
          expect(box!.y + box!.height).toBeLessThan(height - 66)
        }
        await page.screenshot({
          animations: 'disabled',
          path: join(
            process.env.SCREENSHOTS ?? info.outputDir,
            [colorScheme, width, name].join('-') + '.png',
          ),
        })
      }
    }
    await review('launch')
    await enterPack(page, 'Arla Der Cremige', '1.99', 'Save product')
    await review('solo')
    await enterPack(page, 'ja! Skyr Natur', '1.29', 'Save product')
    await button(page, 'Make preferred').click()
    await expect(button(page, 'Unset preferred')).toBeVisible()
    await enterPack(page, 'Speisequark', '1.19', 'Save product')
    await enterPack(page)
    await review('entry')
    await button(page, 'Edit label').click()
    await shelfInput(page).fill('1.10')
    await review('edit')
    await button(page, 'Use label').click()
    await review('comparison')
    await activeRow(page).click()
    await review('details')
    await button(page, 'Close').click()
    await page.locator('.ranked').filter({ hasText: 'ja! Skyr Natur' }).click()
    await review('switched-comparison')
    await button(page, 'Settings').click()
    await review('settings')
    await button(page, 'Close').click()
    await page.getByRole('slider').press('PageUp')
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('35 g protein')
    await context.setOffline(true)
    await page.reload()
    await expect(page.getByTitle('Ready offline')).toBeVisible()
    await review('offline')
  })
}
