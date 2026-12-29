import { useEffect, useMemo, useRef, useState } from 'react'
import { fresh, type Data } from './model'
import { commit, ConflictError, load, UnreadableError, validate } from './storage'
import { tripKey, withTrip } from './upgrade'

/** One change to the newest data. Returning nothing refuses it, for example for an outdated edit. */
export type Change = (data: Data) => Data | undefined
/**
 * Resolves to the data that the change was applied to, or to nothing if it was refused or not stored.
 * `erase` also deletes the copy from before an upgrade, or changes nothing.
 */
export type Write = (change: Change, erase?: boolean) => Promise<Data | undefined>
type Stored = { data: Data; revision: number }
type Entry = { change: Change; erase?: boolean; done: (before?: Data) => void }

/**
 * The screen shows a change at once. Storage follows one transaction at a time, and each change is
 * applied to the newest revision, so neither a quick tap nor another tab can undo an earlier one.
 */
export function useCollection() {
  const state = useRef<{ stored?: Stored; queue: Entry[] }>({ queue: [] })
  const [view, setView] = useState(state.current)
  const [temporary, setTemporary] = useState(false)
  const [unreadable, setUnreadable] = useState(false)
  const [error, setError] = useState('')
  const inMemory = useRef(false)
  const writing = useRef(false)

  function update(next: Partial<typeof state.current>) {
    state.current = { ...state.current, ...next }
    setView(state.current)
  }

  async function store(batch: Entry[]): Promise<(Data | undefined)[]> {
    for (;;) {
      const { data, revision } = state.current.stored!
      let next = data
      const accepted = batch.map(({ change }) => {
        const before = next
        const result = change(before)
        next = result ?? before
        return result && before
      })
      try {
        let updated = revision + 1
        if (inMemory.current) validate(next)
        else if (next !== data)
          updated = await commit(
            next,
            revision,
            batch.some(({ erase }) => erase),
          )
        else updated = revision
        // Publish the new revision and drop the finished changes together. Either alone would flicker.
        update({ stored: { data: next, revision: updated }, queue: state.current.queue.slice(batch.length) })
        if (accepted.some(Boolean)) setError('')
        return accepted
      } catch (e) {
        let failure = e as Error
        if (e instanceof ConflictError) {
          try {
            update({ stored: await load() })
            continue
          } catch (again) {
            failure =
              again instanceof UnreadableError
                ? again
                : new Error('Could not reload your products. Try again.')
          }
        }
        update({ queue: state.current.queue.slice(batch.length) })
        if (failure instanceof UnreadableError) setUnreadable(true)
        else setError(failure.message || 'Cannot save. Export a backup and check available storage.')
        return batch.map(() => undefined)
      }
    }
  }

  async function flush() {
    if (writing.current) return
    writing.current = true
    while (state.current.queue.length) {
      const batch = state.current.queue
      const results = await store(batch)
      batch.forEach(({ done }, i) => done(results[i]))
    }
    writing.current = false
  }

  const write: Write = (change, erase) =>
    new Promise((done) => {
      update({ queue: [...state.current.queue, { change, erase, done }] })
      void flush()
    })

  /** Go on without storage, with a list that lasts as long as this page. */
  function startEmpty() {
    inMemory.current = true
    setTemporary(true)
    update({ stored: { revision: 0, data: fresh() } })
  }

  useEffect(() => {
    async function open() {
      try {
        update({ stored: await load() })
      } catch (e) {
        if (e instanceof UnreadableError) return setUnreadable(true)
        startEmpty()
      }
      try {
        const trip = localStorage.getItem(tripKey)
        // Keep the old packs until the list has them. A failed write tries again on the next launch.
        if (trip !== null && (await write((data) => withTrip(data, trip))) && !inMemory.current)
          localStorage.removeItem(tripKey)
      } catch {
        // Local preferences are blocked, so there is no earlier trip to move.
      }
    }
    void open()
  }, [])

  useEffect(() => {
    /** Another tab, or the browser beside the installed app, can have changed the list out of sight. */
    async function refresh() {
      if (document.hidden || inMemory.current || !state.current.stored) return
      const stored = await load().catch((e) => {
        if (e instanceof UnreadableError) setUnreadable(true)
      })
      // A change that is still being written meets the newest list by itself.
      if (stored && !state.current.queue.length && stored.revision > state.current.stored.revision)
        update({ stored })
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  const data = useMemo(
    () => view.stored && view.queue.reduce((next, { change }) => change(next) ?? next, view.stored.data),
    [view],
  )
  return {
    data,
    /** What storage holds, without changes still being written. */
    saved: view.stored?.data,
    /** The same, for code that continues after a write. */
    read: () => state.current.stored!.data,
    busy: view.queue.length > 0,
    temporary,
    /** A later version has changed the stored data, so this one can neither show nor save anything new. */
    unreadable,
    startEmpty,
    error,
    setError,
    write,
  }
}
