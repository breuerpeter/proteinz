import { test, expect, type Page } from '@playwright/test'
import {
  activeRow,
  addPack,
  backup,
  drag,
  fillLabel,
  finishPrice,
  hold,
  openScan,
  restore,
  row,
  rows,
  submitCode,
  typePrice,
} from './labels'
import {
  button,
  comeBack,
  dialog,
  expectFirstRun,
  expectReady as expectMarker,
  exportBackup,
  field,
  positions,
  settled,
  stored,
} from './navigation'
import { withReleases } from './releases'
import { another, linkTo, offer, receive, take } from './shared-link'
import { readFileSync, readdirSync } from 'node:fs'

test('Pages only caches real build assets as immutable and returns 404 for missing ones', () => {
  const rules = readFileSync('dist/_headers', 'utf8')
    .trim()
    .split(/\n\s*\n/)
  const immutable = rules.filter((rule) => rule.includes('immutable')).map((rule) => rule.split('\n')[0])
  expect(immutable.length).toBeGreaterThan(0)
  for (const path of immutable) {
    expect(path).not.toContain('*')
    expect(readFileSync('dist' + path).length).toBeGreaterThan(0)
  }
  const assets = readdirSync('dist/static').map((file) => '/static/' + file)
  expect(immutable.sort()).toEqual(assets.sort())
  expect(readFileSync('dist/404.html', 'utf8')).not.toContain('type="module"')
  expect(readFileSync('dist/sw.js', 'utf8')).not.toContain('404.html')
})

async function expectReady(page: Page) {
  await expectMarker(page)
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.state)).toBe('activated')
}

const code = '012345678905'
/** Open a pack that is already on the list by its barcode, then leave its price alone. */
async function findPack(page: Page) {
  await submitCode(page, code)
  await expect(dialog(page)).toHaveAccessibleName('Pack 1')
  await button(page, 'Close').click()
  await expect(dialog(page)).toHaveCount(0)
}
async function saveLabel(page: Page) {
  if (await page.evaluate(() => navigator.onLine)) {
    await page.route('**/api/off/product', (route) => route.fulfill({ status: 404, json: {} }))
  }
  await submitCode(page, code)
  await expect(dialog(page)).toHaveAccessibleName('Copy the label')
  await expect(dialog(page)).toContainText(code)
  await fillLabel(page, 'Per 100 g', '10.6', '500')
  await button(page, 'Next: price').click()
  await finishPrice(page, '129')
  await expect(activeRow(page).locator('.shelf')).toHaveText('€1.29 · 500 g')
}
const shelf = (page: Page) => activeRow(page).locator('.shelf')

test('a pack added after an offline cold start is found on the next launch', async ({ context, page }) => {
  await page.goto('/')
  await expectReady(page)
  await page.close()
  await context.setOffline(true)
  const first = await context.newPage()
  await first.goto('/')
  await expectReady(first)
  await saveLabel(first)
  await first.close()
  const second = await context.newPage()
  await second.goto('/')
  await expectReady(second)
  await submitCode(second, code)
  await expect(second.locator('.till')).toHaveText('€1.29')
  await typePrice(second, '99')
  await button(second, 'Close').click()
  await expect(shelf(second)).toHaveText('€1.29 · 500 g')
  await button(second, 'Undo').click()
  await expect(second.locator('.till')).toHaveText('€0.99')
  await button(second, 'Close').click()
  await addPack(second, '20')
  await drag(row(second, 'Pack 1'), 100)
  await expect(row(second, 'Pack 1')).toHaveAttribute('data-starred')
  await expect.poll(async () => (await stored(second)).starred.length).toBe(1)
  await second.reload()
  await expect(rows(second)).toHaveCount(2)
  await expect(row(second, 'Pack 1')).toHaveAttribute('data-starred')
  await expect(row(second, 'Pack 1').locator('.shelf')).toHaveText('€1.29 · 500 g')
})

test('a shared link opens after an offline cold start', async ({ page, context }) => {
  await page.goto('/')
  await expectReady(page)
  await page.close()
  await context.setOffline(true)
  const cold = await context.newPage()
  await take(cold, another('Shared skyr'))
  await cold.reload()
  await expect(activeRow(cold).locator('.name')).toHaveText('Shared skyr')
})

