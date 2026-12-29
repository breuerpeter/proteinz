import { randomUUID } from 'node:crypto'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  activeRow,
  arla,
  backup,
  collection,
  comparison,
  dock,
  drag,
  failNextWrite,
  hold,
  holdNextWrite,
  ja,
  openLabel,
  openMore,
  openProduct,
  openScan,
  priceTile,
  quark,
  restore,
  row,
  rows,
  save,
  select,
  setPrice,
  submitCode,
} from './labels'
import {
  button,
  comeBack,
  dialog,
  expectFirstRun,
  expectUncovered,
  field,
  settled,
  stored,
} from './navigation'
import { another, change, linkTo, newId, offer, receive, skyr, take, waiting } from './shared-link'

const names = (page: Page) => rows(page).locator('.name')
const ticked = (page: Page) => page.locator('.row[data-ticked] .name')
const toast = (page: Page) => page.locator('.toast')
const box = (page: Page, name: string) => offer(page).getByRole('checkbox', { name })
const copied = (page: Page) => page.evaluate(() => navigator.clipboard.readText())
/** A complete label from the online lookup. */
const found = (code: string) => ({
  ...{ code, product_name: 'Looked up', quantity: '500 g', nutrition_data_per: '100g' },
  nutriments: { proteins_100g: 11, 'energy-kcal_100g': 65, fiber_100g: 0.4 },
})

/** Every lookup waits until the returned function is called. */
async function holdLookups(page: Page) {
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/api/off/product', async (route) => {
    await held
    await route.fulfill({ json: { product: found('4337256114837') } }).catch(() => {})
  })
  return answer
}

/** Record what reaches the phone's share menu. Each given error ends one attempt. */
async function mockShareMenu(page: Page, ...errors: string[]) {
  await page.addInitScript((errors) => {
    const shared: ShareData[] = []
    Object.assign(window, { shared })
    navigator.share = async (data) => {
      shared.push(data!)
      const error = errors.shift()
      if (error) throw new DOMException('Not shared', error)
    }
  }, errors)
  return () => page.evaluate(() => Reflect.get(window, 'shared') as ShareData[])
}

test('several products travel in one message and arrive with their price, date and category', async ({
  page,
  browser,
}) => {
  const shared = await mockShareMenu(page, 'AbortError')
  const content = backup(['p02', 'p01', 'p04'], {
    prices: { p04: 0 },
    starred: ['p01'],
    patch: { p01: { category: 500, retailer: 'REWE', notes: 'Top shelf' } },
  })
  const breakfast = { ...content.categories.at(-1)!, id: 500, name: 'Breakfast' }
  await page.goto('/')
  await restore(page, { ...content, categories: [...content.categories, breakfast] })
  const before = await stored(page)
  await hold(row(page, ja))
  await row(page, quark).click()
  await button(page, 'Share').click()
  await expect.poll(async () => (await shared()).length).toBe(1)
  // Leaving the menu is not a failure, and the products are still ticked for another try.
  await expect(ticked(page)).toHaveText([ja, quark])
  await expect(page.getByRole('alert')).toHaveCount(0)
  await button(page, 'Share').click()
  await expect(dock(page)).toBeVisible()
  await expect(ticked(page)).toHaveCount(0)
  expect(await stored(page)).toEqual(before)

  const [{ text }, sent] = await shared()
  expect(sent).toEqual({ text })
  const [title, link, ...rest] = text!.split('\n')
  expect(title).toBe(ja + ', ' + quark)
  expect(rest).toEqual([])
  expect(link.startsWith(new URL(page.url()).origin + '/#import=')).toBe(true)
  expect(link).toMatch(/#import=[\w+/]+&v=1$/)

  const phone = await browser.newContext({ locale: 'en-IE' })
  try {
    const friend = await phone.newPage()
    await friend.goto(link)
    await expect(offer(friend).getByRole('checkbox', { checked: true })).toHaveCount(2)
    await expect(offer(friend)).toContainText('500 g · 10 Mar 2025 · REWE')
    await button(offer(friend), 'Save 2 products').click()
    await expect(names(friend)).toHaveText([ja, quark])
    await expect(activeRow(friend).locator('.name')).toHaveText(ja)
    const { products, categories, starred } = await stored(friend)
    const { id: category, name: _, basis: __, ...quality } = categories.at(-1)!
    expect(categories.at(-1)!.name).toBe('Breakfast')
    const original = (name: string) => ({
      ...before.products.find((p) => p.name === name)!,
      ...{ starterId: null, url: '', notes: '', origins: expect.any(Object) },
    })
    expect(products).toEqual([{ ...original(ja), category, ...quality }, original(quark)])
    expect(products.map((p) => [p.priceCents, p.priceConfirmedAt])).toEqual([
      [before.products[1].priceCents, '2025-03-10T12:00:00.000Z'],
      [0, null],
    ])
    expect(starred).toEqual([])
  } finally {
    await phone.close()
  }
})

test('without a share menu the product sheet copies a link to the stored label', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.addInitScript(() => {
    delete (Navigator.prototype as { share?: unknown }).share
  })
  await comparison(page)
  await openProduct(page)
  await field(page, 'Name').fill('Half a name')
  await expect(button(page, 'Share')).toBeDisabled()
  await field(page, 'Name').fill(arla)
  await expect(button(page, 'Share')).toBeEnabled()
  await button(page, 'Close').click()
  await drag(row(page, ja), -200)
  await expect(rows(page)).toHaveCount(3)
  await openProduct(page)
  await button(page, 'Share').click()
  await expect(dialog(page)).toHaveCount(0)
  // The message leaves the deletion before it open to Undo.
  await expect(toast(page)).toHaveText([ja + ' deletedUndo', 'Link copied'])
  await button(page, 'Undo').click()
  await expect(rows(page)).toHaveCount(4)
  const link = await copied(page)
  await page.goto('about:blank')
  await page.goto(link)
  await expect(offer(page)).toContainText('Already on your list')
  await expect(offer(page)).toContainText(arla + 'No changes')
})

