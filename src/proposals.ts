import { findMatch } from './draft'
import { facts, update } from './merge'
import type { Category, Data, Product } from './model'
import { sameName, type Shared } from './shareLink'

export type Proposal = {
  /** Names this exact comparison, so that a tick never counts for another one. */
  key: string
  /** The product as it would be stored. */
  p: Product
  category: Category
  /** The recipient's own version, which p would replace. */
  mine?: Product
  changes: [fact: string, yours: string, shared: string][]
}

/** Compare shared products with the list. Nothing is saved. */
export function propose(data: Data, shared: Shared[]): Proposal[] {
  // A barcode decides first, so replacing a match can never give two products the same code.
  const byCode = shared.map(({ p }) => findMatch(data, { barcode: p.barcode }))
  return shared.map(({ p, category: custom, spare }, i) => {
    // Replace each known product at most once. Another shared product with its ID is new.
    const sameId = data.products.find(({ id }) => id === p.id)
    const mine = byCode[i] ?? (byCode.includes(sameId) ? undefined : sameId)
    if (mine) {
      const next = update(mine, p)
      const after = facts(next)
      const changes = facts(mine).flatMap(([fact, yours], index): Proposal['changes'] => {
        const value = after[index][1]
        return yours === value ? [] : [[fact, yours || '–', value || '–']]
      })
      const category = data.categories.find((c) => c.id === mine.category)!
      return { key: JSON.stringify([p.id, mine.id, changes]), p: next, category, mine, changes }
    }
    const category = custom
      ? (data.categories.find((c) => sameName(c.name, custom.name)) ?? custom)
      : data.categories.find((c) => c.id === p.category)!
    // DIAAS and leucine are not on a label, so a link leaves them out. The category supplies them.
    const { diaas, diaasConfidence, leucineMgPerG, leucineConfidence } = category
    const estimate = 'Category estimate'
    const added: Product = {
      ...p,
      id: sameId ? spare : p.id,
      category: category.id,
      ...{ diaas, diaasConfidence, leucineMgPerG, leucineConfidence },
      origins: { ...p.origins, diaas: estimate, leucineMgPerG: estimate },
    }
    return { key: JSON.stringify([p.id]), p: added, category, changes: [] }
  })
}

/** Store the ticked products. Nothing is stored if one of them is no longer the one that was shown. */
export function accept(data: Data, shared: Shared[], ticked: string[]): Data | undefined {
  const chosen = propose(data, shared).filter(({ key }) => ticked.includes(key))
  if (chosen.length !== ticked.length) return
  return chosen.reduce((next, { p, category, mine }) => {
    const known = next.categories.some((c) => c.id === category.id)
    return {
      ...next,
      categories: known ? next.categories : [...next.categories, category],
      products: mine ? next.products.map((row) => (row.id === mine.id ? p : row)) : [...next.products, p],
    }
  }, data)
}