test('with storage blocked the app says so, never promises offline use and can still export', async ({
  page,
}) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }))
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await expect(page.getByText(/Storage is unavailable, so products last only in this tab/)).toBeVisible()
  await expect(page.locator('main[data-offline]')).toHaveCount(0)
  await saveLabel(page)
  expect((await exportBackup(page)).products).toMatchObject([
    { name: 'Pack 1', priceCents: 129, barcode: code },
  ])
  await page.reload()
  await expectFirstRun(page)
})

test('the installed shell opens in a new tab offline and never handles API requests', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await expectReady(page)
  const cached = await page.evaluate(async () => {
    const paths = []
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) paths.push(new URL(request.url).pathname)
    }
    return paths
  })
  expect(cached).toEqual(
    expect.arrayContaining([
      '/manifest.webmanifest',
      '/icon-192.png',
      '/icon-512.png',
      '/maskable.png',
      '/apple-touch-icon.png',
      '/index.html',
      expect.stringMatching(/\.js$/),
      expect.stringMatching(/\.css$/),
      expect.stringMatching(/\.woff2$/),
    ]),
  )
  expect(cached.some((path) => path.startsWith('/api/'))).toBe(false)
  await page.close()
  await context.setOffline(true)
  const cold = await context.newPage()
  const response = await cold.goto('/')
  expect(response?.fromServiceWorker()).toBe(true)
  await expectReady(cold)
  await expect(cold).toHaveTitle('proteinz')
  const heading = cold.getByRole('heading', { level: 1 })
  await expect(heading).toHaveAccessibleName('25 g protein')
  await expect(heading.locator('.logotype')).toBeVisible()
  await expect(cold.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute('href', '/mark.svg')
  expect(cached).toContain('/mark.svg')
  await expect(cold.locator('meta[name="application-name"]')).toHaveAttribute('content', 'proteinz')
  await expect(cold.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'proteinz')
  const manifestPage = await context.newPage()
  const manifest = await manifestPage.goto('/manifest.webmanifest')
  expect(await manifest?.json()).toMatchObject({
    name: 'proteinz',
    short_name: 'proteinz',
    id: '/',
    scope: '/',
    display: 'standalone',
    start_url: '/',
  })
  await expect(cold.goto('/api/off/search')).rejects.toThrow()
})

/** Whether the second release is stored and in charge. Each open copy still decides when to reload. */
const tookOver = (page: Page) =>
  page.evaluate(async () => {
    const { installing, waiting } = await navigator.serviceWorker.ready
    if (installing || waiting) return false
    const files = await Promise.all((await caches.keys()).map(async (key) => (await caches.open(key)).keys()))
    return files.flat().some(({ url }) => url.includes('/static/v2-'))
  })

test('a fresh launch picks up a new release without a button or a second launch', async ({
  page,
  context,
  baseURL,
}) => {
  await withReleases(baseURL!, async (url, deploy) => {
    await page.goto(url)
    await expectReady(page)
    await saveLabel(page)
    await page.close()
    deploy('valid')
    const cold = await context.newPage()
    await cold.goto(url)
    await expect(cold).toHaveTitle('proteinz v2', { timeout: 10000 })
    await expectReady(cold)
    await context.setOffline(true)
    await cold.reload()
    await expect(cold).toHaveTitle('proteinz v2')
    await expectReady(cold)
    await findPack(cold)
    await expect(shelf(cold)).toHaveText('€1.29 · 500 g')
  })
})

test('an update at launch neither interrupts nor loses a shared link', async ({ page, context, baseURL }) => {
  await withReleases(baseURL!, async (url, deploy) => {
    await page.goto(url)
    await expectReady(page)
    await page.close()
    deploy('valid')
    const cold = await context.newPage()
    await cold.goto(new URL(linkTo(another('Shared skyr')), url).href)
    await expect(offer(cold)).toBeVisible()
    // Depending on timing, this launch applies the update or leaves it waiting. Let either finish.
    const settled = () =>
      cold
        .evaluate(async () => {
          const { installing, waiting, active } = await (await navigator.serviceWorker.ready).update()
          return !installing && (waiting ?? active)?.state
        })
        .catch(() => 'reloading')
    await expect.poll(settled).toMatch(/^(installed|activated)$/)
    await expect(offer(cold)).toBeVisible()
    await button(cold, 'Save product').click()
    await expect(dialog(cold)).toHaveCount(0)
    await cold.close()
    const next = await context.newPage()
    await next.goto(url)
    await expect(next).toHaveTitle('proteinz v2', { timeout: 10000 })
    await expect(activeRow(next).locator('.name')).toHaveText('Shared skyr')
  })
})

