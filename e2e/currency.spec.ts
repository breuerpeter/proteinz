import { expect, test, type Page } from '@playwright/test'
import {
  activeRow,
  arla,
  collection,
  finishPrice,
  ja,
  limit,
  openMore,
  openProduct,
  priceTile,
  row,
  rows,
  save,
  select,
  setPrice,
  submitCode,
  typePrice,
} from './labels'
import { button, dialog, exportBackup, field, positions, wheel, settled } from './navigation'

const feed = 'https://api.frankfurter.dev/v2/providers/ecb/rates'
const rate = (quote: string, rate: number) => ({ base: 'EUR', quote, rate, date: '2024-02-29' })
const rates = [rate('USD', 1.25), rate('JPY', 150)]
const answer = (page: Page, json: object[]) => page.route(feed, (route) => route.fulfill({ json }))

async function switchTo(page: Page, code: string, note?: string) {
  await button(page, 'Settings').click()
  const menu = field(page, 'Currency')
  await menu.selectOption(code)
  await expect(menu).toHaveValue(code)
  if (note) await expect(dialog(page)).toContainText(note)
  await button(page, 'Close').click()
  await expect(page.locator('main .rate-note')).toHaveCount(0)
}

test('another currency converts every figure and keeps the original amounts, also offline', async ({
  page,
  context,
}) => {
  let requests = 0
  await page.route('https://api.frankfurter.dev/**', (route) => {
    expect(route.request().url()).toBe(feed)
    expect(route.request().method()).toBe('GET')
    requests++
    return route.fulfill({ json: rates })
  })
  await collection(page, ['p01', 'p02'], { prices: { p02: 100 }, patch: { p01: { barcode: '96385074' } } })
  const original = await exportBackup(page)
  expect(requests).toBe(0)
  await switchTo(page, 'USD', 'ECB rates · 29 Feb 2024')
  await expect(row(page, ja).locator('.shelf')).toHaveText('$1.61 · 500 g')
  await expect(row(page, arla).locator('.shelf')).toHaveText('$1.25 · 450 g')
  await expect(activeRow(page).locator('.amount')).toHaveText('$0.63')
  await expect(row(page, ja).locator('.gap')).toHaveText('$0.13 more')
  // 161.25 cents × 49.5 ÷ 53 = 150.6
  await expect(limit(page)).toHaveText('Best value up to $1.50')
  await select(row(page, ja))
  // 125 cents × 53 ÷ 49.5 = 133.8
  await expect(limit(page)).toHaveText('Best value up to $1.33')
  await openProduct(page)
  await expect(priceTile(page)).toContainText('$1.61')
  await openMore(page)
  await expect(dialog(page)).toContainText('€1.29 on 10 Mar 2025')
  await priceTile(page).click()
  await expect(page.locator('.till')).toHaveText('$1.61')
  await expect(page.locator('.live')).toContainText('Saved as €1.29')
  await button(page, 'Done').click()
  await expect(dialog(page)).toHaveCount(0)
  expect(requests).toBe(1)
  const same = await exportBackup(page)
  expect(same.products).toEqual(original.products)
  expect(same.settings.currency).toBe('USD')
  await submitCode(page, '96385074')
  await finishPrice(page, '125')
  const updated = await exportBackup(page)
  expect(updated.products[0]).toMatchObject({ priceCurrency: 'USD', priceCents: 125 })
  expect(updated.products[1]).toEqual(original.products[1])
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await page.reload()
  await switchTo(page, 'EUR', 'Cached ECB rates · 29 Feb 2024')
  await expect(row(page, ja).locator('.shelf')).toHaveText('€1.00 · 500 g')
  await expect(page.locator('main')).not.toContainText('≈')
  expect((await exportBackup(page)).products).toEqual(updated.products)
  expect(requests).toBe(1)
})

