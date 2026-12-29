import { expect, test, type Page } from '@playwright/test'
import {
  activeRow,
  arla,
  collection,
  comparison,
  cremige,
  drag,
  failNextWrite,
  ja,
  limit,
  openProduct,
  quark,
  row,
  rows,
  select,
} from './labels'
import { button, dialog, expectFirstRun, positions, prompts, ruler, settled, stored } from './navigation'

const names = (page: Page) => rows(page).locator('.name')
const order = [quark, arla, ja, cremige]
const starred = (page: Page) => page.locator('.row[data-starred]')

test('swiping right stars any number of products and keeps the reference, order and places', async ({
  page,
}) => {
  await comparison(page)
  await settled(page)
  const before = await positions(page)
  await expect(starred(page).locator('.name')).toHaveText([ja])
  // Two of these share a category, which allowed only one favorite before.
  for (const name of [quark, arla, cremige]) await drag(row(page, name), 100)
  await expect(starred(page)).toHaveCount(4)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect(row(page, quark).locator('.ranked')).toHaveAccessibleName(/, Starred$/)
  await settled(page)
  expect(await positions(page)).toEqual(before)
  await drag(row(page, ja), 100)
  await expect(starred(page)).toHaveCount(3)
  await expect.poll(async () => (await stored(page)).starred.length).toBe(3)
  await page.reload()
  await expect(starred(page).locator('.name')).toHaveText([quark, arla, cremige])
  await expect(names(page)).toHaveText(order)
})

test('a drag short of the threshold, a diagonal one and a canceled one change nothing', async ({ page }) => {
  await comparison(page)
  await settled(page)
  const before = await positions(page)
  const target = row(page, ja)
  // The row starts to move after 8 px. It then needs 76 px to the right or 40% of its width to the left.
  const width = (await target.boundingBox())!.width
  for (const dx of [80, -(width * 0.4 + 4)]) await drag(target, dx)
  await drag(target, 90, 110)
  await drag(target, 120, 0, true)
  await expect(target).toHaveAttribute('data-armed')
  await page.locator('.rank-list').dispatchEvent('pointercancel', { pointerId: 1 })
  await page.mouse.up()
  await drag(ruler(page), 60)
  await ruler(page).press('PageDown')
  await expect(starred(page).locator('.name')).toHaveText([ja])
  await expect(rows(page)).toHaveCount(4)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect(page.locator('.row[data-side], .row[data-armed], .toast')).toHaveCount(0)
  await settled(page)
  expect(await positions(page)).toEqual(before)
  for (const dx of [92, -(width * 0.4 + 14)]) await drag(target, dx)
  await expect(target).toHaveCount(0)
})

test('swiping left deletes without a prompt, and one Undo restores every deletion in a row', async ({
  page,
}) => {
  await comparison(page)
  const messages = prompts(page)
  await drag(row(page, ja), -200)
  await expect(row(page, ja)).toHaveCount(0)
  await expect(page.locator('.toast')).toContainText(ja + ' deleted')
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect.poll(async () => (await stored(page)).products.length).toBe(3)
  await drag(row(page, cremige), -200)
  await expect(page.locator('.toast')).toContainText('2 products deleted')
  await button(page, 'Undo').click()
  await expect(names(page)).toHaveText(order)
  await expect(starred(page).locator('.name')).toHaveText([ja])
  await expect(page.locator('.toast')).toHaveCount(0)
  // The places in storage decide which product counts as the latest one.
  await expect
    .poll(async () => (await stored(page)).products.map((p) => p.starterId))
    .toEqual(['p01', 'p03', 'p04', 'p02'])
  expect(messages).toEqual([])
})

test('deleting the selected product selects the leader, and Undo selects it again', async ({ page }) => {
  await comparison(page)
  await drag(activeRow(page), -200)
  await expect(activeRow(page).locator('.name')).toHaveText(quark)
  await expect(limit(page)).toHaveText('Best value up to €1.43')
  await button(page, 'Undo').click()
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await page.reload()
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
})

test('deleting the last product returns to the first screen, where Undo still works', async ({ page }) => {
  await collection(page, ['p02'], { starred: ['p02'] })
  await drag(activeRow(page), -200)
  await expectFirstRun(page)
  await button(page, 'Undo').click()
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect(activeRow(page)).toHaveAttribute('data-starred')
})