/** The scripts that this device keeps, by name. */
const keptScripts = (page: Page) =>
  page.evaluate(async () => {
    const names = []
    for (const key of await caches.keys())
      for (const { url } of await (await caches.open(key)).keys())
        if (url.endsWith('.js')) names.push(new URL(url).pathname)
    return names.sort()
  })
/** Resolves for a script that the page can run. The scanner is loaded this way when it first opens. */
const load = (page: Page, script: string) =>
  page.evaluate((path) => import(path).then(() => 'loaded').catch(String), script)

test('each copy updates by itself, and one with an unsaved price keeps working until it is saved', async ({
  page,
  context,
  baseURL,
}) => {
  await withReleases(baseURL!, async (url, deploy) => {
    await page.goto(url)
    await expectReady(page)
    await saveLabel(page)
    const before = await keptScripts(page)
    await submitCode(page, code)
    await typePrice(page, '99')
    deploy('valid')
    const second = await context.newPage()
    await second.goto(url)
    await expect(second).toHaveTitle('proteinz v2', { timeout: 10000 })
    await expectReady(second)
    // The first copy neither moves nor loses anything, and can still open its own scanner offline.
    await comeBack(page)
    await expect(page.locator('.till')).toHaveText('€0.99')
    await expect(page).toHaveTitle('proteinz')
    await context.setOffline(true)
    expect(await Promise.all(before.map((script) => load(page, script)))).toEqual(before.map(() => 'loaded'))
    await button(page, 'Done').click()
    await expect(shelf(page)).toHaveText('€0.99 · 500 g')
    await comeBack(second)
    await expect(shelf(second)).toHaveText('€0.99 · 500 g')
    await comeBack(page)
    await expect(page).toHaveTitle('proteinz v2')
    await expect(shelf(page)).toHaveText('€0.99 · 500 g')
    // Nothing needs the old files any more once a single updated copy is open.
    expect(await keptScripts(page)).toEqual(expect.arrayContaining(before))
    await second.close()
    await comeBack(page)
    await expect
      .poll(() => keptScripts(page))
      .toEqual(before.map((script) => script.replace('/static/', '/static/v2-')).sort())
  })
})

test('an updated copy that closes never takes the files of an older one with it', async ({
  page,
  context,
  baseURL,
}) => {
  // Looks for open copies so slowly that the one that asked can close meanwhile.
  const secondWorker = `const { matchAll } = Clients.prototype
    Clients.prototype.matchAll = async function (...args) {
      await new Promise((done) => setTimeout(done, 1000))
      return matchAll.apply(this, args)
    };`
  await withReleases(
    baseURL!,
    async (url, deploy) => {
      await page.goto(url)
      await expectReady(page)
      await openScan(page)
      const before = await keptScripts(page)
      deploy('valid')
      const second = await context.newPage()
      await second.goto(url)
      await expect(second).toHaveTitle('proteinz v2', { timeout: 10000 })
      await expectReady(second)
      await comeBack(second)
      await second.waitForTimeout(300)
      await second.close()
      // Time for a deletion that must not start.
      await page.waitForTimeout(1500)
      expect(await keptScripts(page)).toEqual(expect.arrayContaining(before))
      await context.setOffline(true)
      for (const script of before.filter((name) => !name.includes('/index-') && name.startsWith('/static/')))
        expect(await load(page, script)).toBe('loaded')
    },
    { secondWorker },
  )
})

test('a window that stays visible beside another one updates once the focus returns', async ({
  page,
  baseURL,
}) => {
  await withReleases(baseURL!, async (url, deploy) => {
    await page.goto(url)
    await expectReady(page)
    await restore(page, backup(['p01', 'p02', 'p03']))
    await rows(page).first().click()
    const shown = await activeRow(page).getAttribute('data-id')
    deploy('valid')
    await page.evaluate(() => {
      const last = document.activeElement as HTMLElement
      last.blur()
      window.dispatchEvent(new Event('focus'))
      // After the window, the browser focuses the last used element again.
      last.focus()
    })
    await expect(page).toHaveTitle('proteinz v2')
    expect(await activeRow(page).getAttribute('data-id')).toBe(shown)
  })
})

