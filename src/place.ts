const key = 'proteinz.place'
/** What an update must not reset. The selected product is remembered anyway. */
type Place = { filter?: number; scroll?: number }

const list = () => document.querySelector('.rank-list')

/** Reload into another version and continue at the same place in the list. */
export function reloadInPlace(filter?: number) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ filter, scroll: list()?.scrollTop }))
  } catch {
    // Without it the list starts at the top, as on any launch.
  }
  location.reload()
}

/** Counts once, so an ordinary reload starts with the whole list. */
export function takePlace(): Place {
  try {
    const { filter, scroll } = JSON.parse(sessionStorage.getItem(key) ?? '{}')
    sessionStorage.removeItem(key)
    // Another version wrote this, so take only what fits.
    return {
      filter: Number.isSafeInteger(filter) ? filter : undefined,
      scroll: Number.isFinite(scroll) ? scroll : undefined,
    }
  } catch {
    return {}
  }
}

export const scrollList = (top: number) => list()?.scrollTo({ top, behavior: 'instant' })
