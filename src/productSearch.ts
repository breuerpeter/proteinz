import { canonical } from './gtin'
import type { Data, Product } from './model'

function normalized(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

// Local matching is identical in the ranking list and Add. Only Add can submit online.
export function productSearch(data: Data, query: string) {
  const terms = normalized(query).split(/\s+/)
  const code = canonical(query)
  return (p: Product) => {
    if (!query || (code && canonical(p.barcode) === code)) return true
    const category = data.categories.find((c) => c.id === p.category)?.name
    const fields = normalized([p.name, p.brand, p.barcode, category, p.retailer].join(' '))
    return terms.every((term) => fields.includes(term))
  }
}
