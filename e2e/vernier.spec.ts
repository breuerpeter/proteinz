import { test, expect, type Page } from '@playwright/test'
import { activeRow, addPack, comparison, ja, limit, row, rows, select } from './labels'
import { button, dialog, expectReady, expectSavedTarget, positions, wheel, settled } from './navigation'

const center = ({ x, y, width, height }: Box) => [x + width / 2, y + height / 2]
type Box = { x: number; y: number; width: number; height: number }

test('the scale opens around the amount, with the wordmark still below it', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await comparison(page)
  await context.setOffline(true)
  await expect(button(page, 'Offline')).toBeVisible()
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveAccessibleName('25 g protein')
  await expect(heading.locator('.logotype path').last()).toHaveAttribute('opacity', '0.55')
  const box = async (part: string) => (await heading.locator(part).boundingBox())!
  await settled(page)
  const before = await positions(page)
  const wordmark = await box('.logotype')
  expect(center(wordmark)[0]).toBeCloseTo(160, 0)
  for (const grams of [25, 1, 2, 9, 10, 22, 99, 100]) {
    const now = Number(await wheel(page).getAttribute('aria-valuenow'))
    if (grams < 3) await wheel(page).press('Home')
    if (grams > 98) await wheel(page).press('End')
    if (grams === 99) await wheel(page).press('ArrowLeft')
    if (grams === 2 || grams === 10) await wheel(page).press('ArrowRight')
    if (grams === 9 || grams === 22) for (let i = now; i < grams; i++) await wheel(page).press('ArrowRight')
    await expect(heading).toHaveAccessibleName(grams + ' g protein')
    await settled(page)
    const at = grams + ' g'
    expect(await positions(page), at).toEqual(before)
    expect(await box('.logotype'), at).toEqual(wordmark)
    await expect(heading.locator('.digits path'), at).toHaveCount(String(grams).length)
    const [digits, amount] = [await box('.digits'), await box('.typeset')]
    // 1 g keeps the unit of 2 to 9 g, although a 1 is narrower.
    expect(Math.abs(center(amount)[0] - 160), at).toBeLessThan(grams === 1 ? 12 : 4)
    expect(wordmark.y, at).toBeGreaterThan(amount.y + amount.height)
    const marks: [number, Box][] = await page
      .locator('[data-grams]')
      .evaluateAll((all) =>
        all.map((el) => [Number((el as HTMLElement).dataset.grams), el.getBoundingClientRect().toJSON()]),
      )
    expect(marks.map(([g]) => g)).not.toContain(grams)
    for (const [g, mark] of marks) {
      const where = at + ', mark ' + g
      if (g < grams) expect(mark.x + mark.width, where).toBeLessThan(digits.x)
      else expect(mark.x, where).toBeGreaterThan(amount.x + amount.width)
      // The gap beside the amount looks the same at every width of the amount.
      if (Math.abs(g - grams) === 1 && g % 5) {
        const gap = g < grams ? digits.x - mark.x - mark.width : mark.x - amount.x - amount.width
        expect(gap, where).toBeGreaterThan(14)
        expect(gap, where).toBeLessThan(34)
      }
      // The next marks stand level with the numerals. The wheel then carries them down.
      if (Math.abs(g - grams) === 1)
        expect(Math.abs(center(mark)[1] - center(digits)[1]), where).toBeLessThan(digits.height / 2)
    }
    // The nearest printed number fits on the narrowest phone.
    for (const [g, mark] of marks.filter(([g]) => g % 5 === 0 && Math.abs(g - grams) <= 5)) {
      expect(mark.x, at + ', ' + g).toBeGreaterThanOrEqual(0)
      expect(mark.x + mark.width, at + ', ' + g).toBeLessThanOrEqual(320)
    }
    for (const name of ['Offline', 'Settings']) {
      const control = (await button(page, name).boundingBox())!
      expect(control.x > amount.x + amount.width || control.x + control.width < digits.x, at).toBe(true)
    }
  }
})

test('the wheel changes portions but never a shelf price, a limit or the order', async ({ page }) => {
  await comparison(page)
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '25')
  await expect(activeRow(page).locator('.amount')).toHaveText('€0.56')
  await expect(row(page, ja).locator('.gap')).toHaveText('€0.05 more')
  await expect(limit(page)).toHaveText('Best value up to €0.99')
  await settled(page)
  const before = await positions(page)
  await wheel(page).press('ArrowRight')
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '26')
  // 1.10 × 26 ÷ 49.5
  await expect(activeRow(page).locator('.amount')).toHaveText('€0.58')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.10 · 450 g')
  await expect(limit(page)).toHaveText('Best value up to €0.99')
  await settled(page)
  expect(await positions(page)).toEqual(before)
})

