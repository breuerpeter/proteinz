import { enterPack, activeRow, shelfInput, setPrice } from './labels'
import { test, expect, type Page } from '@playwright/test'
import { addProduct, discard, expectEmptyFooter, expectUncovered, openSearch } from './navigation'

const code = '034000470693'
const normalized = '0034000470693'
const hit = { code: normalized, product_name_de: 'Test Skyr', quantity: '450 g' }
const label = {
  ...hit,
  nutrition_data_per: '100g',
  price: 99,
  nutriments: { proteins_100g: 11, 'energy-kcal_100g': 63, fiber_100g: 0 },
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true })

async function typeBarcode(page: Page) {
  await addProduct(page).click()
  await button(page, 'Scan barcode').click()
  await field(page, 'Barcode').fill(code)
  await button(page, 'Use barcode').click()
}

test('submitting a search needs no confirmation, imports only the chosen label and never imports a price', async ({
  page,
}) => {
  const calls: unknown[] = []
  await page.route('**/api/off/*', (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    calls.push([req.method(), path, req.postDataJSON()])
    return route.fulfill({
      json: path.endsWith('search') ? { products: [hit, { ...hit, code }] } : { product: label },
    })
  })
  await page.goto('/')
  const dialogs: string[] = []
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message())
    return dialog.dismiss()
  })
  await openSearch(page)
  const input = page.getByRole('searchbox')
  await input.pressSequentially('Test Skyr')
  expect(calls).toEqual([])
  await expect(page.getByText('No local matches.')).toHaveCount(0)
  await input.press('Enter')
  const result = page.getByRole('button', { name: /Test Skyr.*Unknown brand/ })
  await expect(result).toHaveCount(1)
  await expect(page.getByText('No local matches.')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Open Food Facts' })).toHaveAttribute(
    'href',
    'https://world.openfoodfacts.org/',
  )
  await expect(page.getByText('Check the label.', { exact: false })).toHaveCount(0)
  expect(calls).toEqual([['POST', '/api/off/search', { query: 'Test Skyr', page: 1 }]])
  await result.click()
  await expect(activeRow(page).locator('.name')).toHaveText('Test Skyr')
  expect(calls[1]).toEqual(['POST', '/api/off/product', { code: normalized }])
  await expect(page.locator('.dial')).not.toContainText('Open Food Facts')
  await expect(page.locator('.dial a')).toHaveCount(0)
  await expect(activeRow(page).locator('.shelf')).toHaveText('No price')
  await setPrice(page, '1.10')
  await expect(activeRow(page).locator('.cost')).toHaveText('€0.56')
  await discard(page)
  await expectEmptyFooter(page)
  expect(calls).toHaveLength(2)
  expect(dialogs).toEqual([])
  await button(page, 'Settings').click()
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /Online lookup/i })).toHaveCount(0)
  const productData = page.locator('section.settings').filter({ hasText: 'Product data' })
  await expect(productData).toHaveText(/Submitted searches and unknown barcodes go to Open Food Facts/)
  await expect(productData.getByRole('link', { name: 'Open Food Facts' })).toHaveAttribute(
    'href',
    'https://world.openfoodfacts.org/',
  )
  expect((await productData.innerText()).match(/Open Food Facts/g)).toHaveLength(1)
  await expect(productData).not.toContainText('Data from')
})

test('one product credit survives edits and a reload, with explanations on the nutrition rows', async ({
  page,
}) => {
  const converted = { ...label, nutriments: { proteins_100g: 11, 'energy-kj_100g': 263.592 } }
  await page.route('**/api/off/product', (route) => route.fulfill({ json: { product: converted } }))
  await page.goto('/')
  await typeBarcode(page)
  await button(page, 'Edit label').click()
  await field(page, 'Name').fill('Edited Skyr')
  await shelfInput(page).fill('1.10')
  await button(page, 'Save product').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await typeBarcode(page)
  await expect(activeRow(page).locator('.name')).toHaveText('Edited Skyr')
  await expect(activeRow(page).locator('.kcal')).toHaveText('143 kcal')
  await expect(page.locator('.dial')).not.toContainText('Open Food Facts')
  await expect(page.locator('.dial a')).toHaveCount(0)
  await activeRow(page).click()
  await expect(page.getByRole('link', { name: 'Open Food Facts' })).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Open Food Facts' })).toHaveAttribute(
    'href',
    'https://world.openfoodfacts.org/product/' + normalized,
  )
  await expect(page.getByRole('link', { name: 'ODbL' })).toHaveCount(1)
  await expect(page.getByText(/Data from|Check the label\.|· Edited|· Category estimate/)).toHaveCount(0)
  await expect(page.getByText(/Imported /)).toBeVisible()
  await expect(page.getByText(/converted from kJ/i)).toBeVisible()
  const help = button(page, 'About DIAAS')
  await expect(help).toHaveAttribute('aria-expanded', 'false')
  await help.press('Enter')
  await expect(help).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByText(/estimates use the selected category/i)).toBeVisible()
  await button(page, 'About DIAAS confidence').click()
  await expect(page.getByText(/toward 100/)).toBeVisible()
  await button(page, 'About Adjusted DIAAS').click()
  await expect(page.getByText(/neutral/i)).toBeVisible()
  await button(page, 'About Leucine').click()
  await expect(page.getByText(/estimates use the selected category/i)).toBeVisible()
})

