import { test, expect } from '@playwright/test'
import { activeRow, addPack, collection, failNextWrite, limit, row } from './labels'
import { button, dialog, expectFirstRun, expectSavedTarget, field, ruler } from './navigation'

test.describe('without a camera', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        value: {
          getUserMedia: async () => {
            throw new DOMException('Denied', 'NotAllowedError')
          },
        },
      })
    })
    await page.goto('/')
  })

  test('the first screen has two ways in and keeps both after closing them', async ({ page }) => {
    await expectFirstRun(page)
    await button(page, 'Scan a pack').click()
    await expect(page.getByText('Camera unavailable')).toBeVisible()
    await expect(field(page, 'Name or barcode')).toBeVisible()
    await expect(button(page, 'No barcode? Type the label')).toBeVisible()
    await expect(page.locator('input:focus')).toHaveCount(0)
    await button(page, 'Close').click()
    await expectFirstRun(page)
    await button(page, 'Type it in').click()
    await expect(dialog(page)).toHaveAccessibleName('Copy the label')
    await page.keyboard.press('Escape')
    await expectFirstRun(page)
    await expect(page.locator('.toast')).toHaveCount(0)
  })

  test('the target is adjustable before the first pack and applies to it', async ({ page }) => {
    await ruler(page).press('PageUp')
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('35 g protein')
    await expectSavedTarget(page, 35)
    await addPack(page, '50', '300')
    await expect(activeRow(page).locator('.amount')).toHaveText('€2.10')
  })

  test('the selected pack survives an interruption', async ({ page }) => {
    await addPack(page, '50', '300')
    await addPack(page, '20')
    await row(page, 'Pack 1').click()
    await page.reload()
    await expect(activeRow(page).locator('.name')).toHaveText('Pack 1')
    await row(page, 'Pack 2').click()
    await expect(limit(page)).toHaveText('Best value up to €1.20')
  })
})

test('rapid target changes keep only the last one', async ({ page }) => {
  await collection(page, ['p02'])
  await ruler(page).evaluate((el) => {
    for (const key of ['Home', 'End', 'PageDown', 'ArrowLeft'])
      el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  })
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '89')
  // 89 g ÷ 11 g per 100 g
  await expect(page.locator('.dock-facts')).toContainText('809 g to eat')
  await expectSavedTarget(page, 89)
  await page.reload()
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '89')
})

test('a failed target change returns to the stored amount and allows a retry', async ({ page }) => {
  await collection(page, ['p02'])
  await failNextWrite(page)
  await ruler(page).press('Home')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '25')
  await ruler(page).press('Home')
  await expect(ruler(page)).toHaveAttribute('aria-valuenow', '1')
  await expect(page.getByRole('alert')).toHaveCount(0)
})
