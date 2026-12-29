import { test, expect } from '@playwright/test'
import { activeRow, addPack, collection, failNextWrite, limit, row } from './labels'
import { button, dialog, expectFirstRun, expectSavedTarget, field, wheel, settled } from './navigation'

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
    await wheel(page).press('PageUp')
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
  await wheel(page).evaluate((el) => {
    for (const key of ['Home', 'End', 'PageDown', 'ArrowLeft'])
      el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  })
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '89')
  // 89 g ÷ 11 g per 100 g
  await expect(page.locator('.dock-facts')).toContainText('809 g to eat')
  await expectSavedTarget(page, 89)
  await page.reload()
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '89')
})

test('a failed target change returns to the stored amount and allows a retry', async ({ page }) => {
  await collection(page, ['p02'])
  await failNextWrite(page)
  await wheel(page).press('Home')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '25')
  await wheel(page).press('Home')
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '1')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('nothing overlaps on the first screen of a short phone, upright or sideways', async ({ page }) => {
  await page.goto('/')
  for (const [width, height] of [
    [320, 480],
    [320, 560],
    [375, 553],
    [740, 420],
  ]) {
    await page.setViewportSize({ width, height })
    await settled(page)
    const box = async (part: string) => (await page.locator(part).first().boundingBox())!
    const [name, turner, question] = [
      await box('.logotype'),
      await box('.protein-wheel'),
      await box('.hello h2'),
    ]
    const size = `${width} x ${height}`
    expect(name.y + name.height, size).toBeLessThanOrEqual(turner.y + turner.height)
    expect(turner.y + turner.height, size).toBeLessThanOrEqual(question.y)
    // The scale runs down both sides, and stays clear of the text and buttons.
    const over = await page.locator('.hello').evaluate((hello) => {
      const range = document.createRange()
      return [...hello.children].flatMap((el) => {
        range.selectNodeContents(el)
        const own = el.matches('button') ? el.getBoundingClientRect() : range.getBoundingClientRect()
        return [...document.querySelectorAll<HTMLElement>('[data-grams]')]
          .filter((mark) => {
            const { left, right, top, bottom } = mark.getBoundingClientRect()
            return left < own.right && right > own.left && top < own.bottom && bottom > own.top
          })
          .map((mark) => mark.dataset.grams + ' on ' + el.textContent)
      })
    })
    expect(over, size).toEqual([])
  }
})

test('the wheel rolls into place once, on the first screen only', async ({ page }) => {
  const rolling = () =>
    page.evaluate(() =>
      document.getAnimations().some((a) => !(a instanceof CSSTransition || a instanceof CSSAnimation)),
    )
  await page.goto('/')
  await expect(wheel(page)).toHaveAttribute('aria-valuenow', '25')
  // It starts five grams short.
  await expect(page.locator('[data-grams="25"]')).toBeAttached()
  expect(await rolling()).toBe(true)
  await settled(page)
  await expect(page.locator('[data-grams="25"]')).toHaveCount(0)
  await addPack(page, '50', '300')
  await page.reload()
  await expect(activeRow(page)).toBeVisible()
  expect(await rolling()).toBe(false)
  await expect(page.locator('[data-grams="25"]')).toHaveCount(0)
})
