import { expect, test, type Page } from '@playwright/test'
import {
  activeRow,
  addPack,
  arla,
  collection,
  dock,
  fillLabel,
  finishPrice,
  openMore,
  openProduct,
  openScan,
  row,
  rows,
  save,
  submitCode,
} from './labels'
import { button, dialog, expectUncovered, field, prompts } from './navigation'

const code = '034000470693'
const normalized = '0034000470693'
const hit = { code: normalized, product_name_de: 'Test Skyr', quantity: '450 g' }
const label = {
  ...hit,
  nutrition_data_per: '100g',
  price: 99,
  nutriments: { proteins_100g: 11, 'energy-kcal_100g': 63, fiber_100g: 0 },
}
const found = (page: Page, product: object = label) =>
  page.route('**/api/off/product', (route) => route.fulfill({ json: { product } }))

test('a search imports only the chosen label, asks nothing and never imports a price', async ({ page }) => {
  const calls: unknown[] = []
  await page.route('**/api/off/*', (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    calls.push([req.method(), path, req.postDataJSON()])
    return route.fulfill({
      json: path.endsWith('search') ? { products: [hit, { ...hit, code }] } : { product: label },
    })
  })
  const messages = prompts(page)
  await page.goto('/')
  await openScan(page)
  const input = field(page, 'Name or barcode')
  await input.pressSequentially('Test Skyr')
  expect(calls).toEqual([])
  await input.press('Enter')
  const result = page.getByRole('button', { name: /Test Skyr.*Unknown brand/ })
  await expect(result).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Open Food Facts' })).toHaveAttribute(
    'href',
    'https://world.openfoodfacts.org/',
  )
  expect(calls).toEqual([['POST', '/api/off/search', { query: 'Test Skyr', page: 1 }]])
  await result.click()
  await expect(dialog(page)).toHaveAccessibleName('Test Skyr')
  await expect(page.locator('.till')).toHaveText('€0.00')
  await finishPrice(page, '110')
  await expect(activeRow(page).locator('.amount')).toHaveText('€0.56')
  expect(calls.slice(1)).toEqual([['POST', '/api/off/product', { code: normalized }]])
  await expect(page.locator('main')).not.toContainText('Open Food Facts')
  await button(page, 'Settings').click()
  const productData = page.locator('section.settings').filter({ hasText: 'Product data' })
  await expect(productData).toHaveText(/Submitted searches and unknown barcodes go to Open Food Facts/)
  expect((await productData.innerText()).match(/Open Food Facts/g)).toHaveLength(1)
  expect(messages).toEqual([])
})

test('an imported label keeps one credit through edits and a reload', async ({ page }) => {
  // 263.592 kJ ÷ 4.184 = 63 kcal
  await found(page, { ...label, nutriments: { proteins_100g: 11, 'energy-kj_100g': 263.592 } })
  await page.goto('/')
  await submitCode(page, code)
  await finishPrice(page, '110')
  await openProduct(page)
  await field(page, 'Name').fill('Edited Skyr')
  await save(page)
  await page.reload()
  await expect(activeRow(page).locator('.name')).toHaveText('Edited Skyr')
  await expect(page.locator('.dock-facts')).toHaveText('143 kcal · 227 g to eat')
  await openProduct(page)
  await openMore(page)
  const credit = page.getByRole('link', { name: 'Open Food Facts' })
  await expect(credit).toHaveCount(1)
  await expect(credit).toHaveAttribute('href', 'https://world.openfoodfacts.org/product/' + normalized)
  await expect(page.getByRole('link', { name: 'ODbL' })).toHaveCount(1)
  await expect(page.getByText('Energy converted from kJ')).toBeVisible()
  await expect(field(page, 'Barcode')).toHaveValue(code)
  // A page that the shopper types is a link of their own. This label did not come from it.
  const typed = 'https://world.openfoodfacts.org/product/20005122'
  await field(page, 'Source link').fill(typed)
  await save(page)
  await openProduct(page)
  await openMore(page)
  await expect(credit).toHaveAttribute('href', 'https://world.openfoodfacts.org/')
  await expect(page.getByRole('link', { name: 'Open the source link' })).toHaveAttribute('href', typed)
})

test('a manual product shows its own source link and no lookup credit', async ({ page }) => {
  await collection(page, ['p02'])
  await openProduct(page)
  await openMore(page)
  const url = field(page, 'Source link')
  await url.fill('http://example.org')
  await button(page, 'Save').click()
  await expect(url).toBeFocused()
  await expect(page.getByRole('alert')).toHaveText('Enter a valid HTTPS link without credentials.')
  await url.fill('https://example.org/skyr')
  await save(page)
  await openProduct(page)
  await openMore(page)
  await expect(page.getByRole('link', { name: 'Open the source link' })).toHaveAttribute(
    'href',
    'https://example.org/skyr',
  )
  await expect(page.getByRole('link', { name: 'Open Food Facts' })).toHaveCount(0)
})

