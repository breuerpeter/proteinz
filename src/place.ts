const key = 'proteinz.place'
/** What an update must not reset. The selection is here too, because another copy can remember its own. */
type Place = { selected?: string; filter?: number; scroll?: number }

const list = () => document.querySelector('.rank-list')

/** Reload into another version and continue at the same place in the list, or at the one given without a list. */
export function reloadInPlace(place: Place) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ ...place, scroll: list()?.scrollTop ?? place.scroll }))
  } catch {
    // Without it the list starts at the top, as on any launch.
  }
  location.reload()
}

/** Counts once, so an ordinary reload starts with the whole list. */
export function takePlace(): Place {
  try {
    const { selected, filter, scroll } = JSON.parse(sessionStorage.getItem(key) ?? '{}')
    sessionStorage.removeItem(key)
    // Another version wrote this, so take only what fits.
    return {
      selected: typeof selected === 'string' ? selected : undefined,
      filter: Number.isSafeInteger(filter) ? filter : undefined,
      scroll: Number.isFinite(scroll) ? scroll : undefined,
    }
  } catch {
    return {}
  }
}

export const scrollList = (top: number) => list()?.scrollTo({ top, behavior: 'instant' })
