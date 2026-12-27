import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { resume, useTrip } from './trip'
import { other, blank, fresh, type Product, type Data } from './model'
import { ConflictError, commit, load, sourceUrl, validate } from './storage'
import {
  changeCategory,
  exampleOffer,
  findMatch,
  hasChanges,
  save,
  start,
  type Action,
  type Draft,
} from './draft'
import { lookupOff } from './lookup'
import { useOffline } from './offline'
import { ExchangeContext, useRates } from './exchange'
import { deleteProduct } from './ui'
import Settings from './Settings'
import Offer, { type AddMode } from './Offer'
import './style.css'
import './registry.css'

const selectionKey = 'proteinz.lastProduct'
const tripSelectionKey = 'proteinz.tripProduct'
function lastSelection(recent: Product[]) {
  try {
    const id = localStorage.getItem(tripSelectionKey)
    return recent.some((p) => p.id === id) ? id : localStorage.getItem(selectionKey)
  } catch {
    return null
  }
}
function App() {
  const [store, setStore] = useState<{ data: Data; revision: number }>()
  const [temporary, setTemporary] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [adding, setAdding] = useState<AddMode>()
  const trip = useTrip()
  const [selected, setSelected] = useState(() => lastSelection(trip.items.map((row) => row.p)))
  function remember(id: string | null, onTrip = false) {
    setSelected(id)
    try {
      if (onTrip && id) {
        localStorage.setItem(tripSelectionKey, id)
        return
      }
      localStorage.removeItem(tripSelectionKey)
      if (id) localStorage.setItem(selectionKey, id)
      else localStorage.removeItem(selectionKey)
    } catch {
      // If preferences are blocked, the selection still lasts for this session.
    }
  }
  const [capture, setCapture] = useState<Draft>()
  const quickDirty = useRef(false)
  const [settings, setSettings] = useState(false)
  const [active, setDraft] = useState<Draft>()
  const [feedback, setFeedback] = useState('')
  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => setFeedback(''), 2400)
    return () => clearTimeout(timer)
  }, [feedback])
  const trips = useMemo(
    () => trip.items.filter((item) => store && !findMatch(store.data, item.p)),
    [trip.items, store?.data.products],
  )
  const home = useMemo(() => {
    const saved = store?.data.products
    const chosen = saved?.find((p) => p.id === selected)
    if (chosen) return start(chosen)
    const recent = trips.find((row) => row.p.id === selected)
    if (recent) return resume(recent)
    if (saved?.length) return start(saved.at(-1))
    if (trips.length) return resume(trips.at(-1)!)
    return exampleOffer(store?.data.settings.currency, selected === 'bar')
  }, [store?.data.products, selected, trips, store?.data.settings.currency])
  const draft = active ?? home
  const [online, setOnline] = useState(navigator.onLine)
  const [loading, setLoading] = useState(false)
  const request = useRef<AbortController | null>(null)
  const writing = useRef(false)
  // The next key must start from the last input, even while an earlier save is rendering.
  const [requestedTarget, setTarget] = useState<number>()
  const targetDirty = requestedTarget !== undefined && requestedTarget !== store?.data.settings.targetGrams
  useLayoutEffect(() => {
    // A completed transaction is usable only once write() sees its new revision.
    writing.current = false
  }, [store])
  useEffect(() => {
    if (!store || !targetDirty || writing.current || conflict) return
    const { data } = store
    void write({ ...data, settings: { ...data.settings, targetGrams: requestedTarget } })
  }, [store, requestedTarget, targetDirty, conflict])
  const offline = useOffline(() => {
    return (
      !adding &&
      !document.querySelector('dialog[open], input:focus, select:focus') &&
      !writing.current &&
      !targetDirty &&
      !temporary &&
      !settings &&
      !active &&
      !error &&
      !conflict
    )
  })
  useEffect(() => {
    load()
      .then(setStore)
      .catch(() => {
        setTemporary(true)
        setStore({ revision: 0, data: fresh() })
      })
    const network = () => setOnline(navigator.onLine)
    window.addEventListener('online', network)
    window.addEventListener('offline', network)
    return () => {
      window.removeEventListener('online', network)
      window.removeEventListener('offline', network)
    }
  }, [])
  const { fx, notice } = useRates(
    store?.data.settings.currency ?? 'EUR',
    [...(store?.data.products ?? []), ...trips.map((row) => row.p), draft.p]
      .filter((p) => p.priceCents)
      .map((p) => p.priceCurrency),
    online,
  )
  if (!store) return <main role="status">Opening collection…</main>
  const { data, revision } = store
  const available = { ...data, products: [...data.products, ...trips.map((row) => row.p)] }
  const latest = data.products.find((o) => o.id === draft?.p.id)
  const deleted = !!draft.base && !latest
  const stale = !!(
    draft?.base &&
    latest &&
    JSON.stringify(latest) !== JSON.stringify({ ...draft.base, priceConfirmedAt: latest.priceConfirmedAt })
  )
  function review(reload = false) {
    if (deleted) {
      // Only a subsequent Use label or Save product can bring this draft back.
      setDraft({ ...draft, base: undefined, p: { ...draft.p, priceConfirmedAt: null } })
    } else if (stale && latest) {
      if (reload) {
        setDraft(undefined)
      } else {
        if (
          !confirm(
            'Keep your draft label? Updating the product will overwrite changes to this label from the other tab.',
          )
        )
          return
        setDraft({ ...draft, base: latest })
      }
    }
    setConflict(false)
    setError('')
  }
  function cancelRequest() {
    request.current?.abort()
    setLoading(false)
  }
  async function write(next: Data) {
    if (writing.current || conflict) return false
    writing.current = true
    try {
      if (temporary) validate(next)
      const updated = temporary ? revision + 1 : await commit(next, revision)
      setStore({ data: next, revision: updated })
      // Never leave an editor attached to a deleted record.
      if (next.products.length < data.products.length) {
        const removed = (id: string) => !next.products.some((item) => item.id === id)
        if (selected && data.products.some((row) => row.id === selected) && removed(selected)) remember(null)
        if (active?.base && removed(active.base.id)) setDraft(undefined)
      }
      setError('')
      if (!temporary && next.products.length > data.products.length)
        void navigator.storage?.persist?.().catch(() => false)
      return true
    } catch (e) {
      setTarget(undefined)
      if (e instanceof ConflictError) {
        try {
          setStore(await load())
          setConflict(true)
          setSettings(false)
        } catch {
          writing.current = false
          setError('Could not reload your collection. Try again.')
          return false
        }
      }
      writing.current = false
      setError((e as Error).message || 'Cannot save. Export a backup and check available storage.')
      return false
    }
  }
  function cancelEdit() {
    cancelRequest()
    setCapture(undefined)
    setAdding(undefined)
    setDraft(undefined)
    quickDirty.current = false
    if (!conflict) setError('')
  }

  // The list always reads confirmed labels. Editing never mutates the selected row.
  function change(d: Draft) {
    cancelRequest()
    setCapture(undefined)
    if (d.editing) {
      if (adding !== 'manual') setAdding(undefined)
      setDraft(d)
      return
    }
    const id = trip.record(d, available.products, adding ?? d.fromScan)
    if (id && !available.products.some((row) => row.id === id)) remember(id, true)
    cancelEdit()
  }
  function removeTrip(id: string) {
    trip.remove(id)
    if (selected === id) remember(lastSelection([]))
  }
  function rowDraft(p: Product) {
    const item = trips.find((row) => row.p.id === p.id)
    return item ? resume(item) : start(p)
  }
  function removeRow(p: Product) {
    if (trips.some((row) => row.p.id === p.id)) {
      if (confirm('Remove ' + p.name + ' from this trip?')) removeTrip(p.id)
    } else void deleteProduct(data, p, write)
  }
  function reset() {
    setTarget(undefined)
    trip.clear()
    remember(null)
    setAdding(undefined)
    cancelRequest()
    setDraft(undefined)
    setSettings(false)
  }
  function choose(p: Product) {
    setFeedback('')
    if (adding === 'search') trip.rememberSearch()
    if (home.example && (p.id === 'bar' || p.id === 'yogurt')) {
      setSelected(p.id)
    } else {
      remember(
        p.id,
        trips.some((row) => row.p.id === p.id),
      )
    }
    cancelEdit()
  }
  function replaceLabel(match: Product) {
    if (!draft.base) trip.remove(draft.p.id)
    choose(match)
  }
  async function lookup(d: Draft, initial = false) {
    if (!online || d.p.servings !== undefined) return
    cancelRequest()
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    try {
      const { product, warning } = await lookupOff(d.p.barcode, controller.signal)
      if (controller.signal.aborted) return
      const c = data.categories.find((c) => c.id === product.category)
      const base = c ? changeCategory(d.p, c) : d.p.category === -1 ? changeCategory(d.p, other) : d.p
      const merged = { ...base, ...product, origins: { ...base.origins, ...product.origins } }
      for (const k of Object.keys(d.p.origins) as (keyof Product)[]) {
        if (d.p.origins[k] === 'Edited') {
          Object.assign(merged, { [k]: d.p[k] })
          merged.origins[k] = 'Edited'
        }
      }
      if (d.p.origins.category === 'Edited')
        Object.assign(merged, {
          basis: d.p.basis,
          diaas: d.p.diaas,
          diaasConfidence: d.p.diaasConfidence,
          leucineMgPerG: d.p.leucineMgPerG,
          leucineConfidence: d.p.leucineConfidence,
        })
      // Looking up an existing trip pack fills the editor. Only Use label can replace that pack.
      const complete =
        merged.category >= 0 &&
        (!d.custom || d.custom.category.name.trim()) &&
        !d.invalid.length &&
        (!d.price || merged.priceCents > 0) &&
        sourceUrl(merged.url) &&
        merged.grams &&
        merged.grams !== d.copiedGrams &&
        merged.protein &&
        merged.name.trim()
      setAdding(undefined)
      change({
        ...d,
        p: merged,
        warning,
        editing: !complete || conflict || trips.some((row) => row.p.id === merged.id),
      })
    } catch (e) {
      if (controller.signal.aborted) return
      const failed = { ...d, warning: (e as Error).message }
      if (initial) setCapture(failed)
      else setDraft(failed)
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }
  function useCode(barcode: string) {
    if (adding === 'scan') setAdding(undefined)
    const local = findMatch(available, { barcode })
    if (local) {
      choose(local)
      return
    }
    const d: Draft = {
      ...start({ ...blank(), priceCurrency: data.settings.currency, barcode }, true),
      fromScan: adding === 'search' ? 'search' : 'scan',
    }
    // Keep the previous offer intact while a new code is pending. Manual input
    // and a successful lookup both finish the same acquisition.
    setCapture(d)
    setAdding('manual')
    void lookup(d, true)
  }
  async function submit(action: Action, entry = draft) {
    if (entry.example || stale || writing.current) return
    const p = { ...entry.p, name: entry.p.name.trim() }
    if (
      action === 'prefer' &&
      p.kcal > 0 &&
      p.kcal < 3.8 * p.protein &&
      !confirm(
        'Energy looks low for this protein content. Have you checked that both values use the same portion?',
      )
    )
      return
    const next = save(data, p, action, entry.custom?.category)
    if (!(await write(next))) return
    trip.record(entry, available.products, adding ?? entry.fromScan, true)
    setFeedback({ prefer: 'Preferred product saved', label: 'Changes saved', new: 'Product saved' }[action])
    // Only acquisition selects a different product. A swipe can target another row.
    if (home.p.id === p.id || !available.products.some((row) => row.id === p.id)) remember(p.id)
    else if (selected !== home.p.id) remember(home.p.id, !home.base)
    if (action !== 'prefer') cancelEdit()
  }
  function toggle(p: Product) {
    if (!p.priceCents || data.settings.currencyPending || available.products.length < 2) return
    const entry = rowDraft(p)
    if (!entry.base) return void submit('prefer', entry)
    const preferred = { ...data.preferred }
    if (preferred[p.category] === p.id) delete preferred[p.category]
    else preferred[p.category] = p.id
    void write({ ...data, preferred })
  }
  const ready = offline.ready && !temporary
  function switchAdd(mode?: AddMode) {
    if (mode === adding) return
    if (mode && !adding) {
      if (mode === 'scan' && trip.fallback) mode = trip.fallback
      setFeedback('')
    }
    if (adding === 'manual') {
      if ((draft.editing ? hasChanges(draft) : quickDirty.current) && !confirm('Discard this label?')) return
      cancelRequest()
      setCapture(undefined)
      setDraft(undefined)
      quickDirty.current = false
    }
    setAdding(mode)
  }
  function openSettings() {
    setFeedback('')
    cancelRequest()
    setSettings(true)
  }
  const problem = (error || stale) && (
    <div className="notice error" role="alert">
      {deleted
        ? 'This product was deleted in another tab. Review your edits before using or saving it again.'
        : error}
      {stale ? (
        <>
          <p>
            The saved record for {latest?.name} changed. Reload the latest product or review your changes
            before overwriting it.
          </p>
          <button onClick={() => review(true)}>Reload latest label</button>
          <button onClick={() => review()}>Keep my draft label</button>
        </>
      ) : (
        conflict && <button onClick={() => review()}>Review changes</button>
      )}
    </div>
  )
  return (
    <ExchangeContext value={fx}>
      <main
        className="offer"
        inert={settings}
        aria-hidden={settings || undefined}
        title={ready ? 'Ready offline' : undefined}
      >
        {temporary && (
          <div className="notice">
            Storage unavailable. Saves last only in this tab. Export a backup before closing.{' '}
            <button
              onClick={() => {
                if (confirm('Retry storage by reloading? Export any temporary products first.'))
                  location.reload()
              }}
            >
              Retry storage
            </button>
          </div>
        )}
        {trip.unavailable && (
          <div role="alert" className="notice">
            This trip is available in this tab only. Save products to keep them.
          </div>
        )}
        {feedback && (
          <div role="status" className="save-feedback">
            {feedback}
          </div>
        )}
        <Offer
          home={home}
          target={requestedTarget ?? data.settings.targetGrams}
          draft={draft}
          setTarget={(update) =>
            !conflict && setTarget((current) => update(current ?? data.settings.targetGrams))
          }
          problem={problem}
          mode={adding}
          tripCategories={trips.flatMap(({ category }) => category ?? [])}
          capture={capture}
          cancelLookup={cancelRequest}
          replaceLabel={replaceLabel}
          trip={trips.map((row) => row.p)}
          quickDirty={(value) => {
            quickDirty.current = value
          }}
          newLabel={change}
          cancelEdit={cancelEdit}
          switchAdd={switchAdd}
          camera={trip.camera}
          choose={choose}
          data={data}
          write={write}
          set={change}
          busy={stale || conflict}
          finish={() => {
            removeTrip(draft.p.id)
            cancelEdit()
          }}
          settings={openSettings}
          code={useCode}
          submit={submit}
          actions={{
            edit: (row) => change({ ...rowDraft(row), editing: true }),
            star: toggle,
            remove: removeRow,
          }}
          lookup={() => lookup(draft)}
          loading={loading}
          online={online}
        />
      </main>
      {settings && (
        <Settings
          rates={notice}
          retryOffline={offline.failed ? offline.retry : undefined}
          data={data}
          write={write}
          close={() => setSettings(false)}
          reset={reset}
          temporary={temporary}
          failure={error}
        />
      )}
    </ExchangeContext>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
