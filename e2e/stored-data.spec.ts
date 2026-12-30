import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import {
  activeRow,
  addPack,
  backup,
  drag,
  failNextWrite,
  openLabel,
  openProduct,
  restore,
  row,
  rows,
  submitCode,
  typePrice,
} from './labels'
import { button, comeBack, dialog, expectReady, expectUncovered, field, prompts, wheel } from './navigation'
import { withReleases } from './releases'
import { another, linkTo, receive, waiting } from './shared-link'

type Row = { schemaVersion: number; revision: number; data: { products: object[] } }
const released = (version: number): Row =>
  JSON.parse(readFileSync(`e2e/fixtures/stored-v${version}.json`, 'utf8'))
/** What a later release might leave behind. This version must neither open nor replace it. */
const newer: Row = { ...released(3), schemaVersion: 4, revision: 9 }

// Stands in for that later release: the same app, except that it can read schema 4.
const readsNewer = `<script>
  const { get } = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'result')
  Object.defineProperty(IDBRequest.prototype, 'result', {
    get() {
      const row = get.call(this)
      if (row?.schemaVersion === 4) row.schemaVersion = 3
      return row
    },
  })
</script>`

/** Reads or replaces one record behind the app's back, as another copy of it would. */
const record = (page: Page, key: string, value?: Row) =>
  page.evaluate(
    ([key, value]) =>
      new Promise<Row | undefined>((resolve, reject) => {
        const open = indexedDB.open('protein-compare')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const change = open.result.transaction('data', 'readwrite')
          const store = change.objectStore('data')
          if (value) store.put(value, key)
          const row = store.get(key)
          change.oncomplete = () => {
            open.result.close()
            resolve(row.result)
          }
        }
      }),
    [key, value] as const,
  )

// One stored price is in yen, so opening these lists asks for exchange rates.
test.beforeEach(({ context }) =>
  context.route('https://api.frankfurter.dev/**', (route) => route.fulfill({ status: 503 })),
)

const unopened = (page: Page) => page.getByRole('heading', { name: /^Your products are safe/ })

test('an older collection opens without a question, and the next change upgrades it', async ({ page }) => {
  const asked = prompts(page)
  await page.goto('/')
  await expectReady(page)
  await record(page, 'collection', released(2))
  await page.reload()
  await expect(rows(page)).toHaveCount(3)
  await expect(row(page, 'Skyr Natur')).toHaveAttribute('data-starred')
  expect(await record(page, 'collection')).toEqual(released(2))
  await drag(row(page, 'Protein bars'), 100)
  await expect.poll(async () => (await record(page, 'collection'))?.schemaVersion).toBe(3)
  expect(asked).toEqual([])
})

test('a launch onto newer data updates by itself, even beside another copy', async ({
  page,
  context,
  baseURL,
}) => {
  await withReleases(
    baseURL!,
    async (url, deploy) => {
      await page.goto(url)
      await expectReady(page)
      await record(page, 'collection', newer)
      deploy('valid')
      const second = await context.newPage()
      const said: string[] = []
      await second.exposeFunction('say', (text: string) => said.push(text))
      await second.addInitScript(() =>
        new MutationObserver(() => {
          const status = document.querySelector('.hello [role="status"]')?.textContent
          if (status) void (window as unknown as { say: (text: string) => void }).say(status)
        }).observe(document, { childList: true, characterData: true, subtree: true }),
      )
      await second.goto(url)
      await expect(second).toHaveTitle('proteinz v2', { timeout: 10000 })
      await expect(rows(second)).toHaveCount(3)
      expect([...new Set(said)]).toEqual(['Looking for an update…'])
    },
    { head: readsNewer },
  )
})

test('without an update the app says that the products are safe, saves a copy and looks again', async ({
  page,
  baseURL,
}) => {
  await withReleases(
    baseURL!,
    async (url, deploy) => {
      await page.goto(url)
      await expectReady(page)
      await record(page, 'collection', newer)
      await page.reload()
      await expect(unopened(page)).toBeVisible()
      await expect(page.getByRole('status')).toHaveText(/There is no update yet/)
      await expect(page.getByText('What does your protein really cost?')).toHaveCount(0)
      const download = page.waitForEvent('download')
      await button(page, 'Save a copy').click()
      const file = await download
      expect(file.suggestedFilename()).toMatch(/^proteinz-\d{4}-\d{2}-\d{2}\.json$/)
      const copy = JSON.parse(readFileSync(await file.path(), 'utf8'))
      expect(copy).toMatchObject({ schemaVersion: 4, ...newer.data })
      expect(await record(page, 'collection')).toEqual(newer)
      deploy('broken')
      await comeBack(page)
      await expect(page.getByRole('status')).toHaveText(/Could not get an update/)
      deploy('valid')
      await comeBack(page)
      await expect(page).toHaveTitle('proteinz v2', { timeout: 10000 })
      await expect(rows(page)).toHaveCount(3)
    },
    { head: readsNewer },
  )
})

