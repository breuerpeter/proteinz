import { comparison, enterPack } from './labels'
import { test, expect, type Locator, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const select = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true })

async function checkSurface(row: Locator, start: Locator, end: Locator) {
  const box = (await row.boundingBox())!
  const left = (await start.boundingBox())!
  const right = (await end.boundingBox())!
  expect(left.x - box.x).toBeGreaterThanOrEqual(10)
  expect(box.x + box.width - right.x - right.width).toBeGreaterThanOrEqual(10)
  const radii = await row.evaluate((el) => {
    const s = getComputedStyle(el)
    return [
      s.borderTopLeftRadius,
      s.borderTopRightRadius,
      s.borderBottomLeftRadius,
      s.borderBottomRightRadius,
    ]
  })
  expect(new Set(radii).size).toBe(1)
  expect(parseFloat(radii[0])).toBeGreaterThan(0)
}

test('selecting a product insets the highlight without moving rows or opening the keyboard', async ({
  page,
}) => {
  await comparison(page)
  const rows = page.locator('.ranked')
  await expect(rows).toHaveCount(4)
  await page.evaluate(() => document.fonts.ready)
  const boxes = () =>
    rows.evaluateAll((items) =>
      items.map((row) => {
        const { x, y, width, height } = row.getBoundingClientRect()
        return [row.dataset.id, x, y, width, height]
      }),
    )
  const baseline = await boxes()
  for (const row of await rows.all()) {
    if ((await row.getAttribute('aria-current')) !== 'true') await row.click()
    await expect(row).toHaveAttribute('aria-current', 'true')
    await expect(row).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await checkSurface(row, row.locator('.name'), row.locator('.cost'))
    await expect(page.locator('input:focus')).toHaveCount(0)
    expect(await boxes()).toEqual(baseline)
  }
})

test('fixed pack facts stay left of the aligned portion figures at every target', async ({ page }) => {
  await comparison(page)
  await page.evaluate(() => document.fonts.ready)
  const ruler = page.getByRole('slider', { name: 'Grams of protein' })
  const rows = page.locator('.ranked')
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    const coordinates = () =>
      rows.evaluateAll((items) =>
        items.map((row) => {
          const rect = (name: string) => row.querySelector(name)!.getBoundingClientRect()
          const left = rect('.identity'),
            right = rect('.numbers')
          return {
            id: row.dataset.id,
            gap: right.left - left.right,
            rowHeight: row.getBoundingClientRect().height,
            pack: [left.x, left.y, left.width, left.height],
            portion: ['.cost', '.kcal', '.portion'].map((selector) => [
              rect(selector).right,
              rect(selector).top,
            ]),
            facts: row.querySelector('.pack-facts')!.textContent,
            limit: row.querySelector('.pack')!.textContent,
          }
        }),
      )
    const before = await coordinates()
    expect(before).toHaveLength(4)
    for (const { gap, rowHeight, portion } of before) {
      expect(gap).toBeGreaterThanOrEqual(0)
      expect(rowHeight).toEqual(before[0].rowHeight)
      for (const [x] of portion) expect(x).toBeCloseTo(before[0].portion[0][0], 0)
    }
    for (const [key, grams] of [
      ['Home', '1'],
      ['End', '100'],
      ['ArrowLeft', '99'],
    ]) {
      await ruler.press(key)
      await expect(ruler).toHaveAttribute('aria-valuenow', grams)
      expect(await coordinates()).toEqual(before)
    }
  }
})

test('boxed selects reserve space for an inset arrow, including narrow weight fields', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/')
  async function check(name: string) {
    const field = select(page, name)
    await expect(field.locator('..').locator('svg')).toBeVisible()
    // Sample both boxes in the same frame while the sheet slides into view.
    const { inset, offset, padding } = await field.evaluate((el) => {
      const field = el.getBoundingClientRect()
      const icon = el.parentElement!.querySelector('svg')!.getBoundingClientRect()
      return {
        inset: field.right - icon.right,
        offset: icon.y + icon.height / 2 - field.y - field.height / 2,
        padding: parseFloat(getComputedStyle(el).paddingRight),
      }
    })
    expect(inset).toBeGreaterThanOrEqual(10)
    expect(offset).toBeCloseTo(0, 0)
    expect(padding).toBeGreaterThanOrEqual(32)
  }
  await button(page, 'Settings').click()
  await check('Currency')
  await button(page, 'Close').click()
  await enterPack(page)
  await button(page, 'Edit label').click()
  await check('Category')
  await check('Weight basis')
  for (const [name, label] of [
    ['Weight basis', 'variable weight'],
    ['Category', 'Textured soy protein'],
  ]) {
    const control = select(page, name)
    await control.selectOption({ label })
    const fits = await control.evaluate((field: HTMLSelectElement) => {
      const styles = getComputedStyle(field)
      const context = document.createElement('canvas').getContext('2d')!
      context.font = [styles.fontWeight, styles.fontSize, styles.fontFamily].join(' ')
      const available = field.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight)
      return context.measureText(field.selectedOptions[0].label).width <= available
    })
    expect(fits, label + ' should fit beside the chevron').toBe(true)
  }
})

test('desktop option lists have insets, keyboard selection and Escape dismissal', async ({ page }) => {
  await page.goto('/')
  test.skip(
    !(await page.evaluate(
      () =>
        CSS.supports('appearance', 'base-select') &&
        CSS.supports('selector(::picker(select))') &&
        matchMedia('(hover: hover) and (pointer: fine)').matches,
    )),
  )
  const target = select(page, 'Rank by')
  await target.click()
  const option = target.locator('option').last()
  await expect(option).toBeVisible()
  const [left, right] = await option.evaluate((el) => {
    const s = getComputedStyle(el)
    return [parseFloat(s.paddingLeft), parseFloat(s.paddingRight)]
  })
  expect(Math.min(left, right)).toBeGreaterThanOrEqual(10)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(target).toHaveValue('calories')
  await expect(target).toBeFocused()
  await button(page, 'Settings').click()
  const currency = select(page, 'Currency')
  await currency.click()
  await expect(currency.locator('option').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(currency).toBeVisible()
  await expect(currency).toHaveValue('EUR')
  await button(page, 'Close').click()
  await page.setViewportSize({ width: 950, height: 890 })
  await enterPack(page)
  await button(page, 'Edit label').click()
  for (const name of ['Category', 'Weight basis']) {
    const field = select(page, name)
    const before = await field.inputValue()
    await field.click()
    await expect(field.locator('option:checked')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(field).toBeVisible()
    await expect(field).toHaveValue(before)
  }
})