test('a click that returns to a visible window comes first, and leaving that window updates it', async ({
  page,
  baseURL,
}) => {
  await withReleases(baseURL!, async (url, deploy) => {
    await page.goto(url)
    await expectReady(page)
    await restore(page, backup(['p01', 'p02', 'p03']))
    deploy('valid')
    const next = page.locator('.rank-list [data-id]:not([data-selected])').first()
    const id = await next.getAttribute('data-id')
    await next.evaluate((row) => {
      window.dispatchEvent(new Event('focus'))
      row.querySelector('button')!.click()
    })
    await expect(activeRow(page)).toHaveAttribute('data-id', id!)
    await expect.poll(() => tookOver(page)).toBe(true)
    // Time for a reload that must not start.
    await page.waitForTimeout(500)
    await expect(page).toHaveTitle('proteinz')
    await field(page, 'Rank by').focus()
    await page.evaluate(() => void window.dispatchEvent(new Event('blur')))
    await page.waitForTimeout(500)
    await expect(page).toHaveTitle('proteinz')
    await field(page, 'Rank by').blur()
    await page.evaluate(() => void window.dispatchEvent(new Event('blur')))
    await expect(page).toHaveTitle('proteinz v2')
    await expect(activeRow(page)).toHaveAttribute('data-id', id!)
  })
})

