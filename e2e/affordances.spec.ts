import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  activeRow,
  arla,
  backup,
  chooseBackup,
  comparison,
  dock,
  ja,
  openLabel,
  openMore,
  openProduct,
  openScan,
  priceTile,
  row,
  rows,
  select,
} from './labels'
import { button, dialog, field, wheel, settled } from './navigation'

test('the keyboard reaches everything on the first screen in reading order', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await comparison(page)
  const list = page.getByRole('group', { name: 'Compared with ' + arla + ' for 25 g protein' })
  await expect(list.getByRole('button')).toHaveCount(4)
  expect(await list.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(320)
  await button(page, 'Settings').focus()
  const stops = [
    wheel(page),
    field(page, 'Rank by'),
    field(page, 'Category'),
    ...(await list.getByRole('button').all()),
  ]
  for (const stop of [...stops, dock(page), button(page, 'Scan a pack')]) {
    await page.keyboard.press('Tab')
    await expect(stop).toBeFocused()
    const ring = await stop.evaluate((el) => {
      const shown = el.matches('select') ? el.parentElement! : el
      const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(shown)
      return outlineStyle !== 'none' && parseFloat(outlineWidth) >= 2 && outlineColor !== 'rgba(0, 0, 0, 0)'
    })
    expect(ring, String(stop)).toBe(true)
  }
  await row(page, ja).getByRole('button').press('Enter')
  await expect(activeRow(page).locator('.name')).toHaveText(ja)
  await expect(dialog(page)).toHaveCount(0)
  await activeRow(page).getByRole('button').press('Space')
  await expect(dialog(page)).toHaveAccessibleName(ja)
})

test('a sheet keeps focus inside and returns it to the control that opened it', async ({ page }) => {
  await comparison(page)
  for (const opener of [button(page, 'Settings'), dock(page), button(page, 'Scan a pack')]) {
    await opener.focus()
    await opener.press('Enter')
    await expect(dialog(page)).toBeVisible()
    for (let i = 0; i < 12; i++) await page.keyboard.press('Tab')
    expect(
      await page.evaluate(() => {
        const { activeElement } = document
        return activeElement === document.body || !!activeElement?.closest('dialog')
      }),
    ).toBe(true)
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    await expect(opener).toBeFocused()
  }
})

const small = (scope: Locator) =>
  scope.locator('button, a, input, select, summary, [role=slider]').evaluateAll((all) =>
    all.flatMap((el) => {
      const hit = el.closest('label') ?? el
      const { width, height } = hit.getBoundingClientRect()
      const inText = el.matches('a') && getComputedStyle(el).display === 'inline'
      if (!width || inText || el.matches('[type=file]')) return []
      // Rounding can lose a fraction of a pixel while a sheet slides in.
      return Math.min(width, height) < 43.9 ? [`${el.outerHTML.slice(0, 90)} ${width}×${height}`] : []
    }),
  )

test('every control is at least 44 px in both directions', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/')
  const body = page.locator('body')
  await settled(page)
  expect.soft(await small(body), 'first screen').toEqual([])
  await openLabel(page)
  await settled(page)
  expect.soft(await small(dialog(page)), 'label').toEqual([])
  await button(page, 'Close').click()
  await comparison(page)
  await settled(page)
  expect.soft(await small(body), 'list').toEqual([])
  await openProduct(page)
  await openMore(page)
  await field(page, 'Notes').fill('x')
  await settled(page)
  expect.soft(await small(dialog(page)), 'product').toEqual([])
  await priceTile(page).click()
  await settled(page)
  expect.soft(await small(dialog(page)), 'keypad').toEqual([])
  await button(page, 'Back').click()
  await button(page, 'Close').click()
  expect.soft(await small(page.locator('.toast')), 'message').toEqual([])
  await openScan(page)
  await field(page, 'Name or barcode').fill('skyr')
  await settled(page)
  expect.soft(await small(dialog(page)), 'search').toEqual([])
  await button(page, 'Close').click()
  await button(page, 'Settings').click()
  await settled(page)
  expect.soft(await small(dialog(page)), 'settings').toEqual([])
})