test('manually corrected leucine keeps its own help and source without lookup credits', async ({ page }) => {
  await page.goto('/')
  await enterPack(page, 'Bodylab')
  await button(page, 'Edit label').click()
  await field(page, 'Source URL (HTTPS)').fill('https://www.bodylab24.de/products/whey-protein-bio-1000g')
  await field(page, 'Leucine (mg/g protein)').fill('115')
  await button(page, 'Use label').click()
  await expect(page.getByRole('link', { name: 'Open Food Facts' })).toHaveCount(0)
  await activeRow(page).click()
  await expect(page.getByRole('link', { name: /Product source/ })).toHaveAttribute(
    'href',
    'https://www.bodylab24.de/products/whey-protein-bio-1000g',
  )
  await expect(page.getByText('115 mg/g protein')).toBeVisible()
  await button(page, 'About Leucine').click()
  await expect(page.getByText(/you edited/i)).toBeVisible()
})

test('a submitted name keeps the local match and shows online results without a separate search step', async ({
  page,
}) => {
  const calls: unknown[] = []
  await page.route('**/api/off/*', (route) => {
    calls.push(route.request().postDataJSON())
    return route.fulfill({ json: { products: [hit] } })
  })
  await page.goto('/')
  await enterPack(page, 'Arla Skyr Natur', '1.10', 'Save product')
  await openSearch(page)
  const input = page.getByRole('searchbox')
  await input.fill('Arla Skyr Natur')
  const local = page.locator('.product-row').filter({ hasText: 'Arla Skyr Natur' })
  await expect(local).toBeVisible()
  expect(calls).toEqual([])
  const submit = button(page, 'Search Open Food Facts')
  await expect(submit).toBeInViewport()
  await submit.click()
  await expect(page.getByRole('button', { name: /Test Skyr.*Unknown brand/ })).toBeVisible()
  await expect(local).toBeVisible()
  await button(page, 'Clear search').click()
  await expect(input).toBeFocused()
  await expect(page.getByText('Test Skyr')).toHaveCount(0)
  await button(page, 'Close').click()
  await enterPack(page, 'ja! Skyr Natur', '1.29', 'Save product')
  await button(page, 'Search products').click()
  await expect(input).toHaveValue('')
  await input.fill('quark')
  await input.press('Enter')
  await expect(page.locator('.ranked')).toHaveCount(1)
  await expect(activeRow(page).locator('.name')).toHaveText('ja! Skyr Natur')
  expect(calls).toEqual([{ query: 'Arla Skyr Natur', page: 1 }])
})

// Keep the response pending until the shopper edits or cancels the lookup.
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
  await typeBarcode(page)
  const request = await pending
  const cancelled = page.waitForEvent('requestfailed', { predicate: (req) => req === request })
  return async () => {
    release()
    await cancelled
    expect(calls).toBe(1)
  }
}

test('starting with the price cancels lookup without moving the fields', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  const release = await holdLookup(page)
  const amount = field(page, 'Shelf price (EUR)')
  await expectUncovered(amount)
  const fields = () =>
    page
      .locator('.quick-label input')
      .evaluateAll((inputs) => inputs.map((input) => input.getBoundingClientRect().toJSON()))
  const before = await fields()
  await amount.fill('1.')
  await release()
  expect(await fields()).toEqual(before)
  await amount.fill('1.19')
  expect(await fields()).toEqual(before)
  await expect(page.getByRole('dialog')).toContainText(code)
})