for (const activated of [false, true])
  test(`leaving the window while a deleted row flies out never costs its Undo, ${activated ? 'with' : 'without'} the new version active`, async ({
    page,
    context,
    baseURL,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await withReleases(baseURL!, async (url, deploy) => {
      await page.goto(url)
      await expectReady(page)
      await restore(page, backup(['p01', 'p02', 'p03']))
      deploy('valid')
      if (activated) {
        const second = await context.newPage()
        await second.goto(url)
        await expect(second).toHaveTitle('proteinz v2', { timeout: 10000 })
        await second.close()
      } else {
        await page.evaluate(async () => void (await (await navigator.serviceWorker.ready).update()))
        await expect.poll(() => tookOver(page)).toBe(true)
      }
      await page.evaluate(() =>
        window.addEventListener(
          'pointerup',
          () => setTimeout(() => window.dispatchEvent(new Event('blur'))),
          {
            once: true,
          },
        ),
      )
      const deleted = rows(page).nth(1)
      const id = await deleted.getAttribute('data-id')
      await drag(deleted, -200)
      await expect(button(page, 'Undo')).toBeVisible()
      // Time for a reload that must not start.
      await page.waitForTimeout(1000)
      await expect(page).toHaveTitle('proteinz')
      await button(page, 'Undo').click()
      await expect(page.locator(`.row[data-id="${id}"]`)).toBeVisible()
      await expect(rows(page)).toHaveCount(3)
      await expect.poll(async () => (await stored(page)).products.length).toBe(3)
      await settled(page)
      await comeBack(page)
      await expect(page).toHaveTitle('proteinz v2')
      await expect(rows(page)).toHaveCount(3)
    })
  })

for (const used of [true, false])
  test(`a shared link that arrives while an update loads is not interrupted, ${used ? 'after' : 'before'} the first tap`, async ({
    page,
    baseURL,
  }) => {
    // The new version takes a second to install.
    const secondWorker =
      "addEventListener('install', (e) => e.waitUntil(new Promise((done) => setTimeout(done, 1000))));"
    await withReleases(
      baseURL!,
      async (url, deploy) => {
        await page.goto(url)
        await expectReady(page)
        if (used) await saveLabel(page)
        deploy('valid')
        // Android brings the app to the front and then opens the link in it.
        await comeBack(page)
        await receive(page, new URL(linkTo(another('Shared skyr')), url).href)
        await expect(offer(page)).toBeVisible()
        await expect.poll(() => tookOver(page)).toBe(true)
        // Time for a reload that must not start.
        await page.waitForTimeout(500)
        await expect(page).toHaveTitle('proteinz')
        await button(page, 'Save product').click()
        await expect(dialog(page)).toHaveCount(0)
        await comeBack(page)
        await expect(page).toHaveTitle('proteinz v2')
        await expect(row(page, 'Shared skyr')).toBeVisible()
      },
      { secondWorker },
    )
  })

test('no copy asks the old version anything while the new one is about to take over', async ({
  page,
  baseURL,
}) => {
  await withReleases(baseURL!, async (url, deploy) => {
    await page.goto(url)
    await expectReady(page)
    await saveLabel(page)
    deploy('valid')
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready
      const old = registration.active
      const { postMessage } = ServiceWorker.prototype
      ServiceWorker.prototype.postMessage = function (...args: unknown[]) {
        // Chromium then puts the new version off by half a minute.
        if (this === old && registration.waiting) sessionStorage.setItem('asked', 'too late')
        return Reflect.apply(postMessage, this, args)
      }
      registration.addEventListener('updatefound', () => {
        const next = registration.installing!
        next.addEventListener('statechange', () => {
          // A return at the worst moment. It shows the window and then gives it the focus.
          if (next.state !== 'installed') return
          document.dispatchEvent(new Event('visibilitychange'))
          window.dispatchEvent(new Event('focus'))
        })
      })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect(page).toHaveTitle('proteinz v2', { timeout: 10000 })
    expect(await page.evaluate(() => sessionStorage.getItem('asked'))).toBe(null)
  })
})

test('a version that waits to be asked starts on the next return, as after a rollback', async ({
  page,
  baseURL,
}) => {
  // Releases up to b226287 take over only after this message.
  const secondWorker = `const takeOver = self.skipWaiting.bind(self)
    self.skipWaiting = async () => {}
    addEventListener('message', ({ data }) => { if (data === 'APPLY_UPDATE') void takeOver() });`
  await withReleases(
    baseURL!,
    async (url, deploy) => {
      await page.goto(url)
      await expectReady(page)
      await saveLabel(page)
      deploy('valid')
      await comeBack(page)
      await expect(page).toHaveTitle('proteinz v2', { timeout: 10000 })
    },
    { secondWorker },
  )
})

test('an older copy never calls itself up to date while the new version misses a file', async ({
  page,
  context,
  baseURL,
}) => {
  await withReleases(baseURL!, async (url, deploy) => {
    await page.goto(url)
    await expectReady(page)
    await openScan(page)
    deploy('valid')
    const second = await context.newPage()
    await second.goto(url)
    await expect(second).toHaveTitle('proteinz v2', { timeout: 10000 })
    await expectReady(second)
    await second.close()
    deploy('incomplete')
    await page.evaluate(async () => {
      for (const name of await caches.keys())
        await (await caches.open(name)).delete('/maskable.png', { ignoreSearch: true })
    })
    await button(page, 'Close').click()
    await button(page, 'Settings').click()
    await expect(dialog(page).locator('.version')).toContainText('Could not get an update')
    await expect(page).toHaveTitle('proteinz')
  })
})

test('Settings names the version and says whether an update is waiting', async ({
  page,
  context,
  baseURL,
}) => {
  await withReleases(baseURL!, async (url, deploy) => {
    await page.goto(url)
    await expectReady(page)
    const version = dialog(page).locator('.version')
    const open = () => button(page, 'Settings').click()
    const close = () => button(page, 'Close').click()
    await open()
    await expect(version).toHaveText(/^Version \d{1,2} \w{3,4} \d{4} \([0-9a-f]{7}\) · Up to date$/)
    await close()
    await context.setOffline(true)
    await open()
    await expect(version).toContainText('Checks for updates when you are online')
    await context.setOffline(false)
    await expect(version).toContainText('Up to date')
    await close()
    deploy('broken')
    await open()
    await expect(version).toContainText('Could not get an update')
    await close()
    deploy('valid')
    await open()
    await expect(version).toContainText('Update ready. It starts when you next open or return to proteinz.')
    await close()
    await expect(page).toHaveTitle('proteinz')
    await comeBack(page)
    await expect(page).toHaveTitle('proteinz v2')
    await open()
    await expect(version).toContainText('Up to date')
  })
})

test('the version that an update replaces never deletes files of the new one', async ({
  page,
  context,
  baseURL,
}) => {
  // Looks for old files so slowly that an update arrives meanwhile and stores its own beside them.
  const firstWorker = `const { keys } = Cache.prototype
    Cache.prototype.keys = async function (...args) {
      await new Promise((done) => setTimeout(done, 2000))
      return keys.apply(this, args)
    };`
  await withReleases(
    baseURL!,
    async (url, deploy) => {
      await page.goto(url)
      await expectReady(page)
      await openScan(page)
      const before = await keptScripts(page)
      deploy('valid')
      await comeBack(page)
      await page.evaluate(async () => void (await (await navigator.serviceWorker.ready).update()))
      // The new version waits for the old one to finish.
      await expect
        .poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state))
        .toBe('installed')
      // Online the new version would fetch a lost file again.
      await context.setOffline(true)
      await expect.poll(() => tookOver(page)).toBe(true)
      const updated = before.map((script) => script.replace('/static/', '/static/v2-'))
      expect(await keptScripts(page)).toEqual([...before, ...updated].sort())
    },
    { firstWorker },
  )
})