test('too many products or a failing share menu say so and keep the ticks', async ({ page }) => {
  const shared = await mockShareMenu(page, 'NotAllowedError')
  await take(page, ...Array.from({ length: 40 }, (_, i) => another('Skyr ' + randomUUID(), { 16: 101 + i })))
  await expect(rows(page)).toHaveCount(40)
  // The cheapest one is selected, so the list starts at the top.
  await expectUncovered(rows(page).first())
  await hold(rows(page).first())
  await button(page, 'Select all').click()
  await button(page, 'Share').click()
  await expect(page.getByRole('alert')).toHaveText('That is too much for one link. About 20 products fit.')
  await expect(ticked(page)).toHaveCount(40)
  expect(await shared()).toEqual([])
  await button(page, 'Select none').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(button(page, 'Share')).toBeDisabled()
  for (const i of [0, 1, 2, 3, 4]) await rows(page).nth(i).click()
  await button(page, 'Share').click()
  await expect(page.getByRole('alert')).toHaveText('Could not share. Try again.')
  await expect(ticked(page)).toHaveCount(5)
  await button(page, 'Share').click()
  await expect(ticked(page)).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect((await shared())[1].text).toMatch(/^Skyr \S+, Skyr \S+, Skyr \S+ and 2 more\n/)
})

test('a share menu that finishes late leaves rows ticked and a sheet opened meanwhile alone', async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.share = () => new Promise((resolve) => Object.assign(window, { finish: resolve }))
  })
  await comparison(page)
  /** Press Share, do something else in the app, and only then finish the menu. */
  async function shareDuring(meanwhile: () => Promise<unknown>) {
    await button(page, 'Share').click()
    await page.waitForFunction(() => 'finish' in window)
    await meanwhile()
    await page.evaluate(() => {
      const { finish } = window as { finish?: () => void }
      delete (window as { finish?: () => void }).finish
      finish!()
    })
    await page.waitForTimeout(200)
  }
  await hold(row(page, ja))
  await shareDuring(() => row(page, arla).click())
  await expect(ticked(page)).toHaveText([arla, ja])
  await shareDuring(async () => {
    await button(page, 'Stop selecting').click()
    await openProduct(page)
  })
  await shareDuring(() => field(page, 'Name').fill('Half a name'))
  await expect(field(page, 'Name')).toHaveValue('Half a name')
})