test('offline the app asks for a connection, then updates as soon as there is one', async ({
  page,
  context,
  baseURL,
}) => {
  await withReleases(
    baseURL!,
    async (url, deploy) => {
      await page.goto(url)
      await expectReady(page)
      await record(page, 'collection', newer)
      await context.setOffline(true)
      await page.reload()
      await expect(unopened(page)).toBeVisible()
      await expect(page.getByRole('status')).toHaveText(/Connect to the internet/)
      deploy('valid')
      await context.setOffline(false)
      await expect(page).toHaveTitle('proteinz v2', { timeout: 10000 })
      await expect(rows(page)).toHaveCount(3)
    },
    { head: readsNewer },
  )
})

test('an open list that another copy has moved on says so, and updates on the next return', async ({
  page,
  baseURL,
}) => {
  await withReleases(
    baseURL!,
    async (url, deploy) => {
      await page.goto(url)
      await expectReady(page)
      await record(page, 'collection', released(3))
      await page.reload()
      await expect(rows(page)).toHaveCount(3)
      await field(page, 'Rank by').focus()
      await record(page, 'collection', newer)
      deploy('valid')
      // A list in use never reloads by itself, not even while nothing but a picker has the focus.
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      const alert = page.getByRole('alert')
      await expect(alert).toContainText('proteinz was updated in another window')
      await comeBack(page)
      await page.waitForTimeout(1500)
      await expect(page).toHaveTitle('proteinz')
      await expect(alert.getByRole('button', { name: 'Reload' })).toBeVisible()
      await field(page, 'Rank by').blur()
      await comeBack(page)
      await expect(page).toHaveTitle('proteinz v2', { timeout: 10000 })
      await expect(rows(page)).toHaveCount(3)
    },
    { head: readsNewer },
  )
})

test('an earlier failed write never holds up the update to newer data', async ({ page, baseURL }) => {
  await withReleases(
    baseURL!,
    async (url, deploy) => {
      await page.goto(url)
      await expectReady(page)
      await record(page, 'collection', released(3))
      await page.reload()
      await failNextWrite(page)
      await drag(row(page, 'Protein bars'), 100)
      const alert = page.getByRole('alert')
      await expect(alert).toContainText('Storage full')
      await record(page, 'collection', newer)
      await comeBack(page)
      await expect(alert).toContainText('proteinz was updated in another window')
      deploy('valid')
      await comeBack(page)
      await expect(page).toHaveTitle('proteinz v2', { timeout: 10000 })
      await expect(rows(page)).toHaveCount(3)
    },
    { head: readsNewer },
  )
})

test('a reload through a version that cannot open the data keeps the place in the list', async ({
  page,
  baseURL,
}) => {
  await withReleases(
    baseURL!,
    async (url, deploy) => {
      await page.goto(url)
      await expectReady(page)
      const keys = Array.from({ length: 16 }, (_, i) => 'p' + String(i + 1).padStart(2, '0'))
      const patch = Object.fromEntries(keys.map((key, i) => [key, { category: i < 14 ? 0 : 1 }]))
      await restore(page, backup(keys, { patch }))
      await field(page, 'Category').selectOption('0')
      const list = page.locator('.rank-list')
      await list.evaluate((list) => list.scrollTo(0, 300))
      await record(page, 'collection', {
        ...(await record(page, 'collection'))!,
        schemaVersion: 4,
        revision: 99,
      })
      await comeBack(page)
      await page.getByRole('alert').getByRole('button', { name: 'Reload' }).click()
      await expect(unopened(page)).toBeVisible()
      deploy('valid')
      await comeBack(page)
      await expect(page).toHaveTitle('proteinz v2', { timeout: 10000 })
      await expect(rows(page)).toHaveCount(14)
      await expect.poll(() => list.evaluate((list) => list.scrollTop)).toBe(300)
      // The place counts once.
      await page.reload()
      await expect(rows(page)).toHaveCount(16)
    },
    { head: readsNewer },
  )
})