test('an edit during lookup wins over a late response and keeps the original code', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  const release = await holdLookup(page)
  await expect(page.getByRole('dialog')).toContainText(code)
  await expectUncovered(button(page, 'Cancel lookup'))
  await expectUncovered(field(page, 'Protein (g)'))
  await field(page, 'Protein (g)').fill('20')
  await release()
  await expect(field(page, 'Protein (g)')).toHaveValue('20')
  await expect(button(page, 'Cancel lookup')).toHaveCount(0)
  await button(page, 'Full label').click()
  await expect(field(page, 'Barcode')).toHaveValue(code)
  await expect(field(page, 'Protein (g)')).toHaveValue('20')
  await expect(field(page, 'Usable grams')).toHaveValue('')
})

for (const action of ['Full label', 'Search products']) {
  test(
    action + ' cancels a pending barcode request without importing the late response',
    async ({ page }) => {
      await page.goto('/')
      const release = await holdLookup(page)
      await button(page, action).click()
      await release()
      if (action === 'Search products') {
        await expect(page.getByRole('searchbox')).toBeVisible()
        await button(page, 'Enter manually').click()
        await button(page, 'Full label').click()
      }
      await expect(field(page, 'Barcode')).toHaveValue(action === 'Full label' ? code : '')
      await expect(field(page, 'Name')).toHaveValue('')
    },
  )
}

test('a partial import opens the detailed editor with the known fields filled in', async ({ page }) => {
  await page.route('**/api/off/product', (route) => route.fulfill({ json: { product: hit } }))
  await page.goto('/')
  await typeBarcode(page)
  await expect(field(page, 'Name')).toHaveValue('Test Skyr')
  await expect(field(page, 'Barcode')).toHaveValue(code)
  await expect(field(page, 'Usable grams')).toHaveValue('450')
  await expect(field(page, 'Protein (g)')).toHaveValue('')
})

for (const failure of ['network', '429', '404']) {
  test('failed barcode lookup preserves editable manual fields — ' + failure, async ({ page }) => {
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
    await typeBarcode(page)
    const lookup = button(page, 'Look up barcode online')
    await expect(
      page.getByText(failure === '429' ? /Try again in/ : /Enter the label manually/i),
    ).toBeVisible()
    await expect(page.getByRole('dialog')).toContainText(code)
    await expect(field(page, 'Name')).toHaveCount(0)
    await expectUncovered(field(page, 'Protein on the label'))
    await expectUncovered(button(page, 'Full label'))
    await button(page, 'Full label').click()
    await expectUncovered(field(page, 'Barcode'))
    await expectUncovered(lookup)
    if (failure === '429') await lookup.click()
    await expect(field(page, 'Barcode')).toHaveValue(code)
    await field(page, 'Name').fill('My Skyr')
    await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: 'Skyr' })
    await field(page, 'Usable grams').fill('450')
    await field(page, 'Protein (g)').fill('11')
    await field(page, 'Energy (kcal)').fill('63')
    await shelfInput(page).fill('1.10')
    await button(page, 'Save product').click()
    await expect(activeRow(page).locator('.cost')).toHaveText('€0.56')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.reload()
    await typeBarcode(page)
    await expect(activeRow(page).locator('.name')).toHaveText('My Skyr')
    await expect(activeRow(page).locator('.shelf')).toHaveText('€1.10')
    expect(calls).toBe(1)
  })
}