test('a product that changed in another tab is shared only as the shopper sees it', async ({
  page,
  context,
}) => {
  const shared = await mockShareMenu(page)
  await take(page, change({ 3: '' }))
  await openProduct(page)
  const other = await context.newPage()
  await other.goto('/')
  await setPrice(other, '89')
  // The star is the first change here that meets the newer list, and storing it takes a while.
  const finish = await holdNextWrite(page)
  await button(page, 'Star').click()
  await expect(row(page, ja)).toContainText('€0.89')
  await expect(button(page, 'Share')).toBeDisabled()
  await finish()
  await expect(dialog(page).getByRole('alert')).toContainText('This product changed in another tab.')
  await expect(priceTile(page)).toContainText('€1.29')
  await expect(button(page, 'Share')).toBeDisabled()
  await button(page, 'Use the newer version').click()
  await expect(priceTile(page)).toContainText('€0.89')
  await button(page, 'Share').click()
  await expect(dialog(page)).toHaveCount(0)
  const [{ text }] = await shared()
  await page.goto('about:blank')
  await page.goto(text!.split('\n')[1])
  await expect(offer(page)).toContainText(ja + 'No changes')
})

test('Share never sends a price that changed while the app was in the background', async ({
  page,
  context,
}) => {
  const shared = await mockShareMenu(page)
  await take(page, change({ 3: '' }))
  await openProduct(page)
  const other = await context.newPage()
  await other.goto('/')
  await setPrice(other, '89')
  await comeBack(page)
  await expect(dialog(page).getByRole('alert')).toContainText('This product changed in another tab.')
  await expect(button(page, 'Share')).toBeDisabled()
  await button(page, 'Use the newer version').click()
  await button(page, 'Share').click()
  await expect(dialog(page)).toHaveCount(0)
  const [{ text }] = await shared()
  await take(page, another('Bar'))
  await receive(page, text!.split('\n')[1])
  await expect(offer(page)).toContainText(ja + 'No changes')
})

test('a price is shared with its latest stored date', async ({ page, context, browser }) => {
  const shared = await mockShareMenu(page)
  await take(page, skyr)
  await openProduct(page)
  const other = await context.newPage()
  await other.goto(linkTo(change({ 18: Date.parse('2026-12-20T10:00:00Z') })))
  await box(other, ja).check()
  await button(offer(other), 'Save product').click()
  await expect(dialog(other)).toHaveCount(0)
  // The star is the first change here that meets the newer list. The same price is no conflict.
  await button(page, 'Star').click()
  await expect.poll(async () => (await stored(page)).starred).toHaveLength(1)
  await expect(dialog(page).getByRole('alert')).toHaveCount(0)
  await button(page, 'Share').click()
  await expect(dialog(page)).toHaveCount(0)
  const [{ text }] = await shared()
  const phone = await browser.newContext({ locale: 'en-IE' })
  try {
    const friend = await phone.newPage()
    await friend.goto(text!.split('\n')[1])
    await expect(offer(friend)).toContainText('500 g · 20 Dec 2026 · REWE')
  } finally {
    await phone.close()
  }
})

test('a barcode lookup stops when its product has been shared', async ({ page }) => {
  await mockShareMenu(page)
  const answer = await holdLookups(page)
  await take(page, skyr)
  await openProduct(page)
  await openMore(page)
  await button(page, 'Fill in from this barcode').click()
  await expect(button(page, 'Looking up…')).toBeVisible()
  await button(page, 'Share').click()
  await expect(dialog(page)).toHaveCount(0)
  await button(page, 'Settings').click()
  answer()
  await page.waitForTimeout(300)
  await expect(page.locator('dialog[open]')).toHaveCount(1)
  await expect(dialog(page)).toHaveAccessibleName('Settings')
})

test('a link on a new device stores the product only after Save', async ({ page }) => {
  await page.goto(linkTo(skyr))
  await expect(box(page, ja)).toBeChecked()
  await expect(offer(page)).toContainText('500 g · 12 Dec 2026 · REWE')
  await expect(offer(page)).toContainText('€1.29')
  // An update can reload the app at launch.
  await page.reload()
  await button(offer(page), 'Save product').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page).toHaveURL('/')
  await expect(names(page)).toHaveText([ja])
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.29 · 500 g')
  expect(await stored(page)).toMatchObject({
    products: [
      {
        id: '0b5af1de-8c3d-4c5e-9f00-112233445566',
        barcode: '4337256114837',
        saturatedFat: '<0.1',
        priceCents: 129,
        priceConfirmedAt: '2026-12-12T10:00:00.000Z',
        retailer: 'REWE',
        notes: '',
      },
    ],
    starred: [],
  })
  await page.reload()
  await expect(names(page)).toHaveText([ja])
  await expect(dialog(page)).toHaveCount(0)
})

