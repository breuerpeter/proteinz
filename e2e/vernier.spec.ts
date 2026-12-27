import { test, expect } from '@playwright/test'
import { activeRow, comparison } from './labels'
import { positions, expectSavedTarget } from './navigation'

test('the dial wordmark shares the target baseline and clears both controls offline', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/')
  const heading = page.getByRole('heading', { level: 1 })
  const ruler = page.getByRole('slider')
  await expect(heading).toHaveAccessibleName('25 g protein')
  await context.setOffline(true)
  const offline = page.getByRole('button', { name: 'Offline', exact: true })
  await expect(offline).toBeVisible()
  for (let i = 0; i < 3; i++) await ruler.press('ArrowLeft')
  await expect(heading).toHaveAccessibleName('22 g protein')
  const letters = heading.locator('.logotype path')
  await expect(letters.last()).toHaveCSS('opacity', '0.5')
  const amount = heading.locator('.amount')
  const digits = (await amount.boundingBox())!
  const p = (await letters.first().boundingBox())!
  const z = (await letters.last().boundingBox())!
  expect(digits.y).toBeCloseTo(p.y, 1)
  expect(digits.y + digits.height).toBeCloseTo(z.y + z.height, 1)
  const before = await positions(page)
  for (const [key, grams] of [
    ['Home', '1'],
    ['End', '100'],
  ]) {
    await ruler.press(key)
    await expect(heading).toHaveAccessibleName(grams + ' g protein')
    await expect(amount.locator('path')).toHaveCount(grams.length)
    expect(await positions(page)).toEqual(before)
  }
  const left = (await offline.boundingBox())!
  const right = (await page.getByRole('button', { name: 'Settings' }).boundingBox())!
  expect((await amount.boundingBox())!.x).toBeGreaterThanOrEqual(left.x + left.width)
  expect(z.x + z.width).toBeLessThanOrEqual(right.x)
})

test('the ruler adjusts equal protein portions without changing pack amounts or order', async ({ page }) => {
  await comparison(page)
  const slider = page.getByRole('slider', { name: 'Grams of protein' })
  await expect(slider).toHaveAttribute('aria-valuenow', '25')
  const rows = page.locator('.ranked')
  const arla = activeRow(page)
  const ja = rows.filter({ hasText: 'ja! Skyr Natur' })
  await expect(arla.locator('.cost')).toHaveText('€0.56')
  await expect(ja.locator('.delta')).toHaveText('+€0.05')
  await expect(ja.locator('.pack')).toContainText('€1.17')
  await expect(ja.locator('.difference')).toHaveText('+10')
  const before = await positions(page)
  await slider.press('ArrowRight')
  await expect(slider).toHaveAttribute('aria-valuenow', '26')
  await expect(arla.locator('.cost')).toHaveText('€0.58')
  await expect(arla.locator('.shelf')).toHaveText('€1.10')
  await expect(ja.locator('.pack')).toContainText('€1.17')
  expect(await positions(page)).toEqual(before)
})

test('each key counts across consecutive target saves', async ({ page }) => {
  await comparison(page)
  const ruler = page.getByRole('slider')
  await ruler.focus()
  // The last Home starts at 1 g, then two ten-gram steps and four single grams yield 25.
  const keys = ['Home', 'End', 'Home', 'PageUp', 'PageUp', ...Array(4).fill('ArrowRight')]
  for (let round = 0; round < 10; round++) {
    for (const key of keys) await page.keyboard.press(key)
    await expect(ruler).toHaveAttribute('aria-valuenow', '25')
  }
  await page.keyboard.press('PageUp')
  await expect(ruler).toHaveAttribute('aria-valuenow', '35')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expectSavedTarget(page, 35)
  await page.reload()
  await expect(ruler).toHaveAttribute('aria-valuenow', '35')
})

test('drag, tap, cancel and keyboard keep one centered ruler independent of prices', async ({ page }) => {
  await page.goto('/')
  const ruler = page.getByRole('slider', { name: 'Grams of protein' })
  const box = (await ruler.boundingBox())!
  const center = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.click(center + box.width * 0.19, y)
  await expect(ruler).toHaveAttribute('aria-valuenow', '30')
  await page.mouse.move(center, y)
  await page.mouse.down()
  await page.mouse.move(center - box.width * 0.38, y, { steps: 10 })
  await expect(ruler).toHaveAttribute('aria-valuenow', '40')
  await expect(activeRow(page).locator('.cost')).toHaveText('€2.40')
  await ruler.dispatchEvent('pointercancel', { pointerId: 1 })
  await page.mouse.up()
  await expect(ruler).toHaveAttribute('aria-valuenow', '30')
  await page.mouse.move(center, y)
  await page.mouse.down()
  await page.mouse.move(center + box.width * 0.38, y, { steps: 10 })
  await page.mouse.up()
  await expect(ruler).toHaveAttribute('aria-valuenow', '20')
  await expect(activeRow(page).locator('.cost')).toHaveText('€1.20')
  await expect(page.locator('.pack').filter({ hasText: '€1.20' })).toHaveCount(1)
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await expectSavedTarget(page, 20)
  await page.reload()
  await expect(ruler).toHaveAttribute('aria-valuenow', '20')
})

for (const colorScheme of ['light', 'dark'] as const) {
  test('stable product and target geometry in ' + colorScheme, async ({ page }) => {
    test.setTimeout(65000)
    await page.emulateMedia({ colorScheme })
    await comparison(page)
    await page.evaluate(() => document.fonts.ready)
    const ruler = page.getByRole('slider', { name: 'Grams of protein' })
    const rows = page.locator('.ranked')
    await expect(rows).toHaveCount(4)
    for (const [width, height] of [
      [320, 740],
      [390, 844],
      [430, 932],
      [768, 1024],
      [1440, 1050],
    ]) {
      await page.setViewportSize({ width, height })
      const before = await positions(page)
      const packs = await page.locator('.pack').allTextContents()
      const where = () => positions(page)
      for (const key of ['Home', 'PageUp', 'End', 'ArrowLeft']) {
        await ruler.press(key)
        expect(await where(), width + ' ' + key).toEqual(before)
        expect(await page.locator('.pack').allTextContents()).toEqual(packs)
      }
      for (const index of [0, 2, 3, 1]) {
        const next = rows.nth(index)
        if ((await next.getAttribute('aria-current')) === 'true') continue
        await next.click()
        await expect(next).toHaveAttribute('aria-current', 'true')
        expect(await where(), width + ' row ' + index).toEqual(before)
        await expect(page.locator('input:focus,dialog[open]')).toHaveCount(0)
        await expect(next.locator('.delta,.difference,.pack')).toHaveText(['', '', ''])
      }
    }
  })
}

test('offline info and Settings leave the ruler and rows still', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByTitle('Ready offline')).toBeVisible()
  const before = await positions(page)
  await context.setOffline(true)
  const offline = page.getByRole('button', { name: 'Offline', exact: true })
  const gear = page.getByRole('button', { name: 'Settings' })
  await expect(offline).toBeVisible()
  expect((await offline.boundingBox())!.x).toBeLessThan(30)
  expect((await gear.boundingBox())!.x).toBeGreaterThan(310)
  await offline.click()
  await expect(page.getByRole('dialog')).toContainText('Online lookup needs a connection')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  expect(await positions(page)).toEqual(before)
})
