import { expect, test, type Locator, type Page } from '@playwright/test'
import { activeRow, comparison, enterPack, shelfInput } from './labels'
import { positions, startNextTrip } from './navigation'

const row = (page: Page, name: string) => page.locator('.ranked').filter({ hasText: name })
const action = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const arla = 'Arla Skyr Natur'
const ja = 'ja! Skyr Natur'

async function drag(target: Locator, dx: number) {
  const { mouse } = target.page()
  const box = (await target.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 3
  await mouse.move(x, y)
  await mouse.down()
  await mouse.move(x + dx, y, { steps: 6 })
  await mouse.up()
}

test('editing a different pack from its row keeps the comparison on the original pack', async ({ page }) => {
  await comparison(page)
  const target = row(page, ja)
  await drag(target, -120)
  await expect(action(page, 'Edit')).toBeVisible()
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await action(page, 'Edit').click()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(ja)
  await shelfInput(page).fill('1.30')
  await action(page, 'Save changes').click()
  await expect(target.locator('.shelf')).toHaveText('€1.30')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.10')
  await page.reload()
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect(target.locator('.shelf')).toHaveText('€1.30')
})

test('only an explicit tap saves a trip product as a favorite, preserving the reference', async ({
  page,
}) => {
  await page.goto('/')
  await enterPack(page, arla, '1.10')
  await enterPack(page, ja, '1.29', 'Save product')
  const trip = row(page, arla)
  await drag(trip, 120)
  await expect(action(page, 'Save & star')).toBeVisible()
  await expect(trip.locator('.star')).toHaveCount(0)
  await action(page, 'Save & star').click()
  await expect(trip.locator('.star')).toBeVisible()
  await expect(activeRow(page).locator('.name')).toHaveText(ja)
  await startNextTrip(page)
  await expect(trip).toHaveCount(1)
  await expect(trip.locator('.star')).toBeVisible()
  await expect(activeRow(page).locator('.name')).toHaveText(ja)
})

test('an unpriced trip row can be removed but cannot be starred', async ({ page }) => {
  await page.goto('/')
  await enterPack(page, arla)
  await enterPack(page, ja, '1.29', 'Save product')
  const trip = row(page, arla)
  await drag(trip, 110)
  await expect(page.getByRole('button', { name: /^(Save & star|Star)$/ })).toHaveCount(0)
  await expect(activeRow(page).locator('.name')).toHaveText(ja)
  await drag(trip, -110)
  await expect(action(page, 'Remove')).toBeVisible()
  await expect(action(page, 'Delete')).toHaveCount(0)
  page.once('dialog', (d) => d.accept())
  await action(page, 'Remove').click()
  await expect(trip).toHaveCount(0)
  await expect(activeRow(page).locator('.name')).toHaveText(ja)
})

test('dragging a revealed Save & star button closed never saves the pack', async ({ page }) => {
  await page.goto('/')
  await enterPack(page, arla, '1.10')
  await enterPack(page, ja, '1.29', 'Save product')
  const trip = row(page, arla)
  await drag(trip, 120)
  const button = action(page, 'Save & star')
  await expect(button).toBeVisible()
  const box = (await button.boundingBox())!
  const x = box.x + box.width * 0.68
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 45, y, { steps: 6 })
  await page.mouse.up()
  await expect(button).toHaveCount(0)
  await expect(trip.locator('.star')).toHaveCount(0)
  await startNextTrip(page)
  await expect(activeRow(page).locator('.name')).toHaveText(ja)
  await expect(trip).toHaveCount(0)
})

test('releasing just outside a row prevents a later hover from revealing actions', async ({ page }) => {
  await comparison(page)
  const target = row(page, ja)
  const box = (await target.boundingBox())!
  const x = box.x + box.width / 2
  await page.mouse.move(x, box.y + 2)
  await page.mouse.down()
  await page.mouse.move(x, box.y - 4)
  await page.mouse.up()
  await page.mouse.move(x + 98, box.y + 8)
  await expect(page.locator('.rank-row[data-dragging], .row-tray')).toHaveCount(0)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
})