test('a dismissed offer stores nothing, stays away and can be opened again', async ({ page }) => {
  await page.goto(linkTo(skyr))
  await expect(offer(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await expect(page).toHaveURL('/')
  await page.reload()
  await expectFirstRun(page)
  await expect(dialog(page)).toHaveCount(0)
  await receive(page, linkTo(skyr))
  await expect(offer(page)).toBeVisible()
})

test('a link tapped during an edit waits for Save and compares with what was just entered', async ({
  page,
}) => {
  await take(page, change({ 3: '' }))
  await openProduct(page)
  await field(page, 'Energy (kcal)').fill('66')
  await openMore(page)
  // This field is far below the notice.
  await field(page, 'Notes').fill('Lower shelf')
  await receive(page, linkTo(change({ 3: '', 16: 119 })))
  await expectUncovered(waiting(page))
  await expect(offer(page)).toHaveCount(0)
  await button(page, 'Save').click()
  await expect(offer(page).getByRole('row', { name: /^Energy/ })).toHaveText('Energy66 kcal65 kcal')
  await box(page, ja).check()
  await button(offer(page), 'Save product').click()
  await expect(dialog(page)).toHaveCount(0)
  expect((await stored(page)).products).toMatchObject([{ priceCents: 119, kcal: 65, notes: 'Lower shelf' }])
})

test('a link waits for a half-entered label, and Undo still returns that label afterwards', async ({
  page,
}) => {
  await page.goto('/')
  await openLabel(page)
  await field(page, 'Protein, g').fill('54')
  await receive(page, linkTo(skyr))
  await expectUncovered(waiting(page))
  await expect(field(page, 'Protein, g')).toHaveValue('54')
  await expect(offer(page)).toHaveCount(0)
  await button(page, 'Close').click()
  await expect(box(page, ja)).toBeChecked()
  // The offer would cover the message and its time to undo.
  await expect(toast(page)).toHaveCount(0)
  await button(offer(page), 'Save product').click()
  await expect(toast(page)).toContainText('Label discarded')
  await button(page, 'Undo').click()
  await expect(field(page, 'Protein, g')).toHaveValue('54')
  await expect(waiting(page)).toHaveCount(0)
})

for (const [tap, then] of [
  ['on Save', [ja, 'Bar']],
  ['outside the sheet', [ja]],
  ['on Save of an earlier offer', [ja, 'Bar']],
] as const) {
  test('a double tap ' + tap + ' leaves the offer that follows undecided', async ({ page }) => {
    await page.clock.install()
    await take(page, change({ 3: '' }))
    if (tap === 'on Save of an earlier offer') await receive(page, linkTo(another('Earlier')))
    else {
      await openProduct(page)
      await field(page, 'Energy (kcal)').fill('66')
      await receive(page, linkTo(another('Bar')))
      await expect(waiting(page)).toBeVisible()
    }
    await settled(page)
    const save = dialog(page).getByRole('button', { name: /^Save/ })
    // Save takes a real tap now, so an earlier offer no longer ignores them.
    await save.click({ trial: true })
    const { x, y, width, height } = (await save.boundingBox())!
    const [left, top] = tap === 'outside the sheet' ? [20, 20] : [x + width / 2, y + height / 2]
    // From here only the test moves the clock, however slow the machine is.
    await page.clock.pauseAt(Date.now() + 60_000)
    if (tap === 'on Save of an earlier offer') await receive(page, linkTo(another('Bar')))
    else await page.mouse.click(left, top)
    await expect(box(page, 'Bar')).toBeChecked()
    await page.mouse.click(left, top)
    await page.clock.runFor(499)
    await page.mouse.click(left, top)
    await page.waitForTimeout(200)
    await expect(offer(page)).toBeVisible()
    await page.clock.runFor(1)
    await expect(page.locator('[data-quiet]')).toHaveCount(0)
    await page.mouse.click(left, top)
    await expect(dialog(page)).toHaveCount(0)
    expect((await stored(page)).products.map((p) => p.name)).toEqual(then)
  })
}

test('Undo returns the star, category and notes of a product that a link has brought back', async ({
  page,
}) => {
  const own = { barcode: '4337256114837', notes: 'Top shelf' }
  await collection(page, ['p04', 'p01'], { starred: ['p01'], patch: { p01: own } })
  const [, { category }] = (await stored(page)).products
  await drag(row(page, ja), -200)
  await expect(activeRow(page).locator('.name')).toHaveText(quark)
  // The sender keeps it in another category and has seen another price.
  await receive(page, linkTo(change({ 4: category + 1, 16: 119 })))
  await button(offer(page), 'Save product').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator('.row[data-starred]')).toHaveCount(0)
  await button(page, 'Undo').click()
  await expect(page.locator('.row[data-starred] .name')).toHaveText([ja])
  await expect(activeRow(page).locator('.name')).toHaveText(ja)
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.19 · 500 g')
  await expect
    .poll(async () => (await stored(page)).products)
    .toMatchObject([
      { name: quark },
      { name: ja, category, notes: 'Top shelf', priceCents: 119, retailer: 'REWE' },
    ])
  await expect(toast(page)).toHaveCount(0)
})

test('Select several lets a waiting link go first', async ({ page }) => {
  await take(page, change({ 3: '' }), another('Bar'))
  await openProduct(page)
  await field(page, 'Name').fill('Half a name')
  await receive(page, linkTo(another('New')))
  await expect(waiting(page)).toBeVisible()
  await button(page, 'Select several').click()
  await expect(box(page, 'New')).toBeChecked()
  await expect(ticked(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await expect(toast(page)).toContainText('Changes discarded')
  await expect(ticked(page)).toHaveText([ja])
  await page.keyboard.press('Escape')
  await expect(ticked(page)).toHaveCount(0)
  await expect(dock(page)).toBeVisible()
})

test('a link waits for facts that a lookup has just filled in', async ({ page }) => {
  await page.route('**/api/off/product', (route) =>
    route.fulfill({ json: { product: found('4337256114837') } }),
  )
  await take(page, skyr)
  await openProduct(page)
  await openMore(page)
  await button(page, 'Fill in from this barcode').click()
  await expect(field(page, 'Fiber (g)')).toHaveValue('0.4')
  await receive(page, linkTo(another('Bar')))
  await expectUncovered(waiting(page))
  await expect(offer(page)).toHaveCount(0)
  await button(page, 'Save').click()
  await expect(box(page, 'Bar')).toBeChecked()
  expect((await stored(page)).products).toMatchObject([{ fiber: 0.4 }])
})

test('a link closes any sheet without changes and ends selecting', async ({ page }) => {
  await page.route('**/api/off/product', (route) =>
    route.fulfill({ json: { product: found('4006381333931') } }),
  )
  await take(page, change({ 3: '' }), another('Bar'))
  for (const open of [
    () => openProduct(page),
    async () => {
      await openProduct(page)
      await priceTile(page).click()
    },
    () => openScan(page),
    () => openLabel(page),
    // Nothing is typed yet on the keypad of a scanned pack.
    async () => {
      await submitCode(page, '4006381333931')
      await expect(dialog(page)).toContainText('Looked up')
    },
    () => button(page, 'Settings').click(),
    () => hold(row(page, 'Bar')),
  ]) {
    await open()
    await receive(page, linkTo(skyr))
    await expect(offer(page)).toBeVisible()
    await expect(page.locator('dialog[open]')).toHaveCount(1)
    await button(offer(page), 'Close').click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(dock(page)).toBeVisible()
  }
})

test('a barcode lookup stops when a link opens', async ({ page }) => {
  const answer = await holdLookups(page)
  await page.goto('/')
  await submitCode(page, '4337256114837')
  await expect(dialog(page)).toContainText('Looking up')
  await receive(page, linkTo(skyr))
  await button(offer(page), 'Save product').click()
  await expect(dialog(page)).toHaveCount(0)
  answer()
  await page.waitForTimeout(300)
  await expect(dialog(page)).toHaveCount(0)
  await expect(names(page)).toHaveText([ja])
})

test('an edit made in two tabs is settled before a waiting link opens', async ({ page, context }) => {
  await take(page, change({ 3: '' }))
  await openProduct(page)
  await field(page, 'Name').fill('My Skyr')
  const other = await context.newPage()
  await other.goto('/')
  await openProduct(other)
  await field(other, 'Name').fill('Their Skyr')
  await save(other)
  await receive(page, linkTo(another('Bar')))
  await button(page, 'Save').click()
  await expect(page.getByRole('alert')).toContainText('This product changed in another tab.')
  await expect(waiting(page)).toBeVisible()
  await expect(offer(page)).toHaveCount(0)
  await button(page, 'Keep mine').click()
  await button(page, 'Save').click()
  await expect(box(page, 'Bar')).toBeChecked()
  await expect(offer(page).getByRole('alert')).toHaveCount(0)
  await button(offer(page), 'Save product').click()
  await expect(dialog(page)).toHaveCount(0)
  expect((await stored(page)).products.map((p) => p.name)).toEqual(['My Skyr', 'Bar'])
})

test('a product that another tab changed is shown again before a link replaces it', async ({
  page,
  context,
}) => {
  await take(page, change({ 3: '' }))
  await receive(page, linkTo(change({ 3: '', 16: 119 })))
  await box(page, ja).check()
  const other = await context.newPage()
  await other.goto('/')
  await setPrice(other, '89')
  await button(offer(page), 'Save product').click()
  await expect(offer(page).getByRole('alert')).toHaveText(
    'Your list changed. Check the products again before saving.',
  )
  await expect(offer(page).getByRole('row', { name: /^Price €/ })).toHaveText('Price€0.89€1.19')
  await expect(box(page, ja)).not.toBeChecked()
  await expect(button(offer(page), 'Save product')).toBeDisabled()
  expect((await stored(page)).products).toMatchObject([{ priceCents: 89 }])
  await box(page, ja).check()
  await button(offer(page), 'Save product').click()
  await expect(dialog(page)).toHaveCount(0)
  expect((await stored(page)).products).toMatchObject([{ priceCents: 119 }])
})

test('products saved in the browser show in an app that stayed open', async ({ page, context }) => {
  await collection(page, ['p04', 'p02'], { prices: { p02: 110 } })
  await select(row(page, quark))
  await take(await context.newPage(), skyr)
  await expect(names(page)).toHaveText([quark, arla])
  await comeBack(page)
  await expect(names(page)).toHaveText([quark, arla, ja])
  await expect(activeRow(page).locator('.name')).toHaveText(quark)
  await expect(row(page, ja)).toContainText('€1.29')
})

test('an offer left open compares with the newest list on coming back', async ({ page, context }) => {
  await take(page, change({ 3: '' }))
  await receive(page, linkTo(change({ 3: '', 16: 119 }), another('Bar')))
  await box(page, ja).check()
  const other = await context.newPage()
  await other.goto('/')
  await setPrice(other, '89')
  await comeBack(page)
  await expect(offer(page).getByRole('row', { name: /^Price €/ })).toHaveText('Price€0.89€1.19')
  await expect(box(page, ja)).not.toBeChecked()
  await expect(box(page, 'Bar')).toBeChecked()
})

test('a tick never passes to another product that got the barcode meanwhile', async ({ page, context }) => {
  await take(page, change({ 3: '' }))
  await receive(page, linkTo(change({ 16: 119 })))
  await box(page, ja).check()
  await take(await context.newPage(), change({ 0: newId(), 1: 'Other skyr' }))
  await button(offer(page), 'Save product').click()
  await expect(offer(page).getByRole('table', { name: 'Changes to Other skyr' })).toBeVisible()
  await expect(box(page, ja)).not.toBeChecked()
  await expect(button(offer(page), 'Save product')).toBeDisabled()
})

test('changes elsewhere to a product left unticked never hold up the ticked ones', async ({
  page,
  context,
}) => {
  await take(page, change({ 3: '' }))
  await receive(page, linkTo(change({ 3: '', 16: 119 }), another('Bar')))
  await expect(box(page, ja)).not.toBeChecked()
  const other = await context.newPage()
  await other.goto('/')
  await openProduct(other)
  await button(other, 'Delete').click()
  await expectFirstRun(other)
  await button(offer(page), 'Save product').click()
  await expect(names(page)).toHaveText(['Bar'])
  expect((await stored(page)).products.map((p) => p.name)).toEqual(['Bar'])
})

test('an update names the source of a new label and keeps the recipient’s own link', async ({ page }) => {
  await take(page, skyr)
  await openProduct(page)
  await openMore(page)
  await field(page, 'Source link').fill('https://shop.example/skyr')
  await save(page)
  const imported = { 20: Date.parse('2026-12-10T10:00:00Z'), 21: '4337256114837' }
  // The same label stays the one that the recipient has typed.
  await receive(page, linkTo(change({ 16: 119, ...imported })))
  await expect(offer(page).getByRole('row')).toHaveText(['YoursShared', 'Price€1.29€1.19'])
  await receive(page, linkTo(change({ 9: 66, ...imported })))
  await expect(offer(page).getByRole('row')).toHaveText([
    'YoursShared',
    'Energy65 kcal66 kcal',
    'Source–Open Food Facts · 10 Dec 2026',
  ])
  await box(page, ja).check()
  await button(offer(page), 'Save product').click()
  await expect(dialog(page)).toHaveCount(0)
  await openProduct(page)
  await openMore(page)
  await expect(dialog(page)).toContainText('Label from Open Food Facts (ODbL) · 10 Dec 2026')
  await expect(dialog(page).getByRole('link', { name: 'Open the source link' })).toHaveAttribute(
    'href',
    'https://shop.example/skyr',
  )
})

test('an unlikely energy value is pointed out before Save', async ({ page }) => {
  // 10.6 g protein alone provide more than 40 kcal.
  await page.goto(linkTo(change({ 9: 30 }), another('Bar')))
  await expect(box(page, ja)).toHaveAccessibleName(/30 kcal is low for 10.6 g protein/)
  await expect(offer(page).getByText(/is low for/)).toHaveCount(1)
})

test('a second link that arrives during a save gets its own offer', async ({ page }) => {
  await page.goto(linkTo(skyr))
  await expect(button(offer(page), 'Save product')).toBeEnabled()
  await page.evaluate(
    (link) => {
      document.querySelector<HTMLButtonElement>('dialog .big')!.click()
      location.assign(link)
    },
    linkTo(another('Second skyr')),
  )
  await expect(box(page, 'Second skyr')).toBeChecked()
  await button(offer(page), 'Save product').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page).toHaveURL('/')
  expect((await stored(page)).products.map((p) => p.name)).toEqual([ja, 'Second skyr'])
})

test('a known barcode shows both versions and changes only when ticked', async ({ page }) => {
  await take(page, skyr)
  await drag(row(page, ja), 100)
  await expect(row(page, ja)).toHaveAttribute('data-starred')
  await expect.poll(async () => (await stored(page)).starred).toHaveLength(1)
  const before = await stored(page)
  const cheaper = linkTo(
    // The sender keeps it under another ID and in another category.
    change({ 0: newId(), 4: 1, 16: 119, 18: Date.parse('2026-12-15T10:00:00Z'), 19: 'Lidl' }),
  )
  await receive(page, cheaper)
  await expect(box(page, ja)).not.toBeChecked()
  await expect(button(offer(page), 'Save product')).toBeDisabled()
  await expect(
    offer(page)
      .getByRole('table', { name: 'Changes to ' + ja })
      .getByRole('row'),
  ).toHaveText(['YoursShared', 'Price€1.29€1.19', 'Price date12 Dec 202615 Dec 2026', 'ShopREWELidl'])
  await button(offer(page), 'Close').click()
  expect(await stored(page)).toEqual(before)

  await receive(page, cheaper)
  await box(page, ja).check()
  await button(offer(page), 'Save product').click()
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.19 · 500 g')
  await expect(activeRow(page)).toHaveAttribute('data-starred')
  const seen = { priceCents: 119, priceConfirmedAt: '2026-12-15T10:00:00.000Z', retailer: 'Lidl' }
  expect(await stored(page)).toEqual({ ...before, products: [{ ...before.products[0], ...seen }] })

  await receive(page, cheaper)
  await expect(offer(page)).toContainText('No changes')
  await expect(offer(page).getByRole('checkbox')).toHaveCount(0)
  await expect(offer(page).getByRole('button', { name: /^Save/ })).toHaveCount(0)
})

test('cut, altered and newer links explain the next step and store nothing', async ({ page }) => {
  const link = linkTo(skyr)
  const middle = link.length >> 1
  for (const [broken, message] of [
    [link.slice(0, -4), /incomplete or damaged/],
    [link.slice(0, middle), /incomplete or damaged/],
    [link.slice(0, middle) + (link[middle] === 'A' ? 'B' : 'A') + link.slice(middle + 1), /incomplete/],
    [link.replace('v=1', 'v=2'), /newer version/],
  ] as const) {
    await page.goto('about:blank')
    await page.goto(broken)
    await expect(offer(page).getByRole('alert')).toHaveText(message)
    await expect(offer(page).getByRole('button')).toHaveCount(1)
    await button(offer(page), 'Close').click()
    await expect(page).toHaveURL('/')
    await expectFirstRun(page)
  }
})

test('a failed save shows why, and keeps the offer and its ticks for another try', async ({ page }) => {
  await page.goto(linkTo(skyr, ...Array.from({ length: 14 }, (_, i) => another('Skyr ' + i))))
  await box(page, 'Skyr 13').scrollIntoViewIfNeeded()
  await failNextWrite(page)
  await button(offer(page), 'Save 15 products').click()
  const alert = offer(page).getByRole('alert')
  await expect(alert).toContainText('Storage full')
  await expectUncovered(alert)
  await expect(offer(page).getByRole('checkbox', { checked: true })).toHaveCount(15)
  await button(offer(page), 'Save 15 products').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect((await stored(page)).products).toHaveLength(15)
})

test('a failed save keeps the category that was in view behind the offer', async ({ page }) => {
  await comparison(page)
  await field(page, 'Category').selectOption({ label: 'Low-fat quark' })
  await receive(page, linkTo(skyr))
  await failNextWrite(page)
  await button(offer(page), 'Save product').click()
  await expect(offer(page).getByRole('alert')).toContainText('Storage full')
  await button(offer(page), 'Close').click()
  await expect(names(page)).toHaveText([quark])
  await expect(activeRow(page).locator('.name')).toHaveText(quark)
})

test('the installed app opens a pasted message without looking it up', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.goto(linkTo(skyr))
  await expect(offer(page)).toContainText('Using the installed app?')
  await button(offer(page), 'Copy link').click()
  await expect(offer(page).getByRole('status')).toHaveText('Link copied')
  const link = await copied(page)
  expect(link).toBe(baseURL + linkTo(skyr))

  await page.addInitScript(() => {
    const query = window.matchMedia
    window.matchMedia = (media) =>
      media === '(display-mode: standalone)' ? ({ matches: true } as MediaQueryList) : query(media)
  })
  await button(offer(page), 'Close').click()
  await page.reload()
  await openScan(page)
  await field(page, 'Name or barcode').fill('Look at this!\n' + ja + '\n' + link + ' See you at 5')
  await expect(box(page, ja)).toBeChecked()
  await expect(page.locator('dialog[open]')).toHaveCount(1)
  await expect(page).toHaveURL(link)
  await expect(offer(page)).not.toContainText('Using the installed app?')
  await button(offer(page), 'Save product').click()
  await expect(names(page)).toHaveText([ja])
  expect(requests.filter((url) => url.includes('/api/') || url.includes('import'))).toEqual([])
})

test.describe('without a known currency', () => {
  test.use({ locale: 'en' })
  test('only a shared price asks for a currency, and it keeps its own', async ({ page }) => {
    await page.route('https://api.frankfurter.dev/**', (route) => route.fulfill({ status: 503 }))
    await page.goto(linkTo(skyr, another('Bar', { 16: 0, 18: null })))
    const currency = field(offer(page), 'Currency')
    await expect(currency).toBeVisible()
    await expect(button(offer(page), 'Save 2 products')).toBeDisabled()
    await box(page, ja).uncheck()
    await expect(currency).toHaveCount(0)
    await button(offer(page), 'Save product').click()
    await expect(names(page)).toHaveText(['Bar'])
    await receive(page, linkTo(skyr))
    await expect(button(offer(page), 'Save product')).toBeDisabled()
    await currency.selectOption('GBP')
    await button(offer(page), 'Save product').click()
    await expect(dialog(page)).toHaveCount(0)
    expect(await stored(page)).toMatchObject({
      settings: { currency: 'GBP', currencyPending: false },
      products: [{ priceCents: 0 }, { priceCents: 129, priceCurrency: 'EUR' }],
    })
  })
})

for (const colorScheme of ['light', 'dark'] as const) {
  test('sharing and the offer fit a narrow phone in ' + colorScheme, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    async function expectFit(scope: Locator) {
      const issues = await scope.evaluate((el) => {
        const small = [...el.querySelectorAll('button, label, select')].filter((control) => {
          const { width, height } = control.getBoundingClientRect()
          return width < 44 || height < 44
        })
        const wide = [...el.querySelectorAll('*')].filter(
          (child) => child.getBoundingClientRect().right > innerWidth || child.scrollWidth > innerWidth,
        )
        return [...small, ...wide].map((node) => node.textContent)
      })
      expect(issues).toEqual([])
    }
    await take(page, skyr)
    await hold(row(page, ja))
    await expectFit(page.locator('.dock'))
    await button(page, 'Stop selecting').click()
    await openProduct(page)
    await expectFit(dialog(page))
    await button(page, 'Close').click()
    const long = 'Käse-Riegel mit Haselnuss und dunkler Schokolade'
    await receive(page, linkTo(change({ 1: long + ' mild', 16: 119 }), another(long, { 9: 30, 17: 'CHF' })))
    await expect(offer(page).getByRole('checkbox')).toHaveCount(2)
    await expectFit(offer(page))
  })
}