test('a failed search barcode becomes a quick trip label and rescans locally without a duplicate', async ({
  page,
}) => {
  const calls: string[] = []
  await page.route('**/api/off/product', (route) => {
    calls.push(route.request().postDataJSON().code)
    return route.fulfill({ status: 404, json: {} })
  })
  await page.goto('/')
  await openSearch(page)
  await page.getByRole('searchbox').fill(code)
  await button(page, 'Use barcode').click()
  await expect(page.getByText(/No match\./)).toBeVisible()
  await expect(page.getByRole('dialog')).toContainText(code)
  await field(page, 'Protein (g)').fill('20')
  await field(page, 'Shelf price (EUR)').fill('1.50')
  await button(page, 'Use label').click()
  await expect(activeRow(page).locator('.name')).toHaveText('Pack 1')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.50')
  await enterPack(page)
  await page.reload()
  await typeBarcode(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(activeRow(page).locator('.name')).toHaveText('Pack 1')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.50')
  await button(page, 'Edit label').click()
  await expect(field(page, 'Barcode')).toHaveValue(code)
  await expect(field(page, 'Protein (g)')).toHaveValue('20')
  await button(page, 'Close').click()
  await expect(page.locator('.ranked')).toHaveCount(2)
  expect(calls).toEqual([code])
})

test('cancelling an unknown barcode keeps the original trip comparison and clears the code', async ({
  page,
}) => {
  await page.goto('/')
  await enterPack(page, 'ja! Skyr Natur', '1.29')
  await enterPack(page, 'Arla Skyr Natur', '1.10')
  const release = await holdLookup(page)
  await button(page, 'Cancel lookup').click()
  await release()
  await expect(page.getByRole('dialog')).toContainText(code)
  await button(page, 'Close').click()
  await expect(activeRow(page).locator('.name')).toHaveText('Arla Skyr Natur')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.10')
  await expect(page.locator('.ranked').filter({ hasText: 'ja! Skyr Natur' }).locator('.delta')).toHaveText(
    '+€0.05',
  )
  await addProduct(page).click()
  await button(page, 'Enter manually').click()
  await expect(page.getByRole('dialog')).not.toContainText(code)
  await button(page, 'Full label').click()
  await expect(field(page, 'Barcode')).toHaveValue('')
})

test('lookup fills missing fields while retaining prior package corrections', async ({ page }) => {
  await page.route('**/api/off/product', (route) => route.fulfill({ json: { product: label } }))
  await page.goto('/')
  await openSearch(page)
  await button(page, 'Enter manually').click()
  await button(page, 'Full label').click()
  await field(page, 'Barcode').fill(code)
  await field(page, 'Name').fill('Different label')
  await field(page, 'Usable grams').fill('500')
  await button(page, 'Look up barcode online').click()
  await expect(activeRow(page).locator('.name')).toHaveText('Different label')
  await expect(page.locator('.dial')).not.toContainText('Open Food Facts')
  await activeRow(page).click()
  await expect(page.getByRole('link', { name: 'Open Food Facts' })).toBeVisible()
  await button(page, 'Close').click()
  const edit = button(page, 'Edit label')
  if (await edit.isVisible()) await edit.click()
  await expect(field(page, 'Usable grams')).toHaveValue('500')
  await expect(field(page, 'Protein (g)')).toHaveValue('11')
  await expect(field(page, 'Barcode')).toBeVisible()
  await expect(field(page, 'Barcode')).toHaveValue(code)
  await expect(shelfInput(page)).toHaveValue('')
})

test('a successful lookup keeps an invalid optional nutrient editable with prior corrections intact', async ({
  page,
}) => {
  await page.route('**/api/off/product', (route) => route.fulfill({ json: { product: label } }))
  await page.goto('/')
  await addProduct(page).click()
  await button(page, 'Enter manually').click()
  await button(page, 'Full label').click()
  await field(page, 'Name').fill('Different label')
  await shelfInput(page).fill('1.10')
  await field(page, 'Salt (g)').fill('101')
  await field(page, 'Barcode').fill(code)
  await button(page, 'Look up barcode online').click()
  await expect(field(page, 'Protein (g)')).toHaveValue('11')
  await expect(field(page, 'Name')).toHaveValue('Different label')
  await expect(shelfInput(page)).toHaveValue('1.10')
  await expect(field(page, 'Salt (g)')).toBeVisible()
  await expect(field(page, 'Salt (g)')).toHaveValue('101')
  await expect(field(page, 'Salt (g)')).toHaveAttribute('aria-invalid', 'true')
  await expect(button(page, 'Save product')).toBeDisabled()
  await expect(button(page, 'Use label')).toBeDisabled()
  await field(page, 'Salt (g)').fill('0.12')
  await expect(button(page, 'Save product')).toBeEnabled()
})

test('lookup in Edit leaves a trip pack untouched until the shopper applies the edit', async ({ page }) => {
  await page.route('**/api/off/product', (route) => route.fulfill({ json: { product: label } }))
  await page.goto('/')
  await enterPack(page, 'Arla Skyr Natur', '1.10')
  for (const amount of ['1.', '1.29']) {
    await button(page, 'Edit label').click()
    await shelfInput(page).fill(amount)
    await field(page, 'Barcode').fill(code)
    await button(page, 'Look up barcode online').click()
    await expect(field(page, 'Fiber (g)')).toHaveValue('0')
    await expect(activeRow(page).locator('.shelf')).toHaveText('€1.10')
    if (amount === '1.') {
      await expect(button(page, 'Use label')).toBeDisabled()
      await button(page, 'Close').click()
      await page.reload()
      await expect(activeRow(page).locator('.shelf')).toHaveText('€1.10')
    } else {
      await button(page, 'Use label').click()
      await expect(activeRow(page).locator('.shelf')).toHaveText('€1.29')
    }
  }
})

for (const [name, value] of [
  ['Shelf price (EUR)', '1.'],
  ['Source URL (HTTPS)', 'http://example.org'],
]) {
  test('lookup in Add requires correction of an invalid ' + name, async ({ page }) => {
    await page.route('**/api/off/product', (route) => route.fulfill({ json: { product: label } }))
    await page.goto('/')
    await addProduct(page).click()
    await button(page, 'Enter manually').click()
    await button(page, 'Full label').click()
    await field(page, name).fill(value)
    await field(page, 'Barcode').fill(code)
    await button(page, 'Look up barcode online').click()
    await expect(field(page, 'Protein (g)')).toHaveValue('11')
    await expect(field(page, name)).toHaveValue(value)
    if (name.startsWith('Source')) {
      await button(page, 'Use label').click()
      await expect(field(page, name)).toBeFocused()
    } else {
      await expect(button(page, 'Use label')).toBeDisabled()
    }
    await expect(activeRow(page).locator('.name')).toHaveText('Greek yogurt')
  })
}

test('a successful lookup returning the original pack weight keeps the copy open for correction', async ({
  page,
}) => {
  await page.route('**/api/off/product', (route) => route.fulfill({ json: { product: label } }))
  await page.goto('/')
  await enterPack(page, 'Arla Skyr Natur', '1.10', 'Save product')
  await addProduct(page).click()
  await button(page, 'Scan barcode').click()
  await button(page, 'Copy for another size').click()
  await shelfInput(page).fill('2.20')
  await field(page, 'Barcode').fill(code)
  await button(page, 'Look up barcode online').click()
  await expect(field(page, 'Usable grams')).toHaveValue('450')
  await expect(field(page, 'Usable grams')).toHaveAttribute('aria-invalid', 'true')
  await expect(shelfInput(page)).toHaveValue('2.20')
  await expect(button(page, 'Save product')).toBeDisabled()
  await expect(button(page, 'Use label')).toBeDisabled()
  await field(page, 'Usable grams').fill('900')
  await expect(button(page, 'Save product')).toBeEnabled()
})

test.describe('touch barcode lookup', () => {
  // Keep the mocked barcode response under the browser test's control in WebKit.
  test.use({ hasTouch: true, isMobile: true, serviceWorkers: 'block' })

  test('a complete lookup opens the product without focusing its price', async ({ page }) => {
    await page.route('**/api/off/product', (route) => route.fulfill({ json: { product: label } }))
    await page.goto('/')
    await typeBarcode(page)
    await expect(activeRow(page).locator('.name')).toHaveText('Test Skyr')
    await expect(activeRow(page).locator('.shelf')).toHaveText('No price')
    await expect(page.locator('input:focus')).toHaveCount(0)
    await button(page, 'Edit label').tap()
    await shelfInput(page).tap()
    await expect(shelfInput(page)).toBeFocused()
  })
})

test.describe('regional product results', () => {
  // WebKit can route fetches through the service worker before Playwright can fulfill the provider mock.
  test.use({ locale: 'fr-CA', serviceWorkers: 'block' })

  test('localizes product names, ranks a local match first and opens the exact imported code', async ({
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
      if (req.url().endsWith('search')) {
        return route.fulfill({ json: { products: [imported, local] } })
      }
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
    await openSearch(page)
    await page.getByRole('searchbox').fill('yaourt')
    await page.getByRole('searchbox').press('Enter')
    const results = page.locator('.remote .item')
    await expect(results.locator('b')).toHaveText(['Yaourt du Québec', 'Yaourt de Paris'])
    await results.last().click()
    await expect(activeRow(page).locator('.name')).toHaveText('Yaourt de Paris')
    await expect(activeRow(page).locator('.shelf')).toHaveText('No price')
    await setPrice(page, '3,00')
    await expect(activeRow(page).locator('.cost')).toHaveText('CAD 1,50')
    await expect(activeRow(page)).not.toContainText(/NaN|0 kcal/)
    await button(page, 'Edit label').click()
    await expect(field(page, 'Barcode')).toHaveValue(imported.code)
    await expect(field(page, 'Energy (kcal)')).toHaveValue('')
    expect(languages).toEqual(['fr,en', 'fr,en'])
  })
})
