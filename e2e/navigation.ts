import { expect, type Locator, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { Data } from '../src/model'

export const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true })
export const field = (scope: Page | Locator, name: string) => scope.getByLabel(name, { exact: true })
export const dialog = (page: Page) => page.getByRole('dialog')
export const wheel = (page: Page) => page.getByRole('slider', { name: 'Grams of protein' })

export async function expectFirstRun(page: Page) {
  await expect(page.getByRole('heading', { name: 'What does your protein really cost?' })).toBeVisible()
  await expect(button(page, 'Scan a pack')).toHaveCount(1)
  await expect(button(page, 'Type it in')).toBeVisible()
  await expect(page.locator('.board, .row, .dock')).toHaveCount(0)
}

// Compare stable geometry by product identity. Amounts and differences are anchored at their right edge,
// so they may grow toward the name, and a name may end earlier but never start elsewhere.
export function positions(page: Page) {
  const fixed =
    '.dial, .wheel-face, .target, .target svg, .logotype, .gear, .protein-wheel, .board, .rank-head, .picker, .rank-list, .row, .box, .star, .dock, .dock-product, .dock-scan'
  const left = '.name, .shelf'
  const right = '.row .amount, .row .gap'
  return page.locator([fixed, left, right].join()).evaluateAll(
    (elements, [left, right]) => [
      document.querySelector('.rank-list')?.scrollTop,
      ...elements.map((el) => {
        const box = el.getBoundingClientRect()
        const { x, y, width, height } = box
        const place = el.matches(left)
          ? [x, y, height]
          : el.matches(right)
            ? [box.right, y]
            : [x, y, width, height]
        const id = el.closest('.row')?.getAttribute('data-id')
        return [id, el.getAttribute('class'), ...place.map((n) => Math.round(n * 100) / 100)]
      }),
    ],
    [left, right],
  )
}

export const settled = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready
    await Promise.allSettled(document.getAnimations().map((animation) => animation.finished))
  })

// An element can intersect the viewport while a sticky header, footer or dock still covers it.
export async function expectUncovered(control: Locator) {
  await expect(control).toBeVisible()
  await expect
    .poll(
      () =>
        control.evaluate((el) => {
          const { left, width, top, bottom } = el.getBoundingClientRect()
          return [top + 2, bottom - 2].every((y) => {
            const hit = document.elementFromPoint(left + width / 2, y)
            return el.contains(hit) || !!hit?.closest('label')?.contains(el)
          })
        }),
      { message: 'Check the exposed top and bottom edges of ' + control },
    )
    .toBe(true)
}

/** What IndexedDB holds. The screen is ahead of it while a write is pending. */
export const stored = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Data>((resolve, reject) => {
        const open = indexedDB.open('protein-compare')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const row = open.result.transaction('data').objectStore('data').get('collection')
          open.result.close()
          row.onerror = () => reject(row.error)
          row.onsuccess = () => resolve(row.result.data)
        }
      }),
  )
export const expectSavedTarget = (page: Page, grams: number) =>
  expect.poll(async () => (await stored(page)).settings.targetGrams).toBe(grams)

export type Backup = Data & { format: string; schemaVersion: number; exportedAt: string }
export async function exportBackup(page: Page): Promise<Backup> {
  await button(page, 'Settings').click()
  const download = page.waitForEvent('download')
  await button(page, 'Export backup').click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^proteinz-\d{4}-\d{2}-\d{2}\.json$/)
  const backup = JSON.parse(await readFile(await file.path(), 'utf8'))
  await button(page, 'Close').click()
  return backup
}

export const expectReady = (page: Page) => expect(page.locator('main[data-offline="ready"]')).toBeAttached()

/** What a phone does when the app returns from the background. */
export const comeBack = (page: Page) =>
  page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')))

/** Any browser prompt. A deletion or a closed sheet must never show one. */
export function prompts(page: Page) {
  const messages: string[] = []
  page.on('dialog', (d) => {
    messages.push(d.message())
    void d.dismiss()
  })
  return messages
}