test('each key counts across consecutive target saves', async ({ page }) => {
  await comparison(page)
  await wheel(page).focus()
  // The last Home starts at 1 g, then two ten-gram steps and four single grams yield 25.
  const keys = ['Home', 'End', 'Home', 'PageUp', 'PageUp', ...Array(4).fill('ArrowRight')]
  for (let round = 0; round < 10; round++) {
    for (const key of keys) await page.keyboard.press(key)
    await expect(wheel(page)).toHaveAttribute('aria-valuenow', '25')
  }
  await page.keyboard.press('PageUp')
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '35')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expectSavedTarget(page, 35)
  await page.reload()
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '35')
})

/** Turn the wheel by a distance. A finger that rests before it lifts does not flick. */
async function turn(page: Page, dx: number, { rest = 120, release = true } = {}) {
  const box = (await wheel(page).boundingBox())!
  const x = box.x + box.width / 2 - dx / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y, { steps: 10 })
  await page.waitForTimeout(rest)
  if (release) await page.mouse.up()
}

/** The browser gets the times with the events, so a slow machine flicks just as fast. */
async function flick(page: Page, dx: number, ms: number) {
  const input = await page.context().newCDPSession(page)
  const start = Date.now() / 1000
  const send = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', part: number) =>
    input.send('Input.dispatchMouseEvent', {
      type,
      x: 195 - dx / 2 + dx * part,
      y: 90,
      button: 'left',
      buttons: 1,
      clickCount: 1,
      timestamp: start + (ms * part) / 1000,
    })
  await send('mousePressed', 0)
  for (let i = 1; i <= 8; i++) await send('mouseMoved', i / 8)
  await send('mouseReleased', 1)
}

test('drag, tap, cancel and keyboard turn one wheel independent of prices', async ({ page }) => {
  await page.goto('/')
  await addPack(page, '50', '300')
  const cost = activeRow(page).locator('.amount')
  await settled(page)
  const tap = async (grams: number) => {
    const [x, y] = center((await page.locator(`[data-grams="${grams}"]`).boundingBox())!)
    await page.mouse.click(x, y)
    await settled(page)
  }
  await tap(30)
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '30')
  await tap(28)
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '28')
  await tap(30)
  // The amount and the empty stage are not marks.
  const [x, y] = center((await page.locator('.digits').boundingBox())!)
  await page.mouse.click(x, y)
  await page.mouse.click(70, 8)
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '30')
  // 15 px per gram, to the left for more
  await turn(page, -150, { release: false })
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '40')
  await expect(cost).toHaveText('€2.40')
  await wheel(page).dispatchEvent('pointercancel', { pointerId: 1 })
  await page.mouse.up()
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '30')
  await settled(page)
  await turn(page, 150)
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '20')
  await expect(cost).toHaveText('€1.20')
  await expect(activeRow(page).locator('.shelf')).toContainText('€3.00')
  await expectSavedTarget(page, 20)
  // Less than half a gram returns to where it was.
  await settled(page)
  await turn(page, -7)
  await settled(page)
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '20')
  await page.reload()
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '20')
})

test('a flick coasts, a touch stops the wheel and reduced motion does neither', async ({ page }) => {
  await comparison(page)
  await settled(page)
  const grams = async () => Number(await wheel(page).getAttribute('aria-valuenow'))
  // 120 px in 80 ms is 8 g under the finger. At 1.5 px per ms it coasts about 18 g further.
  await flick(page, -120, 80)
  const flicked = await grams()
  expect(flicked).toBeGreaterThanOrEqual(48)
  expect(flicked).toBeLessThanOrEqual(54)
  await settled(page)
  expect(await grams()).toBe(flicked)
  await expectSavedTarget(page, flicked)
  await wheel(page).press('Home')
  await settled(page)
  await wheel(page).press('End')
  await page.waitForFunction(() => document.querySelectorAll('.digits path').length === 2)
  await page.mouse.move(195, 90)
  await page.mouse.down()
  const caught = await grams()
  expect(caught).toBeGreaterThan(1)
  expect(caught).toBeLessThan(100)
  await page.waitForTimeout(120)
  await page.mouse.up()
  await settled(page)
  expect(await grams()).toBe(caught)
  await expectSavedTarget(page, caught)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await wheel(page).press('Home')
  await expect(page.locator('.digits path')).toHaveCount(1)
  await flick(page, -120, 80)
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '9')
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
        await wheel(page).press(key)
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

test('offline info and Settings leave the wheel and rows still', async ({ page, context }) => {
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