test('Undo stays for 7 seconds, and for as long as it has focus', async ({ page }) => {
  await page.clock.install()
  await comparison(page)
  await openProduct(page)
  await button(page, 'Delete').click()
  const undo = button(page, 'Undo')
  await page.clock.runFor(6500)
  await expect(undo).toBeVisible()
  await undo.focus()
  await page.clock.runFor(20000)
  await expect(undo).toBeVisible()
  await undo.blur()
  await page.clock.runFor(7100)
  await expect(undo).toHaveCount(0)
  await expect(row(page, arla)).toHaveCount(0)
})

test('a failed star or deletion says so and puts the row back as it was', async ({ page }) => {
  await comparison(page)
  await failNextWrite(page)
  await drag(row(page, cremige), 100)
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(starred(page).locator('.name')).toHaveText([ja])
  const failed = await failNextWrite(page)
  await drag(activeRow(page), -200)
  await failed()
  await expect(names(page)).toHaveText(order)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect(page.locator('.toast')).toHaveCount(0)
  await drag(row(page, cremige), 100)
  await expect(starred(page)).toHaveCount(2)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('starring a product that another tab deleted never brings it back', async ({ page, context }) => {
  await comparison(page)
  const other = await context.newPage()
  await other.goto('/')
  await drag(row(other, cremige), -200)
  await expect.poll(async () => (await stored(other)).products.length).toBe(3)
  await drag(row(page, cremige), 100)
  await expect(row(page, cremige)).toHaveCount(0)
  await expect(starred(page).locator('.name')).toHaveText([ja])
  expect((await stored(page)).products).toHaveLength(3)
})

test('the keyboard can star and delete from the product sheet', async ({ page }) => {
  await comparison(page)
  await activeRow(page).locator('.ranked').press('Enter')
  const star = button(page, 'Star')
  await expect(star).toHaveAttribute('aria-pressed', 'false')
  await star.press('Space')
  await expect(star).toHaveAttribute('aria-pressed', 'true')
  await expect(activeRow(page)).toHaveAttribute('data-starred')
  await button(page, 'Delete').press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  await expect(row(page, arla)).toHaveCount(0)
  await button(page, 'Undo').press('Enter')
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  await expect(activeRow(page)).toHaveAttribute('data-starred')
})

test('a star flashes only with motion, and nothing of it stays behind', async ({ page }) => {
  await comparison(page)
  const extras = page.locator('.flash, .spark')
  await drag(row(page, quark), 100)
  await expect(page.locator('.flash')).toHaveCount(1)
  await expect(extras).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await drag(row(page, cremige), 100)
  await expect(extras).toHaveCount(0)
  await expect(starred(page)).toHaveCount(3)
})

// Points just inside the outline, so that antialiasing cannot decide the result.
type Tip = { x: number; y: number; owner: number }
type Layer = { top: number; bottom: number; fill: string; box: string; leads: boolean; selected: boolean }
async function stars(page: Page) {
  await settled(page)
  const { layers, tips } = await rows(page).evaluateAll((items) => {
    const layers: Layer[] = []
    const tips: Tip[] = []
    items.forEach((row, owner) => {
      const shape = row.querySelector<SVGPathElement>('.shape')!
      const box = row.querySelector('.box')!
      const { top, bottom } = box.getBoundingClientRect()
      layers.push({
        top,
        bottom,
        fill: getComputedStyle(shape).fill,
        box: getComputedStyle(box).backgroundColor,
        leads: row.hasAttribute('data-leads'),
        selected: row.hasAttribute('data-selected'),
      })
      for (let i = 0; i < 400; i++) {
        const { x, y } = shape.getPointAtLength((shape.getTotalLength() * i) / 400)
        const point = new DOMPoint(50 + (x - 50) * 0.95, 50 + (y - 50) * 0.95)
        const { x: left, y: down } = point.matrixTransform(shape.getScreenCTM()!)
        tips.push({ x: Math.round(left), y: Math.round(down), owner })
      }
    })
    return { layers, tips }
  })
  // Decode the picture in a blank page. Only what the shopper sees can prove which layer is in front.
  const picture = (await page.screenshot()).toString('base64')
  const reader = await page.context().newPage()
  const colors = await reader.evaluate(
    async ([picture, tips]) => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + picture
      await image.decode()
      const canvas = new OffscreenCanvas(image.width, image.height)
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      return tips.map(({ x, y }) => {
        const [r, g, b] = context.getImageData(x, y, 1, 1).data
        return `rgb(${r}, ${g}, ${b})`
      })
    },
    [picture, tips] as const,
  )
  await reader.close()
  return { layers, tips: tips.map((tip, i) => ({ ...tip, color: colors[i] })) }
}

// The edge of the row's own star blends its color with the highlight. A neighbor's color lies outside that range.
function between(color: string, a: string, b: string) {
  const [c, from, to] = [color, a, b].map((text) => text.match(/\d+/g)!.map(Number))
  return c.every((n, i) => n >= Math.min(from[i], to[i]) - 1 && n <= Math.max(from[i], to[i]) + 1)
}

for (const colorScheme of ['light', 'dark'] as const) {
  test('a highlight lights up only its own star, whole, in ' + colorScheme, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 1000 })
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    const keys = ['p01', 'p03', 'p04', 'p02', 'p05', 'p06']
    // The tilt follows from the ID, and decides how far each tip reaches into the next row.
    const patch = Object.fromEntries(
      keys.map((key, i) => [key, { id: '00000000-0000-4000-8000-00000000000' + i }]),
    )
    await collection(page, keys, { prices: { p02: 110 }, starred: keys, patch })
    await page.addStyleTag({ content: '.ranked { opacity: 0 }' })
    const shapes = () =>
      page.locator('.star').evaluateAll((all) =>
        all.map((star) => {
          const { x, y, width, height } = star.getBoundingClientRect()
          return [x, y, width, height]
        }),
      )
    const before = await shapes()
    let crossings = 0
    for (const index of [1, 2, 3, 4]) {
      await select(rows(page).nth(index))
      // Selecting a row must not trim, move or resize any star.
      expect(await shapes()).toEqual(before)
      const { layers, tips } = await stars(page)
      const highlight = layers[index]
      const others = layers.filter((layer) => !layer.selected && !layer.leads).map(({ fill }) => fill)
      for (const fill of others) expect(between(fill, highlight.box, highlight.fill)).toBe(false)
      for (const tip of tips) {
        const { leads, top, bottom } = layers[tip.owner]
        const where = `row ${index}, star ${tip.owner} at ${tip.x}, ${tip.y}`
        if (tip.owner === index) {
          // The rounded corners of the lime row are the only place where either can show.
          if (Math.abs(tip.y - layers[0].bottom) < 2) continue
          const limeRow = tip.y < layers[0].bottom
          expect([layers[0].box, layers[0].fill].includes(tip.color), where).toBe(limeRow)
          if (!limeRow) expect(tip.color, where).toBe(highlight.fill)
        } else if (tip.y > highlight.top + 1 && tip.y < highlight.bottom - 1) {
          crossings++
          expect(between(tip.color, highlight.box, highlight.fill), where + ' is ' + tip.color).toBe(true)
        }
        if (leads && (tip.y < top || tip.y > bottom)) expect(tip.color, where).not.toBe(layers[0].fill)
      }
    }
    // Without neighbors reaching into the highlight, the checks above would prove nothing.
    expect(crossings).toBeGreaterThan(10)
  })
}

