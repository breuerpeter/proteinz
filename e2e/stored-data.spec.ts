import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { activeRow, addPack, drag, row, rows, typePrice } from './labels'
import { button, comeBack, dialog, expectFirstRun, expectReady, prompts } from './navigation'
import { withReleases } from './releases'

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

test('an older collection opens without a question, and its copy lasts until a reset', async ({ page }) => {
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
  expect(await record(page, 'before-upgrade')).toEqual(released(2))
  expect(asked).toEqual([])
  page.removeAllListeners('dialog')
  page.once('dialog', (d) => d.accept())
  await button(page, 'Settings').click()
  await button(page, 'Reset personal data').click()
  await expectFirstRun(page)
  await expect.poll(() => record(page, 'before-upgrade')).toBeUndefined()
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

test('an open list that another copy has moved on updates by itself', async ({ page, baseURL }) => {
  await withReleases(
    baseURL!,
    async (url, deploy) => {
      await page.goto(url)
      await expectReady(page)
      await record(page, 'collection', released(3))
      await page.reload()
      await expect(rows(page)).toHaveCount(3)
      await record(page, 'collection', newer)
      deploy('valid')
      // Reads the list again, but does not look for an ordinary update.
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect(page).toHaveTitle('proteinz v2', { timeout: 10000 })
      await expect(rows(page)).toHaveCount(3)
    },
    { head: readsNewer },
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
  await expect(warning).toBeVisible()
  await addPack(page, '20', '99')
  await addPack(page, '30', '199')
  await expect(rows(page)).toHaveCount(2)
  // The warning lasts as long as the list, so it must not lie on top of a product.
  const [above, first] = await Promise.all([warning.boundingBox(), rows(page).first().boundingBox()])
  expect(above!.y + above!.height).toBeLessThanOrEqual(first!.y)
  await row(page, 'Pack 1').click()
  await expect(activeRow(page)).toContainText('Pack 1')
  // A reset here clears only the temporary list, not what is waiting for a later version.
  await record(page, 'before-upgrade', released(2))
  page.once('dialog', (d) => d.accept())
  await button(page, 'Settings').click()
  await button(page, 'Reset personal data').click()
  await expect(rows(page)).toHaveCount(0)
  expect(await record(page, 'before-upgrade')).toEqual(released(2))
  expect(await record(page, 'collection')).toEqual(newer)
  expect(await lastProduct()).toBe('saved')
  await page.reload()
  await expect(unopened(page)).toBeVisible()
})
