import { expect, test } from '@playwright/test'
import {
  activeRow,
  addPack,
  dock,
  fillLabel,
  finishPrice,
  limit,
  openLabel,
  row,
  rows,
  save,
  openProduct,
} from './labels'
import { button, dialog, expectFirstRun, expectReady, exportBackup, field, prompts } from './navigation'

test('the first shop, from an empty list to an offline comparison', async ({ page, context }) => {
  const messages = prompts(page)
  await page.goto('/')
  await expectFirstRun(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('25 g protein')

  await button(page, 'Type it in').click()
  await fillLabel(page, 'Per pack', '50')
  await button(page, 'Next: price').click()
  await finishPrice(page, '300')
  await expect(rows(page)).toHaveCount(1)
  await expect(activeRow(page).locator('.name')).toHaveText('Pack 1')
  await expect(activeRow(page).locator('.amount')).toHaveText('€1.50')
  await expect(page.locator('.dock-facts')).toHaveText('0.5 packs')
  await expect(page.locator('.rank-head')).toHaveCount(0)
  await expect(page.locator('.gap, .dock-limit')).toHaveText(['', ''])

  await openLabel(page)
  await fillLabel(page, 'Per pack', '20')
  await button(page, 'Next: price').click()
  await expect(page.locator('.live')).toHaveText('Best value up to €1.20')
  await button(page, 'Skip price').click()
  await expect(activeRow(page).locator('.name')).toHaveText('Pack 2')
  await expect(activeRow(page).locator('.shelf')).toHaveText('No price · 20 g protein')
  await expect(activeRow(page).locator('.amount')).toHaveText('–')
  await expect(page.locator('.dock-facts')).toHaveText('1.25 packs')
  await expect(limit(page)).toHaveText('Best value up to €1.20')

  await dock(page).click()
  await expect(page.locator('.till')).toHaveText('€0.00')
  await finishPrice(page, '100')
  await expect(activeRow(page).locator('.amount')).toHaveText('€1.25')
  await expect(activeRow(page)).toHaveAttribute('data-leads')
  const first = row(page, 'Pack 1')
  await expect(first.locator('.gap')).toHaveText('€0.25 more')
  await expect(rows(page).locator('.name')).toHaveText(['Pack 2', 'Pack 1'])
  await first.click()
  await expect(row(page, 'Pack 2').locator('.gap')).toHaveText('€0.25 less')
  await expect(limit(page)).toHaveText('Best value up to €2.50')
  await expect(rows(page).locator('.name')).toHaveText(['Pack 2', 'Pack 1'])

  await expectReady(page)
  await context.setOffline(true)
  await page.reload()
  await expect(rows(page).locator('.name')).toHaveText(['Pack 2', 'Pack 1'])
  await expect(activeRow(page).locator('.name')).toHaveText('Pack 1')
  expect((await exportBackup(page)).products).toMatchObject([
    { name: 'Pack 1', priceCents: 300, protein: 50, servings: 1 },
    { name: 'Pack 2', priceCents: 100, protein: 20, servings: 1 },
  ])
  expect(messages).toEqual([])
})

test('a pack stays on the list for good, long after the old one-day trip', async ({ page }) => {
  await page.goto('/')
  await addPack(page, '20')
  await addPack(page, '30', '199')
  await page.clock.setFixedTime(new Date(Date.now() + 40 * 24 * 60 * 60 * 1000))
  await page.reload()
  await expect(rows(page)).toHaveCount(2)
  await expect(row(page, 'Pack 1').locator('.shelf')).toContainText('No price')
})

test('two packs without a price can be priced in either order without inventing a rank', async ({ page }) => {
  await page.goto('/')
  await addPack(page, '50')
  await addPack(page, '20')
  await expect(page.locator('[data-leads], [data-tall]')).toHaveCount(0)
  await expect(page.locator('.gap')).toHaveText(['', ''])
  await expect(limit(page)).toHaveText('Add its price')
  await dock(page).click()
  await finishPrice(page, '120')
  await expect(page.locator('[data-leads]')).toHaveCount(0)
  await row(page, 'Pack 1').click()
  await expect(limit(page)).toHaveText('Best value up to €3.00')
  await dock(page).click()
  await finishPrice(page, '300')
  await expect(page.locator('[data-leads]')).toHaveCount(2)
  await expect(row(page, 'Pack 2').locator('.gap')).toHaveText('same')
})

test('printed servings survive later edits of a counted pack', async ({ page }) => {
  await page.goto('/')
  await openLabel(page)
  await fillLabel(page, 'Per serving', '10', '2')
  await button(page, 'Next: price').click()
  await finishPrice(page, '120')
  await expect(page.locator('.dock-facts')).toHaveText('1.25 packs')
  await openProduct(page)
  await expect(dialog(page).getByRole('heading', { name: 'Per serving' })).toBeVisible()
  await field(page, 'Pack weight (g)').fill('50')
  await field(page, 'Name').fill('Snack')
  await field(page, 'Energy (kcal)').fill('100')
  await save(page)
  await expect(page.locator('.dock-facts')).toHaveText('250 kcal · 63 g to eat')
  await page.reload()
  await expect(activeRow(page).locator('.name')).toHaveText('Snack')
  await expect(activeRow(page).locator('.amount')).toHaveText('€1.50')
  await openProduct(page)
  await expect(field(page, 'Servings in pack')).toHaveValue('2')
})