test('the own list answers at once, and an online search adds to it', async ({ page, context }) => {
  const calls: unknown[] = []
  await page.route('**/api/off/*', (route) => {
    calls.push(route.request().postDataJSON())
    return route.fulfill({ json: { products: [hit] } })
  })
  await collection(page, ['p02', 'p01'])
  await openScan(page)
  const input = field(page, 'Name or barcode')
  await input.fill('arla')
  const local = dialog(page).getByRole('button', { name: new RegExp(arla) })
  await expect(local).toBeVisible()
  expect(calls).toEqual([])
  await button(page, 'Search').click()
  await expect(page.getByRole('button', { name: /Test Skyr/ })).toBeVisible()
  await expect(local).toBeVisible()
  await button(page, 'Clear').click()
  await expect(input).toBeFocused()
  await expect(page.getByText('Test Skyr')).toHaveCount(0)
  await input.fill('a')
  await input.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('Type at least 2 letters.')
  await context.setOffline(true)
  await input.fill('nothing here')
  await input.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('Offline. Only your own list can be searched.')
  await input.fill('arla')
  await input.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
  expect(calls).toEqual([{ query: 'arla', page: 1 }])
})

test('a failed search says why and can be repeated', async ({ page }) => {
  await page.route('**/api/off/search', (route) => route.abort('failed'))
  await page.goto('/')
  await openScan(page)
  const input = field(page, 'Name or barcode')
  await input.fill('skyr')
  await input.press('Enter')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(input).toHaveValue('skyr')
  await page.unroute('**/api/off/search')
  await page.route('**/api/off/search', (route) => route.fulfill({ json: { products: [] } }))
  await button(page, 'Search').click()
  await expect(page.getByText('No matches on this page.')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

/** Keeps the response pending until the shopper has moved on. */
async function holdLookup(page: Page) {
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let calls = 0
  await page.route('**/api/off/product', async (route) => {
    calls++
    await gate
    await route.fulfill({ json: { product: label } })
  })
  const pending = page.waitForRequest('**/api/off/product')
  await submitCode(page, code)
  const request = await pending
  await expect(page.getByText(`Looking up ${code}…`)).toBeVisible()
  const cancelled = page.waitForEvent('requestfailed', { predicate: (req) => req === request })
  return async () => {
    release()
    await cancelled
    expect(calls).toBe(1)
  }
}

test('typing the label during a lookup keeps the barcode and ignores the late answer', async ({ page }) => {
  await page.goto('/')
  const release = await holdLookup(page)
  await button(page, 'No barcode? Type the label').click()
  await fillLabel(page, 'Per pack', '20')
  await release()
  await expect(dialog(page)).toHaveAccessibleName('Copy the label')
  await expect(field(page, 'Protein, g')).toHaveValue('20')
  await expect(dialog(page)).toContainText(code)
  await button(page, 'Next: price').click()
  await finishPrice(page, '150')
  await openProduct(page)
  await openMore(page)
  await expect(field(page, 'Barcode')).toHaveValue(code)
  await expect(page.getByRole('link', { name: 'Open Food Facts' })).toHaveCount(0)
})

for (const action of ['Cancel', 'Close']) {
  test(action + ' ends a lookup, and its late answer changes nothing', async ({ page }) => {
    await collection(page, ['p01', 'p02'])
    const release = await holdLookup(page)
    await button(page, action).click()
    await release()
    if (action === 'Cancel') {
      // The code stays for a correction.
      await expect(field(page, 'Name or barcode')).toHaveValue(code)
      await button(page, 'No barcode? Type the label').click()
      await expect(dialog(page)).not.toContainText(code)
      await button(page, 'Close').click()
    }
    await expect(dialog(page)).toHaveCount(0)
    await expect(rows(page)).toHaveCount(2)
    await expect(activeRow(page).locator('.name')).toHaveText(arla)
    await expect(page.locator('.toast')).toHaveCount(0)
  })
}

test('an incomplete import shows what is missing and then asks for the price', async ({ page }) => {
  await found(page, hit)
  await page.goto('/')
  await submitCode(page, code)
  await expect(field(page, 'Name')).toHaveValue('Test Skyr')
  await expect(field(page, 'Pack weight (g)')).toHaveValue('450')
  const protein = field(page, 'Protein (g)')
  await expect(protein).toHaveValue('')
  await expect(protein).toHaveAttribute('aria-invalid', 'true')
  await button(page, 'Next: price').click()
  await expect(protein).toBeFocused()
  await protein.fill('11')
  await button(page, 'Next: price').click()
  await finishPrice(page, '110')
  await expect(activeRow(page).locator('.amount')).toHaveText('€0.56')
})

test('an import with implausible energy is shown before it can join the list', async ({ page }) => {
  await found(page, { ...label, nutriments: { proteins_100g: 11, 'energy-kcal_100g': 15 } })
  await page.goto('/')
  await submitCode(page, code)
  await expect(field(page, 'Energy (kcal)')).toHaveValue('15')
  await button(page, 'Next: price').click()
  await expect(page.getByRole('alert')).toContainText('15 kcal is low for 11 g protein')
  await field(page, 'Energy (kcal)').fill('63')
  await button(page, 'Next: price').click()
  await finishPrice(page, '110')
  await expect(page.locator('.dock-facts')).toHaveText('143 kcal · 227 g to eat')
})

for (const failure of ['network', '429', '404']) {
  test(
    'a lookup that ends in ' + failure + ' leaves a usable label for the same barcode',
    async ({ page }) => {
      let calls = 0
      await page.route('**/api/off/product', (route) => {
        calls++
        if (failure === 'network') return route.abort('failed')
        return route.fulfill({
          status: Number(failure),
          json: {},
          headers: failure === '429' ? { 'Retry-After': '60' } : {},
        })
      })
      await page.setViewportSize({ width: 320, height: 640 })
      await page.goto('/')
      await submitCode(page, code)
      await expect(dialog(page)).toHaveAccessibleName('Copy the label')
      await expect(dialog(page)).toContainText(code)
      if (failure === '429') await expect(page.getByText(/Try again in/)).toBeVisible()
      await expectUncovered(field(page, 'Protein, g'))
      await fillLabel(page, 'Per 100 g', '11', '450')
      await expectUncovered(button(page, 'Next: price'))
      await button(page, 'Next: price').click()
      await finishPrice(page, '110')
      await expect(activeRow(page).locator('.amount')).toHaveText('€0.56')
      await page.reload()
      // A known barcode needs no second lookup and never makes a second product.
      await submitCode(page, code)
      await expect(dialog(page)).toHaveAccessibleName('Pack 1')
      await button(page, 'Close').click()
      await expect(rows(page)).toHaveCount(1)
      expect(calls).toBe(1)
    },
  )
}

test('a lookup from the product sheet keeps edited fields and waits for Save', async ({ page }) => {
  await found(page)
  await collection(page, ['p02'], {
    patch: { p02: { name: 'Different label', grams: 500, origins: { name: 'Edited', grams: 'Edited' } } },
  })
  await openProduct(page)
  await openMore(page)
  await field(page, 'Salt (g)').fill('101')
  await field(page, 'Barcode').fill(code)
  await button(page, 'Fill in from this barcode').click()
  await expect(field(page, 'Fiber (g)')).toHaveValue('0')
  await expect(field(page, 'Name')).toHaveValue('Different label')
  await expect(field(page, 'Pack weight (g)')).toHaveValue('500')
  await expect(field(page, 'Salt (g)')).toHaveValue('101')
  await button(page, 'Save').click()
  await expect(field(page, 'Salt (g)')).toBeFocused()
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.99 · 500 g')
  await button(page, 'Close').click()
  await page.reload()
  await openProduct(page)
  await openMore(page)
  await expect(field(page, 'Barcode')).toHaveValue('')
  await field(page, 'Barcode').fill(code)
  await button(page, 'Fill in from this barcode').click()
  await expect(field(page, 'Fiber (g)')).toHaveValue('0')
  await save(page)
  await submitCode(page, code)
  await expect(dialog(page)).toHaveAccessibleName('Different label')
})

test('a copy for another size rejects the original weight, even from a lookup', async ({ page }) => {
  await found(page)
  await collection(page, ['p02'], { prices: { p02: 110 }, patch: { p02: { barcode: '96385074' } } })
  await openProduct(page)
  await button(page, 'Copy for another size').click()
  await expect(dialog(page)).toHaveAccessibleName('Another size')
  const weight = field(page, 'Pack weight (g)')
  await expect(weight).toHaveValue('')
  await expect(weight).toHaveAttribute('placeholder', 'Was 450')
  await expect(dialog(page).getByRole('button', { name: /^Shelf price/ })).toContainText('Add')
  await openMore(page)
  await expect(field(page, 'Barcode')).toHaveValue('')
  await field(page, 'Barcode').fill(code)
  await button(page, 'Fill in from this barcode').click()
  await expect(weight).toHaveValue('450')
  await expect(page.getByRole('alert')).toHaveText('Enter a different pack weight.')
  await button(page, 'Next: price').click()
  await expect(weight).toBeFocused()
  await weight.fill('900')
  await button(page, 'Next: price').click()
  await finishPrice(page, '200')
  await expect(rows(page).locator('.shelf')).toHaveText(['€2.00 · 900 g', '€1.10 · 450 g'])
  await expect(activeRow(page).locator('.shelf')).toHaveText('€2.00 · 900 g')
})

test('a barcode that another product already has links to that product', async ({ page }) => {
  await collection(page, ['p01', 'p02'], { patch: { p01: { barcode: normalized } } })
  await openProduct(page)
  await openMore(page)
  await field(page, 'Barcode').fill(code)
  await expect(page.getByRole('alert')).toHaveText('ja! Skyr Natur already has this barcode.')
  await button(page, 'Open ja! Skyr Natur').click()
  await expect(dialog(page)).toHaveAccessibleName('ja! Skyr Natur')
  await button(page, 'Close').click()
  await button(page, 'Undo').click()
  await expect(dialog(page)).toHaveAccessibleName(arla)
  await openMore(page)
  await expect(field(page, 'Barcode')).toHaveValue(code)
})

test.describe('on touch', () => {
  // Keep the mocked barcode response under the browser test's control in WebKit.
  test.use({ hasTouch: true, isMobile: true, serviceWorkers: 'block' })

  test('a complete lookup opens the keypad and no other keyboard', async ({ page }) => {
    await found(page)
    await page.goto('/')
    await submitCode(page, code)
    await expect(page.locator('.keys')).toBeVisible()
    await expect(page.locator('input:focus')).toHaveCount(0)
    for (const digit of ['1', '1', '0']) await button(page, digit).tap()
    await expect(page.locator('.till')).toHaveText('€1.10')
    await button(page, 'Done').tap()
    await expect(activeRow(page).locator('.amount')).toHaveText('€0.56')
  })
})

test.describe('regional results', () => {
  // WebKit can route fetches through the service worker before Playwright can fulfill the provider mock.
  test.use({ locale: 'fr-CA', serviceWorkers: 'block' })

  test('names are localized, a local product comes first and the chosen code is imported', async ({
    page,
  }) => {
    const languages: string[] = []
    const imported = {
      code: '96385074',
      product_name: { fr: 'Yaourt de Paris', en: 'Paris yogurt' },
      countries: ['en:france'],
    }
    const local = {
      code: normalized,
      product_name: { fr: 'Yaourt du Québec', en: 'Québec yogurt' },
      countries: ['en:canada'],
    }
    await page.route('**/api/off/*', (route) => {
      const req = route.request()
      languages.push(req.headers()['accept-language'])
      if (req.url().endsWith('search')) return route.fulfill({ json: { products: [imported, local] } })
      return route.fulfill({
        json: {
          product: {
            code: req.postDataJSON().code,
            product_name_fr: 'Yaourt de Paris',
            product_name_en: 'Paris yogurt',
            quantity: '500 g',
            nutrition_data_per: '100g',
            nutriments: { proteins_100g: 10 },
          },
        },
      })
    })
    await page.goto('/')
    await openScan(page)
    await field(page, 'Name or barcode').fill('yaourt')
    await field(page, 'Name or barcode').press('Enter')
    const results = dialog(page).getByRole('button', { name: /Yaourt/ })
    await expect(results.locator('b')).toHaveText(['Yaourt du Québec', 'Yaourt de Paris'])
    await results.last().click()
    await finishPrice(page, '300')
    await expect(activeRow(page).locator('.amount')).toHaveText('CAD 1,50')
    await expect(dock(page)).not.toContainText('kcal')
    await openProduct(page)
    await expect(field(page, 'Energy (kcal)')).toHaveValue('')
    await openMore(page)
    await expect(field(page, 'Barcode')).toHaveValue(imported.code)
    expect(languages).toEqual(['fr,en', 'fr,en'])
  })
})

test('a manual pack and a scanned one compare with each other', async ({ page }) => {
  await found(page)
  await page.goto('/')
  await addPack(page, '49.5', '129')
  await submitCode(page, code)
  // Both packs hold 49.5 g of protein, so the limit is the other price.
  await expect(page.locator('.live')).toHaveText('Best value up to €1.29')
  await finishPrice(page, '110')
  await expect(row(page, 'Pack 1').locator('.gap')).toHaveText('€0.10 more')
})
