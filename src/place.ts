const key = 'proteinz.place'
/** What an update must not reset. The selection is here too, because another copy can remember its own. */
type Place = { selected?: string; filter?: number; scroll?: number }

const list = () => document.querySelector('.rank-list')

/** Before a reload into another version, which then continues at the same place in the list. */
export function savePlace(place: Omit<Place, 'scroll'>) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ ...place, scroll: list()?.scrollTop }))
  } catch {
    // Without it the list starts at the top, as on any launch.
  }
}

export function savedPlace(): Place {
  try {
    const { selected, filter, scroll } = JSON.parse(sessionStorage.getItem(key) ?? '{}')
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

/** Once a list is open. It counts only once, so an ordinary reload starts with the whole list. */
export function forgetPlace() {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // It could not be saved either.
  }
}

export const scrollList = (top: number) => list()?.scrollTo({ top, behavior: 'instant' })