test('an update keeps the category, the scroll position and the selected product', async ({
  page,
  context,
  baseURL,
}) => {
  await withReleases(baseURL!, async (url, deploy) => {
    await page.goto(url)
    await expectReady(page)
    const keys = Array.from({ length: 16 }, (_, i) => 'p' + String(i + 1).padStart(2, '0'))
    // Two products stay outside the category in view.
    const patch = Object.fromEntries(keys.map((key, i) => [key, { category: i < 14 ? 0 : 1 }]))
    await restore(page, backup(keys, { patch }))
    await field(page, 'Category').selectOption('0')
    await expect(rows(page)).toHaveCount(14)
    // Scroll the selected row out of view, which is where an ordinary launch would return to.
    await page.locator('.rank-list').evaluate((list) => list.scrollTo(0, 300))
    await settled(page)
    const before = await positions(page)
    expect(before[0]).toBe(300)
    const selected = await activeRow(page).getAttribute('data-id')
    // Another copy remembers its own selection, from another category.
    const second = await context.newPage()
    await second.goto(url)
    await field(second, 'Category').selectOption('1')
    await expect(rows(second)).toHaveCount(2)
    await rows(second).last().click()
    await expect(rows(second).last()).toHaveAttribute('data-selected')
    expect(await activeRow(second).getAttribute('data-id')).not.toBe(selected)
    await second.close()
    await page.locator('body').evaluate(() => (document.activeElement as HTMLElement).blur())
    deploy('valid')
    await comeBack(page)
    await expect(page).toHaveTitle('proteinz v2')
    await expect(rows(page)).toHaveCount(14)
    await settled(page)
    expect(await positions(page)).toEqual(before)
    expect(await activeRow(page).getAttribute('data-id')).toBe(selected)
    await page.reload()
    await expect(rows(page)).toHaveCount(16)
  })
})

test('an update keeps the product in view even if only another copy has selected one', async ({
  page,
  context,
  baseURL,
}) => {
  await withReleases(baseURL!, async (url, deploy) => {
    await page.goto(url)
    await expectReady(page)
    // A restored list shows its last product without a choice of the shopper.
    await restore(page, backup(['p01', 'p02', 'p03']))
    const shown = await activeRow(page).getAttribute('data-id')
    const second = await context.newPage()
    await second.goto(url)
    await rows(second)
      .and(second.locator(`:not([data-id="${shown}"])`))
      .first()
      .click()
    expect(await activeRow(second).getAttribute('data-id')).not.toBe(shown)
    await second.close()
    deploy('valid')
    await comeBack(page)
    await expect(page).toHaveTitle('proteinz v2')
    await expect(rows(page)).toHaveCount(3)
    expect(await activeRow(page).getAttribute('data-id')).toBe(shown)
  })
})

/** Setup fails until the test allows it. */
const blockSetup = (page: Page) =>
  page.addInitScript(() => {
    const { register } = ServiceWorkerContainer.prototype
    ServiceWorkerContainer.prototype.register = function (...args) {
      return 'allowed' in window ? register.apply(this, args) : Promise.reject(new Error('blocked'))
    }
  })
const allowSetup = (page: Page) => page.evaluate(() => void Object.assign(window, { allowed: true }))

test('a copy whose setup succeeds only after a release knows that it is not up to date', async ({
  page,
  baseURL,
}) => {
  await withReleases(baseURL!, async (url, deploy) => {
    await blockSetup(page)
    await page.goto(url)
    await addPack(page, '20')
    deploy('valid')
    await button(page, 'Settings').click()
    await allowSetup(page)
    await button(page, 'Retry offline setup').click()
    const version = dialog(page).locator('.version')
    await expect(version).toContainText('Update ready')
    await expect(button(page, 'Retry offline setup')).toHaveCount(0)
    await expect(page).toHaveTitle('proteinz')
    await button(page, 'Close').click()
    await comeBack(page)
    await expect(page).toHaveTitle('proteinz v2')
  })
})

test('a copy whose setup failed tries again with the next connection', async ({ page, baseURL }) => {
  await withReleases(baseURL!, async (url) => {
    await blockSetup(page)
    await page.goto(url)
    await expectFirstRun(page)
    await allowSetup(page)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expectReady(page)
  })
})