/** Text that is too faint against its own background, or against the star behind it. */
const faint = (page: Page) =>
  page.evaluate(() => {
    type Color = number[]
    const parse = (text: string): Color => {
      const context = new OffscreenCanvas(1, 1).getContext('2d')!
      context.fillStyle = text
      context.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
      return [r, g, b, a / 255]
    }
    const luminance = ([r, g, b]: Color) => {
      const [x, y, z] = [r, g, b].map((channel) => {
        const c = channel / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * x + 0.7152 * y + 0.0722 * z
    }
    const contrast = (a: Color, b: Color) => {
      const [x, y] = [luminance(a), luminance(b)]
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
    }
    const behind = (el: Element | null): Color => {
      for (; el; el = el.parentElement) {
        const color = parse(getComputedStyle(el).backgroundColor)
        if (color[3] > 0.99) return color
      }
      return [255, 255, 255, 1]
    }
    const problems: string[] = []
    const texts = document.querySelectorAll<HTMLElement>(
      '.row .name, .row .shelf span, .row .amount, .row .gap, .dock-product > *, .rank-head label',
    )
    for (const el of texts) {
      if (!el.textContent) continue
      const row = el.closest('.row')
      const box = row?.querySelector('.box')
      const own = box ? parse(getComputedStyle(box).backgroundColor) : undefined
      const grounds = [own && own[3] > 0.99 ? own : behind(el)]
      const star = row?.querySelector('.shape')
      const [a, b] = [el.getBoundingClientRect(), star?.getBoundingClientRect()]
      if (row?.hasAttribute('data-starred') && b && a.left < b.right && a.right > b.left)
        grounds.push(parse(getComputedStyle(star!).fill))
      const lowest = Math.min(...grounds.map((ground) => contrast(parse(getComputedStyle(el).color), ground)))
      if (lowest < 4.5) problems.push(`${el.className} “${el.textContent}” ${lowest.toFixed(2)}`)
    }
    return problems
  })

for (const colorScheme of ['light', 'dark'] as const) {
  test('text is readable on every row, highlight and star in ' + colorScheme, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await comparison(page)
    for (const item of await rows(page).all()) {
      await select(item)
      if ((await item.getAttribute('data-starred')) === null) {
        await openProduct(page)
        await button(page, 'Star').click()
        await button(page, 'Close').click()
      }
    }
    await expect(page.locator('.row[data-starred]')).toHaveCount(4)
    for (const index of [0, 1, 3]) {
      await select(rows(page).nth(index))
      await settled(page)
      expect.soft(await faint(page), 'row ' + index).toEqual([])
    }
  })
}

test('the longest options fit beside the arrow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await comparison(page)
  async function check(control: Locator, label?: string) {
    if (label) await control.selectOption({ label })
    await settled(page)
    const { free, inset } = await control.evaluate((el: HTMLSelectElement) => {
      const styles = getComputedStyle(el)
      const context = document.createElement('canvas').getContext('2d')!
      context.font = [styles.fontWeight, styles.fontSize, styles.fontFamily].join(' ')
      const room = el.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight)
      const icon = el.parentElement!.querySelector('svg')!.getBoundingClientRect()
      return {
        free: room - context.measureText(el.selectedOptions[0].label).width,
        inset: el.getBoundingClientRect().right - icon.right,
      }
    })
    expect.soft(free, label).toBeGreaterThanOrEqual(-1)
    expect.soft(inset, label).toBeGreaterThanOrEqual(0)
  }
  await openProduct(page)
  const category = dialog(page).getByLabel('Category', { exact: true })
  await page.setViewportSize({ width: 375, height: 740 })
  await check(category, 'Textured soy protein')
  // The narrowest screen shortens it, because the whole name is right below the title.
  await page.setViewportSize({ width: 320, height: 740 })
  await expect(dialog(page).locator('.product-category')).toHaveText('Textured soy protein')
  await openMore(page)
  await check(field(page, 'Weight basis'), 'variable weight')
  await button(page, 'Close').click()
  await openLabel(page)
  await check(field(page, 'Weight unit'), 'kg')
  await button(page, 'Close').click()
  await button(page, 'Settings').click()
  await check(field(page, 'Currency'))
})

test('the ranking menu works with the keyboard and keeps its focus', async ({ page }) => {
  await comparison(page)
  const sort = field(page, 'Rank by')
  await sort.focus()
  await page.keyboard.press('ArrowDown')
  // A styled desktop list opens first. A native one changes at once.
  if ((await sort.inputValue()) === 'cost') {
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
  }
  await expect(sort).toHaveValue('calories')
  await expect(sort).toBeFocused()
})

test('Settings explains installing, and its backup buttons share one width', async ({ page }) => {
  await comparison(page)
  await button(page, 'Settings').click()
  const sheet = dialog(page)
  await expect(sheet.getByRole('heading', { name: 'Install this app' })).toBeVisible()
  await expect(sheet.getByText(/In Safari/)).toBeVisible()
  await expect(sheet.getByText(/In Chrome/)).toBeVisible()
  await expect(sheet.getByRole('slider')).toHaveCount(0)
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 740 })
    await settled(page)
    const save = (await button(page, 'Export backup').boundingBox())!
    const choose = (await sheet.getByText('Choose backup', { exact: true }).boundingBox())!
    expect(Math.abs(save.width - choose.width)).toBeLessThan(1)
  }
  await button(page, 'Close').click()
  await chooseBackup(page, backup(['p01']))
  const confirm = button(page, 'Restore backup')
  await expect(sheet).toContainText('1 product · 14 categories')
  await field(page, 'Choose backup').focus()
  await page.keyboard.press('Tab')
  await expect(confirm).toBeFocused()
  await expect(confirm).toHaveCSS('outline-style', 'solid')
})

test('a failed offline setup can be retried in Settings and never shows on the first screen', async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.serviceWorker.register = async () => {
      throw new Error('registration blocked')
    }
  })
  await comparison(page)
  await button(page, 'Settings').click()
  await expect(dialog(page)).toContainText('Offline setup incomplete')
  await expect(button(page, 'Retry offline setup')).toBeVisible()
  await button(page, 'Close').click()
  await expect(page.locator('main')).not.toContainText('Offline setup')
  await expect(page.locator('main[data-offline]')).toHaveCount(0)
})

test('a browser without offline support says so and offers no retry', async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(Navigator.prototype, 'serviceWorker')
  })
  await comparison(page)
  await button(page, 'Settings').click()
  await expect(dialog(page).locator('.version')).toContainText(
    'This browser can’t check for updates or open proteinz offline.',
  )
  await expect(button(page, 'Retry offline setup')).toHaveCount(0)
})