for (const reason of ['the shopper starts one', 'storage is blocked'])
  test(`a temporary list in between leaves the saved place alone, if ${reason}`, async ({
    page,
    baseURL,
  }) => {
    if (reason === 'storage is blocked')
      await page.addInitScript(() => {
        const { open } = IDBFactory.prototype
        IDBFactory.prototype.open = function (...args) {
          // Only the old version fails, once it has saved the place.
          if (sessionStorage.getItem('proteinz.place') && !document.title.endsWith('v2'))
            throw Error('Blocked')
          return open.apply(this, args)
        }
      })
    await withReleases(
      baseURL!,
      async (url, deploy) => {
        await page.goto(url)
        await expectReady(page)
        const keys = Array.from({ length: 16 }, (_, i) => 'p' + String(i + 1).padStart(2, '0'))
        const patch = Object.fromEntries(keys.map((key, i) => [key, { category: i < 14 ? 0 : 1 }]))
        await restore(page, backup(keys, { patch }))
        await field(page, 'Category').selectOption('0')
        const list = page.locator('.rank-list')
        await list.evaluate((list) => list.scrollTo(0, 300))
        await record(page, 'collection', {
          ...(await record(page, 'collection'))!,
          schemaVersion: 4,
          revision: 99,
        })
        await comeBack(page)
        await page.getByRole('alert').getByRole('button', { name: 'Reload' }).click()
        if (reason === 'the shopper starts one') await button(page, 'Start an empty list for now').click()
        await expect(
          page.getByText(/New ones last only in this tab|products last only in this tab/),
        ).toBeVisible()
        deploy('valid')
        await page.evaluate(async () => {
          const registration = await navigator.serviceWorker.ready
          const old = registration.active
          await registration.update()
          while (registration.active === old) await new Promise((done) => setTimeout(done, 50))
        })
        // Time for a reload that must not start, because this list would be gone.
        await page.waitForTimeout(500)
        await expect(page).toHaveTitle('proteinz')
        page.once('dialog', (d) => d.accept())
        await button(page, 'Try again').click()
        await expect(page).toHaveTitle('proteinz v2', { timeout: 10000 })
        await expect(rows(page)).toHaveCount(14)
        await expect.poll(() => list.evaluate((list) => list.scrollTop)).toBe(300)
      },
      { head: readsNewer },
    )
  })

test('a tap while the products open never holds up the update that they need', async ({
  page,
  context,
  baseURL,
}) => {
  await withReleases(
    baseURL!,
    async (url, deploy) => {
      await page.goto(url)
      await expectReady(page)
      await page.keyboard.press('Shift')
      deploy('valid')
      await record(page, 'collection', newer)
      // Storage stays busy until the test lets go, so the next launch waits for its products.
      await page.evaluate(
        () =>
          new Promise<void>((started) => {
            const open = indexedDB.open('protein-compare')
            open.onsuccess = () => {
              const store = open.result.transaction('data', 'readwrite').objectStore('data')
              const hold = () => {
                if ('released' in window) return
                store.get('collection').onsuccess = hold
                started()
              }
              hold()
            }
          }),
      )
      const second = await context.newPage()
      // Taps at the latest moment that counts, just before the worker answers.
      await second.addInitScript(() => {
        const { postMessage } = ServiceWorker.prototype
        ServiceWorker.prototype.postMessage = function (...args: unknown[]) {
          window.dispatchEvent(new Event('pointerdown'))
          return Reflect.apply(postMessage, this, args)
        }
      })
      await second.goto(url)
      await expect(second.getByRole('status')).toHaveText('Opening your products…')
      await second.waitForTimeout(1000)
      await expect(second).toHaveTitle('proteinz')
      await page.evaluate(() => void Object.assign(window, { released: true }))
      await expect(second).toHaveTitle('proteinz v2', { timeout: 10000 })
      await expect(rows(second)).toHaveCount(3)
    },
    { head: readsNewer },
  )
})

test('the offline sheet says at once that nothing can be saved any more', async ({ page, context }) => {
  await page.goto('/')
  await expectReady(page)
  await record(page, 'collection', released(3))
  await page.reload()
  await expect(rows(page)).toHaveCount(3)
  await context.setOffline(true)
  await button(page, 'Offline').click()
  await expect(dialog(page)).toContainText('new labels all work')
  await record(page, 'collection', newer)
  await comeBack(page)
  const alert = dialog(page).getByRole('alert')
  await expect(alert).toContainText('proteinz was updated in another window')
  await expect(alert.getByRole('button', { name: 'Reload' })).toBeVisible()
  await expect(dialog(page)).not.toContainText('new labels all work')
})

