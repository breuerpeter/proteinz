import { expect, test, type Page } from '@playwright/test'
import {
  activeRow,
  arla,
  collection,
  comparison,
  cremige,
  dock,
  drag,
  failNextWrite,
  hold,
  ja,
  openProduct,
  quark,
  row,
  rows,
  setPrice,
} from './labels'
import { button, dialog, expectFirstRun, field, positions, prompts, settled, stored } from './navigation'

const names = (page: Page) => rows(page).locator('.name')
const order = [quark, arla, ja, cremige]
const ticked = (page: Page) => page.locator('.row[data-ticked] .name')
const count = (page: Page) => page.locator('.rank-head').getByRole('status')
const toast = (page: Page) => page.locator('.toast')
const stop = (page: Page) => button(page, 'Stop selecting')

test('holding a row ticks it, and until that ends a tap ticks rows instead of selecting them', async ({
  page,
}) => {
  await comparison(page)
  await settled(page)
  const before = await positions(page)
  await hold(row(page, ja))
  await expect(ticked(page)).toHaveText([ja])
  await expect(count(page)).toHaveText('1 selected')
  await expect(dock(page)).toHaveCount(0)
  await row(page, cremige).click()
  await row(page, arla).click()
  await expect(count(page)).toHaveText('3 selected')
  await expect(row(page, arla).locator('.ranked')).toHaveAttribute('aria-pressed', 'true')
  await row(page, cremige).click()
  await expect(ticked(page)).toHaveText([arla, ja])
  // A drag neither swipes a row nor ticks it meanwhile, even if it ends on the same row.
  for (const [dx, dy] of [
    [-200, 0],
    [100, 0],
    [0, 30],
  ]) {
    await drag(row(page, quark), dx, dy)
    await expect(ticked(page)).toHaveText([arla, ja])
  }
  await expect(names(page)).toHaveText(order)
  await expect(page.locator('.row[data-starred] .name')).toHaveText([ja])
  await expect(dialog(page)).toHaveCount(0)
  await stop(page).click()
  await expect(ticked(page)).toHaveCount(0)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await settled(page)
  expect(await positions(page)).toEqual(before)
})

test('only a still press of half a second starts selecting', async ({ page }) => {
  await page.clock.install()
  await comparison(page)
  // From here only the test moves the clock, however slow the machine is.
  await page.clock.pauseAt(Date.now() + 60_000)
  const { mouse } = page
  const box = (await row(page, ja).boundingBox())!
  const [x, y] = [box.x + 100, box.y + 30]
  for (const [dx, dy] of [
    [20, 0],
    [0, 90],
  ]) {
    await mouse.move(x, y)
    await mouse.down()
    await mouse.move(x + dx, y + dy)
    await page.clock.runFor(2000)
    await mouse.up()
    await expect(activeRow(page).locator('.name')).toHaveText(arla)
  }
  // A quick mouse is above the list before it has moved far enough on a row.
  const { y: top } = (await rows(page).first().boundingBox())!
  await mouse.move(x, top + 3)
  await mouse.down()
  await mouse.move(x, top - 30)
  await page.clock.runFor(2000)
  await expect(ticked(page)).toHaveCount(0)
  await mouse.up()
  await mouse.move(x, y)
  await mouse.down()
  await page.clock.runFor(450)
  await mouse.up()
  await expect(activeRow(page).locator('.name')).toHaveText(ja)
  await page.clock.runFor(2000)
  await expect(ticked(page)).toHaveCount(0)
  await mouse.down()
  await page.clock.runFor(550)
  await expect(ticked(page)).toHaveText([ja])
  // Letting go neither unticks the row nor opens it.
  await mouse.up()
  await expect(ticked(page)).toHaveText([ja])
  await expect(dialog(page)).toHaveCount(0)
})

