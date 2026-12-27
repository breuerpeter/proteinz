import { enterPack, activeRow, shelfInput, setPrice } from './labels'
import { expect, test, type Page } from '@playwright/test'
import { openSearch, startNextTrip } from './navigation'
import { readFile } from 'node:fs/promises'

const feed = 'https://api.frankfurter.dev/v2/providers/ecb/rates'
const rates = [
  { base: 'EUR', quote: 'USD', rate: 1.25, date: '2024-02-29' },
  { base: 'EUR', quote: 'JPY', rate: 150, date: '2024-02-29' },
]
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const reference = (page: Page) => page.locator('.ranked').filter({ hasText: 'ja! Skyr Natur' })
const arla = (page: Page) => page.locator('.ranked').filter({ hasText: 'Arla Skyr Natur' })
const positions = (page: Page) =>
  page
    .locator('.protein-ruler,.rank-head,.ranked,.offer-actions')
    .evaluateAll((nodes) => nodes.map((el) => el.getBoundingClientRect().toJSON()))
async function switchTo(page: Page, code: string) {
  await button(page, 'Settings').click()
  const menu = page.getByRole('combobox', { name: 'Currency' })
  await expect(menu).toBeVisible()
  await menu.selectOption(code)
  await expect(menu).toHaveValue(code)
  await button(page, 'Close').click()
}
async function checkRateNotice(page: Page, text: string) {
  await button(page, 'Settings').click()
  await expect(page.getByRole('dialog', { name: 'Settings' })).toContainText(text)
  await button(page, 'Close').click()
  await expect(page.locator('main .rate-note')).toHaveCount(0)
}
async function backup(page: Page) {
  await button(page, 'Settings').click()
  const download = page.waitForEvent('download')
  await button(page, 'Export backup').click()
  const file = await download
  await button(page, 'Close').click()
  return JSON.parse(await readFile(await file.path(), 'utf8'))
}
async function saveEuro(page: Page) {
  await page.goto('/')
  await enterPack(page, 'ja! Skyr Natur', '1.29', 'Save product')
  await startNextTrip(page)
  await expect(activeRow(page).locator('.name')).toHaveText('ja! Skyr Natur')
}
test('switches price entry and comparisons while retaining originals after reload and offline', async ({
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
  await saveEuro(page)
  const original = await backup(page)
  expect(requests).toBe(0)
  await switchTo(page, 'USD')
  await checkRateNotice(page, 'ECB rates · 29 Feb 2024')
  await openSearch(page)
  await page.locator('.product-row .item').filter({ hasText: 'ja! Skyr Natur' }).click()
  await expect(reference(page).locator('.shelf')).toHaveText('$1.61')
  await button(page, 'Edit label').click()
  await expect(shelfInput(page)).toHaveValue('1.61')
  await shelfInput(page).fill('1.62')
  await button(page, 'Close').click()
  await expect(reference(page).locator('.shelf')).toHaveText('$1.61')
  await enterPack(page, 'Arla Skyr Natur', '1,25', 'Save product')
  await expect(arla(page).locator('.cost')).toHaveText('$0.63')
  await expect(reference(page).locator('.pack')).toHaveText('Pay up to $1.33')
  await reference(page).click()
  await expect(arla(page).locator('.pack')).toHaveText('Pay up to $1.50')
  await expect(arla(page).locator('.delta')).toHaveText('−$0.13')
  await activeRow(page).click()
  await expect(page.getByRole('dialog')).toContainText('$1.61 (€1.29)')
  await expect(page.getByRole('dialog')).not.toContainText('≈')
  await button(page, 'Close').click()
  expect(requests).toBe(1)
  const updated = await backup(page)
  expect(updated.products[0]).toEqual(original.products[0])
  expect(updated.products[1]).toMatchObject({ priceCurrency: 'USD', priceCents: 125 })
  expect(updated.settings.currency).toBe('USD')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await page.reload()
  await checkRateNotice(page, 'Cached ECB rates · 29 Feb 2024')
  await expect(arla(page).locator('.shelf')).toHaveText('$1.25')
  await switchTo(page, 'EUR')
  await expect(arla(page).locator('.shelf')).toHaveText('€1.00')
  await expect(arla(page)).not.toContainText('≈')
  expect((await backup(page)).products).toEqual(updated.products)
  expect(requests).toBe(1)
})

test('a provider outage keeps unconvertible products available and local entry usable', async ({ page }) => {
  await page.route(feed, (route) => route.fulfill({ status: 503 }))
  await saveEuro(page)
  await switchTo(page, 'USD')
  await checkRateNotice(page, 'Rates unavailable')
  await expect(reference(page).locator('.shelf')).toHaveText('€1.29')
  await enterPack(page, 'Arla Skyr Natur', '1.25')
  await expect(arla(page).locator('.cost')).toHaveText('$0.63')
  await expect(reference(page).locator('.shelf')).toHaveText('€1.29')
  await expect(reference(page).locator('.cost')).toHaveText('—')
  await expect(reference(page).locator('.delta')).toBeEmpty()
  await expect(reference(page).locator('.difference')).toHaveText('+10')
  await page.evaluate(() => document.fonts.ready)
  const before = await positions(page)
  await page.unroute(feed)
  await page.route(feed, (route) => route.fulfill({ json: rates }))
  await button(page, 'Settings').click()
  await button(page, 'Retry rates').click()
  await expect(page.getByRole('dialog')).toContainText('ECB rates · 29 Feb 2024')
  await button(page, 'Close').click()
  await expect(reference(page).locator('.delta')).toHaveText('+$0.13')
  expect(await positions(page)).toEqual(before)
  await expect(arla(page).locator('.shelf')).toHaveText('$1.25')
})

test('whole yen pricing and changing settings during this trip preserve the entered currency', async ({
  page,
}) => {
  await page.route(feed, (route) => route.fulfill({ json: rates }))
  await saveEuro(page)
  await switchTo(page, 'JPY')
  await enterPack(page, 'Arla Skyr Natur')
  await button(page, 'Edit label').click()
  await shelfInput(page).fill('150.5')
  await expect(button(page, 'Save product')).toBeDisabled()
  await shelfInput(page).fill('150')
  await button(page, 'Use label').click()
  await reference(page).click()
  await expect(arla(page).locator('.pack')).toHaveText('Pay up to ¥180')
  await arla(page).click()
  await switchTo(page, 'EUR')
  await expect(arla(page).locator('.shelf')).toHaveText('€1.00')
  await activeRow(page).click()
  await expect(page.getByRole('dialog')).toContainText('€1.00 (¥150)')
  await button(page, 'Close').click()
  await button(page, 'Edit label').click()
  await button(page, 'Save product').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await backup(page)).products[1]).toMatchObject({ priceCurrency: 'JPY', priceCents: 15000 })
})
test('editing converted product details retains original cents and currency until price changes', async ({
  page,
}) => {
  await page.route(feed, (route) => route.fulfill({ json: rates }))
  await saveEuro(page)
  const original = (await backup(page)).products[0]
  await switchTo(page, 'JPY')
  await checkRateNotice(page, 'ECB rates · 29 Feb 2024')
  await button(page, 'Edit label').click()
  await expect(shelfInput(page)).toHaveValue('194')
  await page.getByLabel('Notes', { exact: true }).fill('Regular purchase')
  await button(page, 'Save changes').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect((await backup(page)).products[0]).toMatchObject({
    ...original,
    notes: 'Regular purchase',
    origins: { notes: 'Edited' },
  })
  await setPrice(page, '195', 'Save changes')
  expect((await backup(page)).products[0]).toMatchObject({ priceCents: 19500, priceCurrency: 'JPY' })
})
test('the list sorts available costs before products without a quote', async ({ page }) => {
  await page.route(feed, (route) => route.fulfill({ status: 503 }))
  await saveEuro(page)
  await switchTo(page, 'USD')
  await enterPack(page, 'Arla Skyr Natur', '8', 'Save product')
  await enterPack(page, 'Arla Der Cremige', '1.20', 'Save product')
  const rows = page.locator('.ranked')
  await expect(rows).toHaveCount(3)
  await expect(rows.first()).toContainText('Arla Der Cremige')
  await expect(rows.last()).toContainText('€1.29')
})
test('a wider cost in rupiah keeps the rows still after a price edit', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 750 })
  await page.route(feed, (route) =>
    route.fulfill({ json: [{ base: 'EUR', quote: 'IDR', rate: 18672, date: '2024-02-29' }] }),
  )
  await saveEuro(page)
  await enterPack(page, 'Arla Skyr Natur', '1.10', 'Save product')
  await switchTo(page, 'IDR')
  await expect(arla(page).locator('.shelf')).toHaveText('IDR 20539.20')
  await page.evaluate(() => document.fonts.ready)
  await setPrice(page, '20000.00', 'Save changes')
  const before = await positions(page)
  // 60,000 × 25 g / 49.5 g per pack.
  await setPrice(page, '60000.00', 'Save changes')
  await expect(arla(page).locator('.cost')).toHaveText('IDR 30303.03')
  expect(await positions(page)).toEqual(before)
})
test('large converted prices keep their slots through target changes and reference switches', async ({
  page,
}) => {
  await page.route(feed, (route) =>
    route.fulfill({ json: [{ base: 'EUR', quote: 'IDR', rate: 17500, date: '2024-02-29' }] }),
  )
  await saveEuro(page)
  await enterPack(page, 'Bodylab Whey Protein Bio', '64.90', 'Save product')
  await switchTo(page, 'IDR')
  await expect(activeRow(page).locator('.shelf')).toHaveText('IDR 1135750.00')
  await page.evaluate(() => document.fonts.ready)
  const ruler = page.getByRole('slider', { name: 'Grams of protein' })
  const clipped = () =>
    page
      .locator('.ranked .cost,.ranked .delta,.ranked .pack,.ranked .pack-facts')
      .evaluateAll((nodes) =>
        nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.textContent),
      )
  for (const width of [320, 375, 390, 900]) {
    await page.setViewportSize({ width, height: 640 })
    const initial = await positions(page)
    for (const key of ['Home', 'End', 'ArrowLeft']) {
      await ruler.press(key)
      expect(await positions(page), width + ' at ' + key).toEqual(initial)
      expect.soft(await clipped(), width + ' at ' + key).toEqual([])
    }
    await page.locator('.ranked[aria-current=false]').click()
    expect(await positions(page)).toEqual(initial)
    expect.soft(await clipped(), width + ' after selecting').toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
})