const sheets: Record<string, (page: Page) => Promise<void>> = {
  'the scanner during a lookup': async (page) => {
    await page.route('**/api/off/product', () => {})
    await submitCode(page, '012345678905')
    await expect(dialog(page).getByRole('status')).toContainText('Looking up')
  },
  'a label with a shared link waiting': async (page) => {
    await openLabel(page)
    await dialog(page)
      .getByLabel(/^Protein/)
      .fill('21')
    await receive(page, linkTo(another('Shared skyr')))
    await expect(waiting(page)).toBeVisible()
  },
  'a price': async (page) => {
    await row(page, 'Protein bars').click()
    await page.locator('.dock-product').click()
    await typePrice(page, '99')
  },
  'a product without changes': async (page) => {
    await row(page, 'Skyr Natur').click()
    await openProduct(page)
  },
  'a broken shared link': async (page) => {
    await receive(page, linkTo(another('Shared skyr')).slice(0, -4))
    await expect(dialog(page).getByRole('alert')).toContainText('incomplete or damaged')
  },
  Settings: async (page) => {
    await button(page, 'Settings').click()
    await button(page, 'Reset personal data').scrollIntoViewIfNeeded()
  },
}
for (const [sheet, open] of Object.entries(sheets))
  test('nothing comes before the message about newer data in ' + sheet, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto('/')
    await expectReady(page)
    await record(page, 'collection', released(3))
    await page.reload()
    await expect(rows(page)).toHaveCount(3)
    await open(page)
    await record(page, 'collection', newer)
    await comeBack(page)
    const messages = dialog(page).locator('[role="alert"], [role="status"], .notice')
    await expect(messages.first()).toContainText('proteinz was updated in another window')
    await expect(waiting(page)).toHaveCount(0)
    await expectUncovered(messages.first().getByRole('button', { name: 'Reload' }))
    await expectUncovered(button(page, 'Close'))
  })

test('Enter in a label never reloads onto newer data', async ({ page }) => {
  await page.goto('/')
  await expectReady(page)
  await openLabel(page)
  const protein = dialog(page).getByLabel(/^Protein/)
  await protein.fill('21')
  await record(page, 'collection', newer)
  await comeBack(page)
  await expect(dialog(page).getByRole('alert')).toContainText('proteinz was updated in another window')
  await page.evaluate(() => Object.assign(window, { same: true }))
  await protein.press('Enter')
  // Time for a reload that must not start.
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => 'same' in window)).toBe(true)
})

test('a change that meets a newer version while it is retried asks for a reload', async ({ page }) => {
  await page.goto('/')
  await expectReady(page)
  await record(page, 'collection', released(3))
  await page.reload()
  await record(page, 'collection', { ...released(3), revision: 5 })
  // The change reads that revision and has to load the list again. By then a newer version has stored its own.
  await page.evaluate((newer) => {
    const { get } = IDBObjectStore.prototype
    IDBObjectStore.prototype.get = function (key) {
      IDBObjectStore.prototype.get = get
      this.transaction.db.transaction(this.name, 'readwrite').objectStore(this.name).put(newer, 'collection')
      return get.call(this, key)
    }
  }, newer)
  await drag(row(page, 'Protein bars'), 100)
  await expect(page.getByRole('alert')).toContainText('proteinz was updated in another window')
  expect(await record(page, 'collection')).toEqual(newer)
})

test('newer data outranks a conflict with another copy', async ({ page }) => {
  await page.goto('/')
  await expectReady(page)
  await record(page, 'collection', released(3))
  await page.reload()
  await row(page, 'Protein bars').click()
  await page.locator('.dock-product').click()
  await typePrice(page, '99')
  const changed = released(3)
  const products = changed.data.products as { name: string; priceCents: number }[]
  products.find(({ name }) => name === 'Protein bars')!.priceCents = 555
  await record(page, 'collection', { ...changed, revision: 5 })
  await comeBack(page)
  const alert = dialog(page).getByRole('alert')
  await expect(alert).toContainText('This product changed in another tab')
  await record(page, 'collection', newer)
  await comeBack(page)
  await expect(alert).toHaveCount(1)
  await expect(alert).toContainText('proteinz was updated in another window')
  await expect(page.locator('.till')).toHaveText('€0.99')
})

