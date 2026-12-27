import { expect, type Locator, type Page } from '@playwright/test'

export const addProduct = (page: Page) => page.getByRole('button', { name: /^Add (first )?product$/ })

export async function expectEmptyFooter(page: Page) {
  const actions = page.getByRole('navigation').getByRole('button')
  await expect(actions).toHaveCount(1)
  await expect(actions).toHaveAccessibleName('Add first product')
  await expect(actions).toHaveText('Add first product')
}

export async function expectSoloFooter(page: Page) {
  const actions = page.getByRole('navigation').getByRole('button')
  await expect(actions).toHaveText(['Add'])
  await expect(actions).toHaveAccessibleName('Add product')
  await expect(page.locator('.ranked')).toHaveCount(1)
  await expect(page.locator('.rank-list').getByRole('button', { name: 'Edit label' })).toBeVisible()
}

// A reload within 24 hours continues the same shopping trip.
export async function startNextTrip(page: Page) {
  await page.clock.setFixedTime(new Date(Date.now() + 25 * 60 * 60 * 1000))
  await page.reload()
}

export async function openSearch(page: Page) {
  await addProduct(page).click()
  const add = page.getByRole('dialog', { name: 'Add product', exact: true })
  await add.getByRole('button', { name: 'Search products', exact: true }).click()
  await expect(add.getByRole('searchbox')).toBeVisible()
}

export async function discard(page: Page) {
  await page.getByRole('button', { name: 'Edit label', exact: true }).click()
  await page.getByRole('button', { name: 'Discard offer', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

// Compare stable geometry by product identity, including absolute number anchors.
// A badge can grow toward the left but cannot move the number to its right.
export function positions(page: Page, scope: 'outer' | 'all' = 'all') {
  const regions =
    '.dial, .target, .target svg, .target .unit, .logotype, .gear, .protein-ruler, .scoreboard, .rank-head, .rank-list, .ranked, .rank-number, .identity, .row-title, .pack-facts, .pack, .numbers, .bill, .calories, .portion, .offer-actions, .offer-actions button'
  const details = scope === 'all' ? ', .rank-head .picker, .rank-head .scope, .cost, .kcal' : ''
  return page.locator(regions + details).evaluateAll((elements) =>
    elements.map((el) => {
      const { x, y, width, height, right } = el.getBoundingClientRect()
      const anchor = el.matches('.cost,.kcal') ? [right, y + height / 2] : [x, y, width, height]
      return [el.closest('.ranked')?.getAttribute('data-id'), el.classList[0], ...anchor]
    }),
  )
}

// An element can intersect the viewport while a sticky header or footer still covers it.
export async function expectUncovered(control: Locator) {
  await expect(control).toBeVisible()
  await expect
    .poll(
      () =>
        control.evaluate((el) => {
          const { left, width, top, bottom } = el.getBoundingClientRect()
          return [top + 2, bottom - 2].every((y) =>
            el.contains(document.elementFromPoint(left + width / 2, y)),
          )
        }),
      { message: 'Check the exposed top and bottom edges of ' + control },
    )
    .toBe(true)
}

export async function expectSavedTarget(page: Page, grams: number) {
  // Rendering is immediate. Check that the last transaction actually committed before ending the session.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve, reject) => {
            const open = indexedDB.open('protein-compare')
            open.onerror = () => reject(open.error)
            open.onsuccess = () => {
              const row = open.result.transaction('data').objectStore('data').get('collection')
              open.result.close()
              row.onerror = () => reject(row.error)
              row.onsuccess = () => resolve(row.result.data.settings.targetGrams)
            }
          }),
      ),
    )
    .toBe(grams)
}
