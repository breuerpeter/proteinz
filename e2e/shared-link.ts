import { randomUUID } from 'node:crypto'
import { deflateSync } from 'node:zlib'
import { expect, type Page } from '@playwright/test'
import { ja } from './labels'
import { dialog, settled } from './navigation'

/** One product in the documented order of a version 1 link. Tests write links without the app. */
export const skyr = [
  ...['0b5af1de8c3d4c5e9f00112233445566', ja, 'ja!', '4337256114837', 0, 'as sold', 0, 500, 10.6, 65],
  ...[0.1, null, 0.2, '<0.1', 4, 4, 129, 'EUR', Date.parse('2026-12-12T10:00:00Z'), 'REWE', null, '', 0],
]
export const newId = () => randomUUID().replaceAll('-', '')
export const change = (values: Record<number, unknown>) =>
  skyr.map((value, i) => (i in values ? values[i] : value))
/** Another product, without a barcode. */
export const another = (name: string, values: Record<number, unknown> = {}) =>
  change({ 0: newId(), 1: name, 3: '', ...values })
export const linkTo = (...rows: unknown[][]) =>
  '/#import=' + deflateSync(JSON.stringify(rows)).toString('base64').replace(/=+$/, '') + '&v=1'

export const offer = (page: Page) => page.getByRole('dialog', { name: 'Shared products', exact: true })
/** Stands above unsaved input, which the offer never covers. */
export const waiting = (page: Page) =>
  page.getByRole('status').filter({ hasText: 'Save or close this first. Then the shared products open.' })
/** A link tapped in another app while proteinz is open changes only the fragment. */
export const receive = (page: Page, link: string) => page.evaluate((url) => location.assign(url), link)
/** Save new products from a link. */
export async function take(page: Page, ...rows: unknown[][]) {
  await page.goto(linkTo(...rows))
  await offer(page).getByRole('button', { name: /^Save/ }).click()
  await expect(dialog(page)).toHaveCount(0)
  // The stage shrinks from its first-run height, as after restoring a backup.
  await settled(page)
}
