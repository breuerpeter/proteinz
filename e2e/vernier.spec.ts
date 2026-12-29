import { test, expect } from '@playwright/test'
import { activeRow, addPack, comparison, ja, limit, row, rows, select } from './labels'
import { button, dialog, expectReady, expectSavedTarget, positions, ruler, settled } from './navigation'

test('the wordmark shares the target baseline and clears both controls offline', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await comparison(page)
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveAccessibleName('25 g protein')
  await context.setOffline(true)
  const offline = button(page, 'Offline')
  await expect(offline).toBeVisible()
  for (let i = 0; i < 3; i++) await ruler(page).press('ArrowLeft')
  await expect(heading).toHaveAccessibleName('22 g protein')
  const letters = heading.locator('.logotype path')
  await expect(letters.last()).toHaveAttribute('opacity', '0.55')
  const digits = heading.locator('.digits')
  const amount = (await digits.boundingBox())!
  const z = (await letters.last().boundingBox())!
  expect(amount.y + amount.height).toBeCloseTo(z.y + z.height, 0)
  await settled(page)
  const before = await positions(page)
  for (const [key, grams] of [
    ['Home', '1'],
    ['End', '100'],
  ]) {
    await ruler(page).press(key)
    await expect(heading).toHaveAccessibleName(grams + ' g protein')
    await expect(digits.locator('path')).toHaveCount(grams.length)
    await settled(page)
    expect(await positions(page)).toEqual(before)
  }
  const hundred = (await digits.boundingBox())!
  expect(hundred.x).toBeGreaterThanOrEqual(12)
  const wordmark = (await heading.locator('.logotype').boundingBox())!
  for (const control of [offline, button(page, 'Settings')]) {
    const { x, y, height } = (await control.boundingBox())!
    expect(hundred.x + hundred.width).toBeLessThanOrEqual(x)
    expect(y + height).toBeLessThanOrEqual(wordmark.y)
  }
})

test('the ruler changes portions but never a shelf price, a limit or the order', async ({ page }) => {
  await comparison(page)
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '25')
  await expect(activeRow(page).locator('.amount')).toHaveText('€0.56')
  await expect(row(page, ja).locator('.gap')).toHaveText('€0.05 more')
  await expect(limit(page)).toHaveText('Best value up to €0.99')
  await settled(page)
  const before = await positions(page)
  await ruler(page).press('ArrowRight')
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '26')
  // 1.10 × 26 ÷ 49.5
  await expect(activeRow(page).locator('.amount')).toHaveText('€0.58')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.10 · 450 g')
  await expect(limit(page)).toHaveText('Best value up to €0.99')
  await settled(page)
  expect(await positions(page)).toEqual(before)
})

test('each key counts across consecutive target saves', async ({ page }) => {
  await comparison(page)
  await ruler(page).focus()
  // The last Home starts at 1 g, then two ten-gram steps and four single grams yield 25.
  const keys = ['Home', 'End', 'Home', 'PageUp', 'PageUp', ...Array(4).fill('ArrowRight')]
  for (let round = 0; round < 10; round++) {
    for (const key of keys) await page.keyboard.press(key)
    await expect(ruler(page)).toHaveAttribute('aria-valuenow', '25')
  }
  await page.keyboard.press('PageUp')
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '35')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expectSavedTarget(page, 35)
  await page.reload()
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '35')
})

test('drag, tap, cancel and keyboard keep one centered ruler independent of prices', async ({ page }) => {
  await page.goto('/')
  await addPack(page, '50', '300')
  const cost = activeRow(page).locator('.amount')
  await settled(page)
  const box = (await ruler(page).boundingBox())!
  const center = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.click(center + box.width * 0.19, y)
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '30')
  await page.mouse.move(center, y)
  await page.mouse.down()
  await page.mouse.move(center - box.width * 0.38, y, { steps: 10 })
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '40')
  await expect(cost).toHaveText('€2.40')
  await ruler(page).dispatchEvent('pointercancel', { pointerId: 1 })
  await page.mouse.up()
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '30')
  await page.mouse.move(center, y)
  await page.mouse.down()
  await page.mouse.move(center + box.width * 0.38, y, { steps: 10 })
  await page.mouse.up()
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '20')
  await expect(cost).toHaveText('€1.20')
  await expect(activeRow(page).locator('.shelf')).toContainText('€3.00')
  await expectSavedTarget(page, 20)
  await page.reload()
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '20')
})

for (const colorScheme of ['light', 'dark'] as const) {
  test('stable product and target geometry in ' + colorScheme, async ({ page }) => {
    // The end positions count here. Reduced motion only gets there sooner.
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await comparison(page)
    for (const [width, height] of [
      [320, 740],
      [390, 844],
      [430, 932],
      [768, 1024],
      [1440, 1050],
    ]) {
      await page.setViewportSize({ width, height })
      await settled(page)
      const before = await positions(page)
      const packs = await page.locator('.shelf, .dock-limit').allTextContents()
      for (const key of ['Home', 'PageUp', 'End', 'ArrowLeft']) {
        await ruler(page).press(key)
        await settled(page)
        expect(await positions(page), width + ' ' + key).toEqual(before)
        expect(await page.locator('.shelf, .dock-limit').allTextContents()).toEqual(packs)
      }
      for (const index of [0, 2, 3, 1]) {
        const next = rows(page).nth(index)
        await select(next)
        await settled(page)
        expect(await positions(page), width + ' row ' + index).toEqual(before)
        await expect(page.locator('input:focus, dialog[open]')).toHaveCount(0)
        await expect(next.locator('.gap')).toBeEmpty()
      }
    }
  })
}

test('offline info and Settings leave the ruler and rows still', async ({ page, context }) => {
  await comparison(page)
  await expectReady(page)
  await settled(page)
  const before = await positions(page)
  await context.setOffline(true)
  const offline = button(page, 'Offline')
  await expect(offline).toBeVisible()
  const [info, settings] = [(await offline.boundingBox())!, (await button(page, 'Settings').boundingBox())!]
  expect(info.x + info.width).toBeLessThanOrEqual(settings.x)
  await offline.click()
  await expect(dialog(page)).toContainText('needs a connection')
  await button(page, 'Close').click()
  expect(await positions(page)).toEqual(before)
})