test('several products go at once, and one Undo restores them with a deletion that followed', async ({
  page,
}) => {
  await comparison(page)
  const messages = prompts(page)
  await hold(row(page, ja))
  await row(page, arla).click()
  await button(page, 'Delete').click()
  await expect(names(page)).toHaveText([quark, cremige])
  await expect(toast(page)).toContainText('2 products deleted')
  await expect(activeRow(page).locator('.name')).toHaveText(quark)
  await expect(dock(page)).toBeVisible()
  await drag(row(page, cremige), -200)
  await expect(toast(page)).toContainText('3 products deleted')
  await button(page, 'Undo').click()
  await expect(names(page)).toHaveText(order)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect(page.locator('.row[data-starred] .name')).toHaveText([ja])
  await expect
    .poll(async () => (await stored(page)).products.map((p) => p.starterId))
    .toEqual(['p01', 'p03', 'p04', 'p02'])
  expect(messages).toEqual([])
})

test('Undo returns what was deleted, even if another tab had changed it since it was shown', async ({
  page,
  context,
}) => {
  await comparison(page)
  await hold(row(page, ja))
  await row(page, arla).click()
  const other = await context.newPage()
  await other.goto('/')
  await drag(row(other, ja), 100)
  await expect(other.locator('.row[data-starred]')).toHaveCount(0)
  await setPrice(other, '89')
  const before = await stored(other)
  expect(before).toMatchObject({ starred: [], products: [{}, {}, {}, { name: arla, priceCents: 89 }] })
  await button(page, 'Delete').click()
  await expect(names(page)).toHaveText([quark, cremige])
  await button(page, 'Undo').click()
  await expect(rows(page)).toHaveCount(4)
  await expect.poll(() => stored(page)).toEqual(before)
})

test('Select all takes only the products of the category in view', async ({ page }) => {
  await comparison(page)
  await field(page, 'Category').selectOption({ label: 'Skyr' })
  await hold(row(page, ja))
  await button(page, 'Select all').click()
  await expect(count(page)).toHaveText('3 selected')
  await button(page, 'Select none').click()
  await expect(count(page)).toHaveText('0 selected')
  await expect(button(page, 'Delete')).toBeDisabled()
  await button(page, 'Select all').click()
  await button(page, 'Delete').click()
  await expect(toast(page)).toContainText('3 products deleted')
  // Without a product left in the category, the whole list is in view again.
  await expect(names(page)).toHaveText([quark])
  await button(page, 'Undo').click()
  await expect(rows(page)).toHaveCount(4)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
})

test('a failed deletion or Undo says so and leaves everything ready for another try', async ({ page }) => {
  await comparison(page)
  const alert = page.getByRole('alert')
  await field(page, 'Category').selectOption({ label: 'Skyr' })
  await hold(row(page, ja))
  await button(page, 'Select all').click()
  await failNextWrite(page)
  await button(page, 'Delete').click()
  await expect(alert).toContainText('Storage full')
  // The category stays in view, so Select all cannot reach any other product now.
  await expect(names(page)).toHaveText([arla, ja, cremige])
  await expect(ticked(page)).toHaveCount(3)
  await expect(toast(page)).toHaveCount(0)
  await button(page, 'Delete').click()
  await expect(names(page)).toHaveText([quark])
  await expect(alert).toHaveCount(0)
  await failNextWrite(page)
  await button(page, 'Undo').click()
  await expect(alert).toContainText('Storage full')
  await expect(names(page)).toHaveText([quark])
  await expect(toast(page)).toContainText('3 products deleted')
  await button(page, 'Undo').click()
  await expect(names(page)).toHaveText(order)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect(alert).toHaveCount(0)
})

test('the keyboard selects several products from the product sheet and Escape stops', async ({ page }) => {
  await comparison(page)
  const target = (name: string) => row(page, name).locator('.ranked')
  await openProduct(page)
  await button(page, 'Select several').press('Enter')
  await expect(ticked(page)).toHaveText([arla])
  await expect(target(arla)).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  await expect(ticked(page)).toHaveText([arla, ja])
  await page.keyboard.press('Escape')
  await expect(ticked(page)).toHaveCount(0)
  await expect(target(ja)).toBeFocused()
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await openProduct(page)
  await button(page, 'Select several').press('Enter')
  await stop(page).press('Enter')
  await expect(target(arla)).toBeFocused()
})

