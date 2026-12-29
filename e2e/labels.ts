import { expect, type Locator, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { button, dialog, field, settled } from './navigation'

const labels: typeof import('./fixtures/catalog.json') = JSON.parse(
  readFileSync('e2e/fixtures/catalog.json', 'utf8'),
)
const entry = (key: string) => labels.products.find((p) => p.id === key)!
export const arla = entry('p02').name
export const ja = entry('p01').name
export const cremige = entry('p03').name
export const quark = entry('p04').name

export const rows = (page: Page) => page.locator('.row')
export const row = (page: Page, name: string) => rows(page).filter({ hasText: name })
export const activeRow = (page: Page) => page.locator('.row[data-selected]')
export const dock = (page: Page) => page.locator('.dock-product')
export const limit = (page: Page) => page.locator('.dock-limit')

// The built-in category for everything else. It starts without any quality estimate.
const unknown = { diaas: null, diaasConfidence: null, leucineMgPerG: null, leucineConfidence: null }
const categories = [...labels.categories, { ...unknown, id: 4294967310, name: 'Other', basis: 'as sold' }]

type Fixture = {
  /** Cents by fixture ID. Zero leaves the pack without a price. */
  prices?: Record<string, number>
  starred?: string[]
  settings?: object
  patch?: Record<string, object>
}
/** The last product is the selected one, because nothing has been selected on a restored list yet. */
export function backup(keys: string[], { prices = {}, starred = [], settings, patch = {} }: Fixture = {}) {
  const products = keys.map((key) => {
    const { id, leucineOverride, ...p } = entry(key)
    const { basis, diaas, diaasConfidence, leucineMgPerG, leucineConfidence } = labels.categories[p.category]
    const priceCents = prices[key] ?? p.priceCents
    return {
      ...p,
      id: crypto.randomUUID() as string,
      starterId: id,
      basis,
      diaas,
      diaasConfidence,
      leucineMgPerG: leucineOverride ?? leucineMgPerG,
      leucineConfidence,
      priceCents,
      priceCurrency: 'EUR',
      priceConfirmedAt: priceCents ? '2025-03-10T12:00:00.000Z' : null,
      barcode: '',
      brand: '',
      retailer: '',
      notes: '',
      importedAt: null,
      origins: {},
      fat: null,
      saturatedFat: null,
      carbohydrate: null,
      sugars: null,
      ...patch[key],
    }
  })
  return {
    format: 'protein-compare-collection',
    schemaVersion: 3,
    exportedAt: '2025-03-10T12:00:00Z',
    catalogVersion: '1',
    categories,
    products,
    starred: starred.map((key) => products[keys.indexOf(key)].id),
    settings: { targetGrams: 25, sort: 'cost', currency: 'EUR', ...settings },
  }
}

export async function chooseBackup(page: Page, content: object) {
  await button(page, 'Settings').click()
  await field(page, 'Choose backup').setInputFiles({
    name: 'collection.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(content)),
  })
}
export async function restore(page: Page, content: object) {
  await chooseBackup(page, content)
  page.once('dialog', (d) => d.accept())
  await button(page, 'Restore backup').click()
  await expect(dialog(page)).toHaveCount(0)
  // The stage shrinks from its first-run height. A drag has to start where the row ends up.
  await settled(page)
}
export async function collection(page: Page, keys: string[], fixture?: Fixture) {
  await page.goto('/')
  await restore(page, backup(keys, fixture))
  await expect(rows(page)).toHaveCount(keys.length)
}

/** The worked example. It arrives in the previous format, so every test here also covers the upgrade. */
export async function comparison(page: Page) {
  const { starred, settings, ...rest } = backup(['p01', 'p03', 'p04', 'p02'], {
    prices: { p02: 110 },
    starred: ['p01'],
  })
  await page.goto('/')
  await restore(page, {
    ...rest,
    schemaVersion: 2,
    preferred: { 0: starred[0] },
    settings: { ...settings, weights: { price: 40, calories: 40, quality: 20 } },
  })
  await expect(activeRow(page).locator('.name')).toHaveText(arla)
}

/** A tap on the selected row would open its sheet instead. */
export async function select(target: Locator) {
  if ((await target.getAttribute('data-selected')) === null) await target.click()
  await expect(target).toHaveAttribute('data-selected')
}

export async function openScan(page: Page) {
  await button(page, 'Scan a pack').click()
  await expect(field(page, 'Name or barcode')).toBeVisible()
}
export async function openLabel(page: Page) {
  await openScan(page)
  await button(page, 'No barcode? Type the label').click()
  await expect(dialog(page)).toHaveAccessibleName('Copy the label')
}
export async function submitCode(page: Page, code: string) {
  await openScan(page)
  await field(page, 'Name or barcode').fill(code)
  await button(page, 'Use barcode').click()
}

/** Digits fill the amount from the right, so 110 is €1.10. */
export async function typePrice(page: Page, digits: string) {
  await expect(page.locator('.keys')).toBeVisible()
  await page.keyboard.type(digits)
}
export async function finishPrice(page: Page, digits: string) {
  await typePrice(page, digits)
  await button(page, 'Done').click()
  await expect(dialog(page)).toHaveCount(0)
}

type Basis = 'Per 100 g' | 'Per serving' | 'Per pack'
export async function fillLabel(page: Page, basis: Basis, protein: string, amount = '') {
  await button(page, basis).click()
  await field(page, 'Protein, g').fill(protein)
  if (amount) await field(page, basis === 'Per 100 g' ? 'Pack weight' : 'Servings in pack').fill(amount)
}
/** A pack typed in by hand. Without a price it still joins the list. */
export async function addPack(page: Page, protein: string, digits?: string) {
  await openLabel(page)
  await fillLabel(page, 'Per pack', protein)
  await button(page, 'Next: price').click()
  if (digits) return finishPrice(page, digits)
  await button(page, 'Skip price').click()
  await expect(dialog(page)).toHaveCount(0)
}

export async function openProduct(page: Page) {
  await dock(page).click()
  await expect(page.locator('dialog[data-view="product"]')).toBeVisible()
}
export async function openMore(page: Page) {
  await dialog(page).locator('summary').click()
  await expect(field(page, 'Barcode')).toBeVisible()
}
export const priceTile = (page: Page) => dialog(page).getByRole('button', { name: /^Shelf price/ })
/** Reprice the selected product, which must already have a price. */
export async function setPrice(page: Page, digits: string) {
  await openProduct(page)
  await priceTile(page).click()
  await finishPrice(page, digits)
}
export async function save(page: Page) {
  await button(page, 'Save').click()
  await expect(dialog(page)).toHaveCount(0)
}

/** Drag from the middle of an element. Nothing is released with `hold`. */
export async function drag(target: Locator, dx: number, dy = 0, hold = false) {
  const { mouse } = target.page()
  const box = (await target.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 3
  await mouse.move(x, y)
  await mouse.down()
  await mouse.move(x + dx, y + dy, { steps: 6 })
  if (!hold) await mouse.up()
}

/** Press a row until that ticks it, which starts selecting several. */
export async function hold(target: Locator) {
  const { mouse } = target.page()
  const box = (await target.boundingBox())!
  await mouse.move(box.x + box.width / 3, box.y + box.height / 2)
  await mouse.down()
  await expect(target).toHaveAttribute('data-ticked')
  await mouse.up()
}

/** Keeps the next write to storage open, as a slow disk would, until the result is called. */
export async function holdNextWrite(page: Page) {
  await page.evaluate(() => {
    const { put } = IDBObjectStore.prototype
    IDBObjectStore.prototype.put = function (...args) {
      IDBObjectStore.prototype.put = put
      // A transaction stays open for as long as each answer leads to another request.
      const wait = () => {
        if (!('released' in window)) this.get('collection').onsuccess = wait
      }
      wait()
      return put.apply(this, args)
    }
  })
  return () => page.evaluate(() => void Object.assign(window, { released: true }))
}

/** Makes the next write to storage fail, as a full disk would. The result waits for that failure. */
export async function failNextWrite(page: Page) {
  await page.evaluate(() => {
    const { put } = IDBObjectStore.prototype
    IDBObjectStore.prototype.put = function () {
      IDBObjectStore.prototype.put = put
      throw new DOMException('Storage full', 'QuotaExceededError')
    }
    Object.assign(window, { untouched: put })
  })
  return () =>
    page.waitForFunction(() => Object.is(IDBObjectStore.prototype.put, Reflect.get(window, 'untouched')))
}
