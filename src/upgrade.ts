import { changeCategory, findMatch } from './draft'
import { other, type Category, type Data, type Product } from './model'
import { checkProduct } from './storage'

// Earlier versions kept unsaved packs apart for a day. Everything now lives in one list.
export const tripKey = 'proteinz.trip'
export const tripSelectionKey = 'proteinz.tripProduct'
const day = 24 * 60 * 60 * 1000

function tripItems(raw: string | null, now: number): { p: Product; category?: Category }[] {
  try {
    const { updated, items } = JSON.parse(raw ?? '{}')
    return Number.isFinite(updated) && now - updated < day && Array.isArray(items) ? items : []
  } catch {
    return []
  }
}

/** Returns the same object if there is nothing to move. */
export function withTrip(data: Data, raw: string | null, now = Date.now()): Data {
  return tripItems(raw, now).reduce((next, item) => {
    try {
      let { p } = item
      const { category } = item
      checkProduct(p)
      if (findMatch(next, p)) return next
      let { categories } = next
      if (!categories.some((c) => c.id === p.category)) {
        if (category?.id === p.category && category.name.trim()) categories = [...categories, category]
        else p = changeCategory(p, other)
      }
      return { ...next, categories, products: [...next.products, p] }
    } catch {
      // One damaged pack must not hold back the others.
      return next
    }
  }, data)
}