test('without offline support the screen without products never claims to have looked for an update', async ({
  page,
}) => {
  await page.goto('/')
  await expectReady(page)
  await record(page, 'collection', newer)
  await page.addInitScript(() => {
    Reflect.deleteProperty(Navigator.prototype, 'serviceWorker')
  })
  await page.reload()
  await expect(unopened(page)).toBeVisible()
  await expect(page.getByRole('status')).toHaveText(
    'This browser can’t check for updates. Open proteinz again later to get one.',
  )
})

for (const activated of [false, true])
  test(`an unsaved price stays until the shopper reloads, ${activated ? 'with' : 'without'} the new version active`, async ({
    page,
    context,
    baseURL,
  }) => {
    await withReleases(
      baseURL!,
      async (url, deploy) => {
        await page.goto(url)
        await expectReady(page)
        await record(page, 'collection', released(3))
        await page.reload()
        // The selected product has a price, so its sheet opens first.
        await row(page, 'Protein bars').click()
        await page.locator('.dock-product').click()
        await typePrice(page, '99')
        deploy('valid')
        if (activated) {
          const second = await context.newPage()
          await second.goto(url)
          await expect(second).toHaveTitle('proteinz v2', { timeout: 10000 })
          await second.close()
        }
        await record(page, 'collection', newer)
        await comeBack(page)
        const alert = dialog(page).getByRole('alert')
        await expect(alert).toContainText('proteinz was updated in another window')
        // Time for an update that must not start.
        await page.waitForTimeout(1500)
        await button(page, 'Done').click()
        await expect(page.locator('.till')).toHaveText('€0.99')
        await expect(alert).toHaveCount(1)
        await expect(page).toHaveTitle('proteinz')
        expect(await record(page, 'collection')).toEqual(newer)
        await alert.getByRole('button', { name: 'Reload' }).click()
        await expect(page).toHaveTitle('proteinz v2', { timeout: 10000 })
        await expect(rows(page)).toHaveCount(3)
      },
      { head: readsNewer },
    )
  })

for (const [width, height] of [
  [320, 568],
  [360, 600],
  [375, 667],
  [390, 759],
  [320, 760],
  [390, 760],
  [600, 740],
])
  test(`the note about a temporary list leaves the first screen clear at ${width} × ${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await expectReady(page)
    await record(page, 'collection', newer)
    await page.reload()
    await button(page, 'Start an empty list for now').click()
    await expectUncovered(page.getByText(/Your saved products are still on this device/))
    await expectUncovered(wheel(page))
    await expectUncovered(button(page, 'Scan a pack'))
    await expectUncovered(button(page, 'Type it in'))
  })

test('the app stays usable without the saved products and never replaces them', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  await expectReady(page)
  await record(page, 'collection', newer)
  const lastProduct = () => page.evaluate(() => localStorage.getItem('proteinz.lastProduct'))
  await page.evaluate(() => localStorage.setItem('proteinz.lastProduct', 'saved'))
  await page.reload()
  await button(page, 'Start an empty list for now').click()
  const warning = page.getByText(/Your saved products are still on this device/)
  await addPack(page, '20', '99')
  await addPack(page, '30', '199')
  await expect(rows(page)).toHaveCount(2)
  // The warning lasts as long as the list, so it must not lie on top of a product.
  const [above, first] = await Promise.all([warning.boundingBox(), rows(page).first().boundingBox()])
  expect(above!.y + above!.height).toBeLessThanOrEqual(first!.y)
  await row(page, 'Pack 1').click()
  await expect(activeRow(page)).toContainText('Pack 1')
  // Choosing a category selects a product too.
  await restore(page, backup(['p01', 'p02'], { patch: { p01: { category: 0 }, p02: { category: 1 } } }))
  await field(page, 'Category').selectOption('0')
  await expect(rows(page)).toHaveCount(1)
  expect(await lastProduct()).toBe('saved')
  // A reset here clears only the temporary list, not what is waiting for a later version.
  page.once('dialog', (d) => d.accept())
  await button(page, 'Settings').click()
  await button(page, 'Reset personal data').click()
  await expect(rows(page)).toHaveCount(0)
  expect(await record(page, 'collection')).toEqual(newer)
  expect(await lastProduct()).toBe('saved')
  await page.reload()
  await expect(unopened(page)).toBeVisible()
})
