import type { nutrients, Product } from './model'
import { decimalText } from './money'

export const nutrientNames: Record<(typeof nutrients)[number], string> = {
  fat: 'Fat',
  saturatedFat: 'Saturated fat',
  carbohydrate: 'Carbohydrate',
  sugars: 'Sugars',
  fiber: 'Fiber',
  salt: 'Salt',
}
const units = { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 }
export type Unit = keyof typeof units
export function gramsFor(amount: number, unit: Unit) {
  return Number((amount * units[unit]).toPrecision(15))
}
export function labelUnit(p: Product) {
  return p.servings === undefined ? 'Per 100 g' : p.servings === 1 ? 'Per pack' : 'Per serving'
}
export function packSize(p: Product) {
  return p.grams
    ? decimalText(+p.grams.toFixed(3)) + ' g' + (p.basis === 'as sold' ? '' : ' ' + p.basis)
    : decimalText(+((p.servings ?? 1) * p.protein).toFixed(3)) + ' g protein'
}

export const day = (date: string | null) =>
  date
    ? new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Date unknown'

/** Allocate once when accepting a manual label. Reordering or repricing never changes its name. */
export function nextPackName(products: Product[]) {
  const names = new Set(products.map((row) => row.name.trim().toLowerCase()))
  let n = 1
  while (names.has('pack ' + n)) n++
  return 'Pack ' + n
}