test.describe('touch swipes', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 520 } })

  test('a finger can swipe, cancel and scroll without selecting the row', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Touch sequences use the Chromium DevTools Protocol')
    await comparison(page)
    const cdp = await page.context().newCDPSession(page)
    async function swipe(name: string, dx: number, dy = 0, end = 'touchEnd') {
      // A short screen can have part of the list scrolled away under the heading.
      await row(page, name).scrollIntoViewIfNeeded()
      const box = (await row(page, name).locator('.name').boundingBox())!
      const x = dx > 0 ? 60 : 280
      const y = box.y + box.height / 2
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      for (let i = 1; i <= 8; i++) {
        const point = { x: x + (dx * i) / 8, y: y + (dy * i) / 8 }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] })
      }
      await cdp.send('Input.dispatchTouchEvent', { type: end as 'touchEnd', touchPoints: [] })
    }
    await swipe(quark, 120, 0, 'touchCancel')
    await expect(row(page, quark)).not.toHaveAttribute('data-starred')
    await swipe(quark, 120)
    await expect(row(page, quark)).toHaveAttribute('data-starred')
    await swipe(ja, 120)
    await expect(row(page, ja)).not.toHaveAttribute('data-starred')
    await swipe(ja, -160)
    await expect(row(page, ja)).toHaveCount(0)
    await expect(activeRow(page).locator('.name')).toHaveText(arla)
    await button(page, 'Undo').tap()
    await expect(row(page, ja)).toHaveCount(1)
    await swipe(ja, 20, -90)
    await expect.poll(() => page.locator('.rank-list').evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
    await expect(activeRow(page).locator('.name')).toHaveText(arla)
    await expect(page.locator('.row[data-starred]')).toHaveCount(1)
  })
})