test('a swipe never deletes and the confirmation names the swiped product', async ({ page }) => {
  await comparison(page)
  const target = row(page, ja)
  const prompts: string[] = []
  page.on('dialog', (d) => {
    prompts.push(d.message())
    return prompts.length === 1 ? d.dismiss() : d.accept()
  })
  await drag(target, -160)
  await expect(action(page, 'Delete')).toBeVisible()
  expect(prompts).toEqual([])
  await action(page, 'Delete').click()
  expect(prompts).toEqual([expect.stringContaining(ja)])
  await expect(target.locator('.star')).toBeVisible()
  await page.keyboard.press('Escape')
  await drag(target, -110)
  await action(page, 'Delete').click()
  await expect(target).toHaveCount(0)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
})

test('short drags, Escape and a tap outside dismiss without selecting another product', async ({ page }) => {
  await comparison(page)
  const before = await positions(page)
  const target = row(page, ja)
  await drag(target, -18)
  await expect(action(page, 'Edit')).toHaveCount(0)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await drag(target, -110)
  await expect(action(page, 'Edit')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(action(page, 'Edit')).toHaveCount(0)
  await drag(target, 110)
  await expect(action(page, 'Unstar')).toBeVisible()
  await row(page, 'Speisequark').click()
  await expect(action(page, 'Unstar')).toHaveCount(0)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect.poll(() => positions(page)).toEqual(before)
})

test('a failed favorite write is visible and can be retried from nutrition details', async ({ page }) => {
  await comparison(page)
  await activeRow(page).click()
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function () {
      IDBObjectStore.prototype.put = put
      throw new DOMException('Storage full', 'QuotaExceededError')
    }
  })
  await action(page, 'Star').click()
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
  await action(page, 'Star').click()
  await expect(action(page, 'Unstar')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a stale favorite cannot silently switch the product shown in the sheet', async ({ page, context }) => {
  await comparison(page)
  await activeRow(page).click()
  const other = await context.newPage()
  await other.goto('/')
  await expect(activeRow(other).locator('.name')).toHaveText(arla)
  await action(other, 'Edit label').click()
  other.once('dialog', (d) => d.accept())
  await action(other, 'Delete product').click()
  await expect(row(other, arla)).toHaveCount(0)
  await action(page, 'Star').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await action(page, 'Review changes').click()
  await expect(row(page, arla)).toHaveCount(0)
  await expect(row(page, ja).locator('.star')).toBeVisible()
})

test.describe('touch swipes', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 610 } })

  test('examples stay read-only and the selected shelf price opens Edit on a real pack', async ({ page }) => {
    await page.goto('/')
    await expect(activeRow(page).locator('.name')).toHaveText('Greek yogurt')
    for (const distance of [-110, 110]) {
      await drag(row(page, 'Protein bar'), distance)
      await expect(page.locator('.rank-list').getByRole('button')).toHaveCount(2)
      await expect(activeRow(page).locator('.name')).toHaveText('Greek yogurt')
    }
    await enterPack(page, arla, '1.10')
    const price = (await activeRow(page).locator('.shelf').boundingBox())!
    await page.touchscreen.tap(price.x + price.width / 2, price.y + price.height / 2)
    await expect(page.getByRole('dialog', { name: 'Edit label' })).toBeVisible()
    await expect(shelfInput(page)).not.toBeFocused()
  })

  test('touch capture survives transfer from the label, and vertical movement still scrolls', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Touch sequences use the Chromium DevTools Protocol')
    await comparison(page)
    const cdp = await page.context().newCDPSession(page)
    const target = row(page, ja)
    async function swipe(dx: number, dy = 0, cancel = false) {
      const box = (await target.locator('.name').boundingBox())!
      const x = box.x + box.width * (dx > 0 ? 0.2 : 0.9)
      const y = box.y + box.height / 2
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      for (let i = 1; i <= 6; i++) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: x + (dx * i) / 6, y: y + (dy * i) / 6 }],
        })
      }
      await cdp.send('Input.dispatchTouchEvent', {
        type: cancel ? 'touchCancel' : 'touchEnd',
        touchPoints: [],
      })
    }
    await swipe(-90, 0, true)
    await expect(action(page, 'Edit')).toHaveCount(0)
    await swipe(110)
    await expect(action(page, 'Unstar')).toBeVisible()
    await action(page, 'Unstar').tap()
    await expect(target.locator('.star')).toHaveCount(0)
    await swipe(-90)
    await expect(action(page, 'Edit')).toBeVisible()
    await swipe(35, -110)
    await expect.poll(() => page.locator('.rank-list').evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
    await expect(action(page, 'Edit')).toHaveCount(0)
    await expect(activeRow(page).locator('.name')).toHaveText(arla)
  })
})