test('Select several offers an unsaved edit back, and any sheet ends selecting', async ({ page }) => {
  await comparison(page)
  await openProduct(page)
  await field(page, 'Name').fill('Half a name')
  await button(page, 'Select several').click()
  await expect(ticked(page)).toHaveText([arla])
  await expect(toast(page)).toContainText('Changes discarded')
  await button(page, 'Undo').click()
  await expect(field(page, 'Name')).toHaveValue('Half a name')
  await button(page, 'Close').click()
  await expect(ticked(page)).toHaveCount(0)
  await hold(row(page, ja))
  await button(page, 'Settings').click()
  await button(page, 'Close').click()
  await expect(ticked(page)).toHaveCount(0)
  await expect(dock(page)).toBeVisible()
})

test('a list with one product can select it without moving it', async ({ page }) => {
  await collection(page, ['p02'])
  const box = await rows(page).boundingBox()
  await openProduct(page)
  await expect(button(page, 'Select several')).toHaveCount(0)
  await button(page, 'Close').click()
  await hold(rows(page))
  await settled(page)
  expect(await rows(page).boundingBox()).toEqual(box)
  await expect(page.locator('.rank-head')).toHaveCount(0)
  await button(page, 'Delete').click()
  await expectFirstRun(page)
  await button(page, 'Undo').click()
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
})

for (const colorScheme of ['light', 'dark'] as const) {
  test('selecting leaves a scrolled list in place on a narrow phone in ' + colorScheme, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await collection(
      page,
      Array.from({ length: 12 }, (_, i) => 'p' + String(i + 1).padStart(2, '0')),
    )
    await page.locator('.rank-list').evaluate((el) => (el.scrollTop = 240))
    const before = await positions(page)
    expect(before[0]).toBe(240)
    // Names move aside for the ticks, and the pickers and the dock's buttons for others. Nothing else moves.
    const fixed = (all: typeof before) =>
      all.filter((entry) => !/name|shelf|picker|dock-/.test(String(Array.isArray(entry) ? entry[1] : entry)))
    expect(fixed(before).length).toBeGreaterThan(12 * 5)
    await hold(rows(page).nth(3))
    expect(fixed(await positions(page))).toEqual(fixed(before))
    await rows(page).nth(4).click()
    await expect(count(page)).toHaveText('2 selected')
    expect(fixed(await positions(page))).toEqual(fixed(before))
    const gaps = await rows(page).evaluateAll((all) =>
      all.map((el) => {
        const tick = el.querySelector('.tick')!.getBoundingClientRect()
        const text = document.createRange()
        text.selectNodeContents(el.querySelector('.name')!)
        return text.getBoundingClientRect().left - tick.right
      }),
    )
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(8)
    for (const name of ['Select all', 'Stop selecting', 'Share', 'Delete']) {
      const { width, height } = (await button(page, name).boundingBox())!
      expect(Math.min(width, height), name).toBeGreaterThanOrEqual(44)
    }
    await stop(page).click()
    expect(await positions(page)).toEqual(before)
  })
}

test.describe('with a finger', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 520 } })

  test('a long press ticks, taps tick more, and the list still scrolls', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Touch sequences use the Chromium DevTools Protocol')
    await comparison(page)
    const cdp = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
    const box = (await row(page, arla).boundingBox())!
    const [x, y] = [box.x + 90, box.y + 30]
    await touch('touchStart', x, y)
    await expect(ticked(page)).toHaveText([arla])
    await touch('touchEnd')
    await row(page, quark).tap()
    await expect(ticked(page)).toHaveText([quark, arla])
    // Rest before letting go. After a flick, Chromium drops the next tap.
    async function move(x: number, dx: number, dy: number) {
      await touch('touchStart', x, y)
      for (let i = 1; i <= 8; i++) await touch('touchMove', x + (dx * i) / 8, y + (dy * i) / 8)
      await page.waitForTimeout(100)
      await touch('touchEnd')
    }
    // Without selecting, this would delete the row.
    await move(280, -200, 0)
    await move(x, 0, -96)
    await expect.poll(() => page.locator('.rank-list').evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
    await expect(ticked(page)).toHaveText([quark, arla])
    await button(page, 'Delete').tap()
    await expect(names(page)).toHaveText([ja, cremige])
  })
})