test('without rates the original price stays, and products that convert keep working', async ({ page }) => {
  await page.route(feed, (route) => route.fulfill({ status: 503 }))
  await collection(page, ['p01', 'p04', 'p02'], { patch: { p04: { priceCurrency: 'USD' } } })
  await switchTo(page, 'USD', 'Rates unavailable')
  await setPrice(page, '125')
  const reference = row(page, ja)
  await expect(row(page, arla).locator('.amount')).toHaveText('$0.63')
  await expect(reference.locator('.shelf')).toHaveText('€1.29 · 500 g')
  await expect(reference.locator('.amount')).toHaveText('–')
  await expect(reference.locator('.gap')).toBeEmpty()
  await expect(rows(page).last().locator('.name')).toHaveText(ja)
  await settled(page)
  const before = await positions(page)
  await page.unroute(feed)
  await answer(page, rates)
  await button(page, 'Settings').click()
  await button(page, 'Retry rates').click()
  await expect(dialog(page)).toContainText('ECB rates · 29 Feb 2024')
  await button(page, 'Close').click()
  await expect(reference.locator('.gap')).toHaveText('$0.13 more')
  await settled(page)
  expect(await positions(page)).toEqual(before)
  await expect(row(page, arla).locator('.shelf')).toHaveText('$1.25 · 450 g')
})

test('yen are whole, and a label edit never stores the converted price', async ({ page }) => {
  await answer(page, rates)
  await collection(page, ['p02', 'p01'])
  const original = await exportBackup(page)
  await switchTo(page, 'JPY', 'ECB rates')
  await openProduct(page)
  await field(page, 'Name').fill('My Skyr')
  await save(page)
  expect((await exportBackup(page)).products[1]).toEqual({
    ...original.products[1],
    name: 'My Skyr',
    origins: { name: 'Edited' },
  })
  await openProduct(page)
  await priceTile(page).click()
  // 1.29 × 150 = 193.5
  await expect(page.locator('.till')).toHaveText('¥194')
  await finishPrice(page, '195')
  await expect(activeRow(page).locator('.shelf')).toHaveText('¥195 · 500 g')
  expect((await exportBackup(page)).products[1]).toMatchObject({ priceCents: 19500, priceCurrency: 'JPY' })
  await switchTo(page, 'EUR')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.30 · 500 g')
})

test('large amounts keep their slots and stay complete at every width', async ({ page }) => {
  await answer(page, [rate('IDR', 17500)])
  await collection(page, ['p01', 'p02'], { prices: { p02: 6490 } })
  await switchTo(page, 'IDR', 'ECB rates')
  await expect(activeRow(page).locator('.shelf')).toHaveText('IDR 1135750.00 · 450 g')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const clipped = () =>
    page.locator('.facts > span:first-child, .amount, .gap, .dock-limit, .target').evaluateAll((all) =>
      all
        .filter((el) => {
          const { left, right } = el.getBoundingClientRect()
          return el.scrollWidth > el.clientWidth + 1 || left < 0 || right > innerWidth
        })
        .map((el) => el.className + ': ' + el.textContent),
    )
  for (const width of [320, 375, 390, 900]) {
    await page.setViewportSize({ width, height: 640 })
    await settled(page)
    const initial = await positions(page)
    for (const key of ['Home', 'End', 'ArrowLeft']) {
      await wheel(page).press(key)
      await settled(page)
      expect(await positions(page), width + ' at ' + key).toEqual(initial)
      expect.soft(await clipped(), width + ' at ' + key).toEqual([])
    }
    await page.locator('.row:not([data-selected])').click()
    await settled(page)
    expect(await positions(page), width + ' after selecting').toEqual(initial)
    expect.soft(await clipped(), width + ' after selecting').toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  await openProduct(page)
  await priceTile(page).click()
  await page.setViewportSize({ width: 320, height: 640 })
  await typePrice(page, '1234567890')
  await expect(page.locator('.till')).toHaveText('IDR 12345678.90')
  expect(await page.locator('.till').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})
