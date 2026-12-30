import { expect, test, type Page } from '@playwright/test'
import { activeRow, addPack, fillLabel, finishPrice, openScan, rows } from './labels'
import { button, dialog, expectReady, field } from './navigation'

// Fixed black/white module patterns. The actual bundled decoder reads the pixels.
const codes = {
  '3017620422003':
    '10100011010011001001000100001010011011000110101010101110011011001101100111001011100101000010101',
  '034000470693':
    '10100011010111101010001100011010001101000110101010101110010001001110010101000011101001000010101',
  '96385074': '1010001011010111101111010110111010101001110111001010001001011100101',
}

async function camera(page: Page, bars: string, native = false) {
  await page.addInitScript(
    ({ bars, native }) => {
      Object.defineProperty(window, 'BarcodeDetector', {
        value: native
          ? class {
              static getSupportedFormats() {
                return Promise.resolve(['ean_8', 'ean_13', 'upc_a'])
              }
              detect() {
                return Promise.resolve([{ rawValue: '96385074' }])
              }
            }
          : undefined,
      })
      navigator.mediaDevices.getUserMedia = async () => {
        const canvas = document.createElement('canvas')
        canvas.width = 480
        canvas.height = 260
        const ctx = canvas.getContext('2d')!
        const stream = canvas.captureStream(12)
        const [track] = stream.getTracks()
        Reflect.set(window, 'testTrack', track)
        const timer = setInterval(() => {
          if (track.readyState === 'ended') return clearInterval(timer)
          ctx.fillStyle = 'white'
          ctx.fillRect(0, 0, 480, 260)
          ctx.fillStyle = 'black'
          for (let i = 0; i < bars.length; i++) {
            if (bars[i] === '1') ctx.fillRect(50 + i * 4, 50, 4, 160)
          }
        }, 60)
        return stream
      }
    },
    { bars, native },
  )
}

const trackState = (page: Page) => page.evaluate(() => Reflect.get(window, 'testTrack')?.readyState)
const openCamera = async (page: Page) => {
  await openScan(page)
  await expect.poll(() => trackState(page)).toBe('live')
}

test('the bundled decoder reads a code offline after a forced reload', async ({ page, context }) => {
  const [[code, bars]] = Object.entries(codes)
  await camera(page, bars)
  await page.goto('/')
  await expectReady(page)
  // Shift and reload goes past the worker, and only the developer tools can do the same here.
  const tools = await context.newCDPSession(page)
  await Promise.all([page.waitForEvent('load'), tools.send('Page.reload', { ignoreCache: true })])
  await expectReady(page)
  await context.setOffline(true)
  await button(page, 'Scan a pack').click()
  await expect(dialog(page)).toContainText(code)
})

for (const [code, bars] of Object.entries(codes)) {
  test(
    'the bundled decoder reads ' + code + ' offline and releases the camera',
    async ({ page, context }) => {
      await camera(page, bars)
      await page.goto('/')
      await expectReady(page)
      await context.setOffline(true)
      await page.reload()
      expect(await trackState(page)).toBeUndefined()
      await button(page, 'Scan a pack').click()
      await expect(dialog(page)).toHaveAccessibleName('Copy the label')
      await expect(dialog(page)).toContainText(code)
      await expect(page.locator('input:focus')).toHaveCount(0)
      expect(await trackState(page)).toBe('ended')
    },
  )
}

test('closing, typing, the label form and the background all release the camera', async ({ page }) => {
  await camera(page, '')
  await page.goto('/')
  await openCamera(page)
  await button(page, 'Close').click()
  await expect(dialog(page)).toHaveCount(0)
  expect(await trackState(page)).toBe('ended')
  await openCamera(page)
  await field(page, 'Name or barcode').fill('sk')
  await expect.poll(() => trackState(page)).toBe('ended')
  await button(page, 'Clear').click()
  await expect.poll(() => trackState(page)).toBe('live')
  await button(page, 'No barcode? Type the label').click()
  await expect(dialog(page)).toHaveAccessibleName('Copy the label')
  expect(await trackState(page)).toBe('ended')
  await button(page, 'Close').click()
  await addPack(page, '20')
  await openCamera(page)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(() => trackState(page)).toBe('ended')
})

test('one unknown scan is looked up once and goes straight to the price', async ({ page }) => {
  const requests: unknown[] = []
  await page.route('**/api/off/*', (route) => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({
      json: {
        product: {
          code: '96385074',
          product_name_de: 'Scanned Skyr',
          quantity: '450 g',
          nutrition_data_per: '100g',
          nutriments: { proteins_100g: 11, 'energy-kcal_100g': 63 },
        },
      },
    })
  })
  await camera(page, '', true)
  await page.goto('/')
  await button(page, 'Scan a pack').click()
  await expect(dialog(page)).toHaveAccessibleName('Scanned Skyr')
  await expect(page.locator('.till')).toHaveText('€0.00')
  await expect(page.locator('input:focus')).toHaveCount(0)
  expect(await trackState(page)).toBe('ended')
  await finishPrice(page, '110')
  await expect(activeRow(page).locator('.name')).toHaveText('Scanned Skyr')
  await expect(activeRow(page).locator('.amount')).toHaveText('€0.56')
  expect(requests).toEqual([{ code: '96385074' }])
})

test('without permission a typed barcode still works, and its check digit is verified', async ({ page }) => {
  await page.route('**/api/off/product', (route) => route.fulfill({ status: 404, json: {} }))
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Denied', 'NotAllowedError')
    }
  })
  await page.goto('/')
  await openScan(page)
  await expect(page.getByText('Camera unavailable')).toBeVisible()
  const input = field(page, 'Name or barcode')
  await input.fill('96385075')
  await button(page, 'Use barcode').click()
  await expect(page.getByRole('alert')).toHaveText('Check the barcode length and digits.')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await input.fill('96385074')
  await button(page, 'Use barcode').click()
  await expect(dialog(page)).toHaveAccessibleName('Copy the label')
  await expect(dialog(page)).toContainText('96385074')
})

test('a pack scanned again after an offline cold launch opens its price and stays one product', async ({
  page,
  context,
}) => {
  const code = '034000470693'
  await camera(page, codes[code])
  await page.goto('/')
  await expectReady(page)
  await context.setOffline(true)
  await button(page, 'Scan a pack').click()
  await expect(dialog(page)).toContainText(code)
  await fillLabel(page, 'Per 100 g', '11', '450')
  await button(page, 'Next: price').click()
  await finishPrice(page, '110')
  await page.close()
  const cold = await context.newPage()
  await camera(cold, codes[code])
  await cold.goto('/')
  await button(cold, 'Scan a pack').click()
  await expect(dialog(cold)).toHaveAccessibleName('Pack 1')
  await expect(cold.locator('.till')).toHaveText('€1.10')
  expect(await trackState(cold)).toBe('ended')
  await finishPrice(cold, '99')
  await expect(rows(cold)).toHaveCount(1)
  await expect(activeRow(cold).locator('.shelf')).toHaveText('€0.99 · 450 g')
})