test('a failed update changes nothing, and a valid one waits for open sheets, ticks and Undo', async ({
  page,
  baseURL,
}) => {
  await withReleases(baseURL!, async (url, deploy) => {
    await page.goto(url)
    await expectReady(page)
    await saveLabel(page)
    await addPack(page, '20')
    await drag(row(page, 'Pack 1'), 100)
    // A worker can remain registered while an asset is evicted. A 200 response
    // with an incorrect body must not restore the readiness marker.
    deploy('damaged')
    await page.evaluate(async () => {
      for (const name of await caches.keys()) {
        const cache = await caches.open(name)
        await cache.delete('/maskable.png', { ignoreSearch: true })
      }
    })
    await page.reload()
    await button(page, 'Settings').click()
    const retry = button(page, 'Retry offline setup')
    await expect(retry).toBeVisible()
    await expect(page.locator('main[data-offline]')).toHaveCount(0)
    deploy('initial')
    await retry.click()
    await button(page, 'Close').click()
    await expectReady(page)
    const update = () =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready
        const worker = new Promise<ServiceWorker>((resolve) => {
          registration.addEventListener('updatefound', () => resolve(registration.installing!), {
            once: true,
          })
        })
        await registration.update()
        const next = await worker
        return new Promise<ServiceWorkerState>((resolve) => {
          const check = () => {
            if (next.state !== 'installing') resolve(next.state)
          }
          next.addEventListener('statechange', check)
          check()
        })
      })
    await submitCode(page, code)
    await typePrice(page, '99')
    deploy('broken')
    expect(await update()).toBe('redundant')
    await expect(page.locator('.till')).toHaveText('€0.99')
    deploy('valid')
    expect(await update()).not.toBe('redundant')
    await expect.poll(() => tookOver(page)).toBe(true)
    await comeBack(page)
    await expect(page.locator('.till')).toHaveText('€0.99')
    await button(page, 'Close').click()
    // The discarded amount can still come back, so the switch keeps waiting.
    await expect(button(page, 'Undo')).toBeVisible()
    await comeBack(page)
    await expect(rows(page)).toHaveCount(2)
    await expect(shelf(page)).toHaveText('€1.29 · 500 g')
    await openScan(page)
    await field(page, 'Name or barcode').fill('Pack')
    await comeBack(page)
    await expect(field(page, 'Name or barcode')).toHaveValue('Pack')
    await expect(page).toHaveTitle('proteinz')
    await button(page, 'Close').click()
    await expect(button(page, 'Undo')).toHaveCount(0, { timeout: 10000 })
    await hold(row(page, 'Pack 1'))
    await comeBack(page)
    // Time for a switch that must not start.
    await page.waitForTimeout(300)
    await expect(page).toHaveTitle('proteinz')
    await button(page, 'Stop selecting').click()
    await comeBack(page)
    await expect(page).toHaveTitle('proteinz v2')
    await expectReady(page)
    await expect(row(page, 'Pack 1')).toHaveAttribute('data-starred')
  })
})

test('close the entire browser, reopen offline, change a price, and reopen again', async ({
  playwright,
  baseURL,
}, info) => {
  const engine = process.env.COLD_WEBKIT ? playwright.webkit : playwright.chromium
  const launch = () =>
    engine.launchPersistentContext(info.outputPath('profile'), {
      locale: 'en-IE',
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      executablePath: process.env.WEBKIT_EXECUTABLE,
    })
  let context = await launch()
  async function open(offline: boolean) {
    await context.setOffline(offline)
    const tab = context.pages()[0] ?? (await context.newPage())
    await tab.goto(baseURL!)
    await expectReady(tab)
    return tab
  }
  try {
    const tab = await open(false)
    await saveLabel(tab)
    await context.close()
    context = await launch()
    const cold = await open(true)
    await submitCode(cold, code)
    await expect(cold.locator('.till')).toHaveText('€1.29')
    await finishPrice(cold, '99')
    await expect(shelf(cold)).toHaveText('€0.99 · 500 g')
    await expect(activeRow(cold).locator('.amount')).toHaveText('€0.47')
    await context.close()
    context = await launch()
    const next = await open(true)
    await findPack(next)
    await expect(shelf(next)).toHaveText('€0.99 · 500 g')
  } finally {
    await context.close()
  }
})
