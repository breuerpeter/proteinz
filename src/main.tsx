import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { createRoot } from 'react-dom/client'
import { useCollection, type Change } from './collection'
import {
  complete,
  copySize,
  fill,
  findMatch,
  findReturned,
  hasChanges,
  lowEnergy,
  remove,
  restore,
  save,
  star,
  start,
  type Draft,
  type Removed,
} from './draft'
import { ExchangeContext, useRates } from './exchange'
import Keypad from './Keypad'
import { nextPackName } from './label'
import { lookupOff, NotFound } from './lookup'
import { listing } from './math'
import { blank, type Data, type Product, type Sort } from './model'
import { useOffline } from './offline'
import Offer, { inView } from './Offer'
import { forgetPlace, savedPlace, savePlace, scrollList } from './place'
import ProductEditor from './ProductEditor'
import { accept, type Proposal } from './proposals'
import QuickLabel, { emptyEntry, typedEntry, type Entry } from './QuickLabel'
import Scan from './Scan'
import Settings, { chooseCurrency } from './Settings'
import SharedProducts, { type Incoming } from './SharedProducts'
import { isShareLink, maxLink, readLink, shareLink } from './shareLink'
import { Dialog, Sheet, UndoMessage } from './ui'
import Unreadable from './Unreadable'
import { tripSelectionKey } from './upgrade'
import './style.css'
import './registry.css'
import './sheets.css'

const selectionKey = 'proteinz.lastProduct'
function lastSelection() {
  try {
    return localStorage.getItem(tripSelectionKey) ?? localStorage.getItem(selectionKey)
  } catch {
    return null
  }
}
function rememberSelection(id: string | null) {
  try {
    localStorage.removeItem(tripSelectionKey)
    if (id) localStorage.setItem(selectionKey, id)
    else localStorage.removeItem(selectionKey)
  } catch {
    // If preferences are blocked, the selection still lasts for this session.
  }
}

/** Ask the browser to keep the list when it runs out of space. */
const persist = () => void navigator.storage?.persist?.().catch(() => false)

/** A message stands at the top of its sheet, which can be scrolled far down when a tap causes it. */
const reveal = (message: HTMLElement | null) => message?.scrollIntoView({ block: 'nearest' })

type Task =
  // A barcode is looked up, or it was not found and the shopper checks it.
  | { view: 'scan'; pending?: Draft; check?: string }
  | { view: 'label'; entry: Entry; barcode: string; note?: string }
  | { view: 'price'; draft: Draft; back?: Task }
  | { view: 'product'; draft: Draft }
/** Input that closing this sheet would discard. */
const unsaved = (task: Task) =>
  'draft' in task ? hasChanges(task.draft) : task.view === 'label' && typedEntry(task.entry)
type Undo =
  | { text: string; task: Task }
  // Deletions made while the message is open share it. The reference is the product selected before them.
  | { text: string; removed: Removed[]; reference?: string }

const samePrice = (a: Product, b: Product) =>
  a.priceCents === b.priceCents && a.priceCurrency === b.priceCurrency
const pick = ({ priceCents, priceCurrency }: Product) => ({ priceCents, priceCurrency })
const sameRecord = (a: Product, b: Product) =>
  JSON.stringify({ ...a, priceConfirmedAt: null }) === JSON.stringify({ ...b, priceConfirmedAt: null })

function App() {
  const collection = useCollection()
  const { data, saved, busy, temporary, unreadable, error, setError, write } = collection
  // Where an update interrupted this list.
  const [place] = useState(savedPlace)
  const [selected, setSelected] = useState(() => place.selected ?? lastSelection())
  const [filter, setFilter] = useState(place.filter)
  const [task, setTask] = useState<Task>()
  const [sheet, setSheet] = useState<'settings' | 'offline'>()
  const [undo, setUndo] = useState<Undo>()
  const [copied, setCopied] = useState(false)
  const [incoming, setIncoming] = useState<Incoming>()
  // Products picked for one action. A sheet ends that. Picks made behind one wait until it closes.
  const [picked, tick] = useState<string[]>()
  const ticked = task || sheet || incoming ? undefined : picked
  const [returned, setReturned] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const request = useRef<AbortController | null>(null)
  // What is open now, for a share menu that finishes later.
  const latest = useRef({ task, picked })
  latest.current = { task, picked }

  useEffect(() => {
    const network = () => setOnline(navigator.onLine)
    window.addEventListener('online', network)
    window.addEventListener('offline', network)
    return () => {
      window.removeEventListener('online', network)
      window.removeEventListener('offline', network)
    }
  }, [])
  const receive = useEffectEvent((offer: Incoming) => {
    setIncoming(offer)
    setSheet(undefined)
    // Unsaved input is settled first. Any other sheet closes, so the offer shows at once.
    if (!task || !unsaved(task)) go()
  })
  useEffect(() => {
    // Opening a link while the app is running changes only its address. The link stays there until the
    // shopper decides, because an update can still reload the page at launch.
    async function read() {
      const link = location.href
      if (!isShareLink(link)) return
      const offer = await readLink(link).then(
        (shared) => ({ link, shared }),
        (e: Error) => ({ link, shared: [], broken: e.message }),
      )
      if (location.href === link) receive(offer)
    }
    void read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  const idle = !task && !incoming && !sheet && !ticked && !undo && !busy && !temporary && !error
  const home = data?.products.find((p) => p.id === selected) ?? data?.products.at(-1)
  // Another tab can delete the selected product or move it out of the category in view. Then show all.
  const category = home?.category === filter ? filter : undefined
  // Until the stored list opens, the place that an earlier version saved still waits for it.
  const opened = !!data && !temporary
  const update = () => {
    if (opened) savePlace({ selected: home?.id, filter: category })
    location.reload()
  }
  const offline = useOffline({
    // A row that a swipe is about to delete is still on the list.
    isIdle: () => idle && !document.querySelector('dialog[open], .row[data-armed]'),
    stuck: unreadable && !data,
    reload: update,
  })
  // A later version has moved the stored data on, so this copy can save nothing more. Launch again. That opens
  // the later version, or says that the products are safe.
  const outdated = unreadable && opened
  const relaunch = useEffectEvent(update)
  useEffect(() => {
    // Offline and without the stored app there is nothing to launch. Try again with the next connection.
    if (outdated)
      fetch('/').then(
        () => relaunch(),
        () => {},
      )
  }, [outdated, online])
  // The list first reveals the selected product, so this has to come after it.
  useLayoutEffect(() => {
    if (!opened) return
    if (place.scroll !== undefined) scrollList(place.scroll)
    forgetPlace()
  }, [opened, place])
  const editing = task && 'draft' in task ? [task.draft.p] : []
  const { fx, notice } = useRates(
    data?.settings.currency ?? 'EUR',
    [...(data?.products ?? []), ...editing].filter((p) => p.priceCents).map((p) => p.priceCurrency),
    online,
  )
  if (unreadable && !data) return <Unreadable update={offline.update} startEmpty={collection.startEmpty} />
  if (!data || !saved) return <main role="status">Opening your products…</main>
  const { products, settings } = data

  function choose(id: string | null) {
    setSelected(id)
    // A temporary list must not change what a later launch finds.
    if (!temporary) rememberSelection(id)
  }
  function select(p?: Product) {
    choose(p?.id ?? null)
    if (p && p.category !== category) setFilter(undefined)
  }
  function go(next?: Task) {
    request.current?.abort()
    setLoading(false)
    setError('')
    tick(undefined)
    setTask(next)
  }
  function show(next: 'settings' | 'offline') {
    setError('')
    tick(undefined)
    setSheet(next)
    if (next === 'settings') offline.check()
  }
  function close() {
    if (!task) return
    if (task.view === 'price' && task.back) return go(task.back)
    if (unsaved(task))
      setUndo({ text: 'draft' in task && task.draft.base ? 'Changes discarded' : 'Label discarded', task })
    go()
  }
  function details(p: Product) {
    go({ view: p.priceCents ? 'product' : 'price', draft: start(p, p) })
  }
  const label = (barcode = '', note?: string): Task => ({ view: 'label', entry: emptyEntry, barcode, note })

  function setStar(id: string, on: boolean) {
    void write((data) => star(data, id, on))
  }
  function leader({ products, settings }: Data, category?: number) {
    return listing(inView(products, category), settings.sort, fx)[0]?.product
  }
  /** The list shows a change and the product it selects at once. A failed write takes both back. */
  async function writeAndSelect(change: Change, choose: (after: Data) => Product | undefined) {
    const shown = choose(change(data!) ?? data!)
    if (shown) select(shown)
    const before = await write(change)
    if (!shown) return before
    // Another tab can have changed the list that this was written to.
    const next = before ? choose(change(before)!) : home
    if (next?.id !== shown.id) select(next)
    if (!before) setFilter(filter)
    return before
  }
  async function removeProducts(ids: string[]) {
    if (!products.some(({ id }) => ids.includes(id))) return
    const current = home && ids.includes(home.id) ? home : undefined
    go()
    setReturned([])
    const before = await writeAndSelect(
      (data) => remove(data, ids).data,
      (after) => current && (leader(after, category) ?? leader(after)),
    )
    if (!before) return tick((now) => now ?? ticked)
    // Another tab can have changed or deleted these since they were shown. Undo returns what this write took.
    const { removed } = remove(before, ids)
    if (!removed.length) return
    setUndo((now) => {
      const earlier = now && 'removed' in now ? now : undefined
      const all = [...(earlier?.removed ?? []), ...removed]
      const text = all.length > 1 ? all.length + ' products deleted' : removed[0].product.name + ' deleted'
      return { text, removed: all, reference: earlier?.reference ?? current?.id }
    })
  }
  async function runUndo() {
    if (!undo) return
    setUndo(undefined)
    if ('task' in undo) return go(undo.task)
    const { removed, reference } = undo
    setReturned(removed.map(({ product }) => product.id))
    const current = removed.find(({ product }) => product.id === reference)?.product
    const done = await writeAndSelect(
      (data) => restore(data, removed),
      (after) => current && findReturned(after, current),
    )
    if (!done) setUndo((now) => now ?? undo)
  }

  async function share(products: Product[]) {
    setError('')
    const link = await shareLink(products, data!)
    if (link.length > maxLink) return setError('That is too much for one link. About 20 products fit.')
    const names = products.slice(0, 3).map((p) => p.name)
    const more = products.length > 3 ? ' and ' + (products.length - 3) + ' more' : ''
    try {
      // Some apps keep only one of text and url, so the text carries both.
      if (typeof navigator.share === 'function')
        await navigator.share({ text: names.join(', ') + more + '\n' + link })
      else {
        await navigator.clipboard.writeText(link)
        setCopied(true)
      }
    } catch (e) {
      // Leaving the menu, or a second tap while it opens, is not a failure.
      if (!['AbortError', 'InvalidStateError'].includes((e as Error).name))
        setError('Could not share. Try again.')
      return
    }
    // Some menus leave the page usable. End only what this one was opened from.
    if (latest.current.task === task && latest.current.picked === picked) go()
  }
  function closeOffer() {
    // Another link can arrive while this one is being saved. Leave the newer offer open.
    if (location.href === incoming?.link) history.replaceState(null, '', location.pathname + location.search)
    setIncoming((now) => (now === incoming ? undefined : now))
    setError('')
  }
  async function saveShared({ shared }: Incoming, chosen: Proposal[]) {
    setError('')
    const keys = chosen.map(({ key }) => key)
    const change: Change = (data) => accept(data, shared, keys)
    if (await writeAndSelect(change, () => chosen[0].p)) {
      persist()
      return closeOffer()
    }
    if (!accept(collection.read(), shared, keys))
      setError('Your list changed. Check the products again before saving.')
  }

  /** Store a label. A new one joins the list, an existing one replaces the version this edit started from. */
  async function submit({ p, base, custom }: Draft) {
    setError('')
    const product = { ...p, name: p.name.trim() }
    const ok = await write((data) => {
      const now = data.products.find((row) => row.id === p.id)
      if (base && !(now && sameRecord(now, base))) return
      return save(data, product, custom?.category)
    })
    if (!ok) return
    if (!base) {
      select(product)
      persist()
    } else if (p.id === home?.id && p.category !== category) setFilter(undefined)
    go()
  }
  async function finishPrice({ draft, back }: Extract<Task, { view: 'price' }>) {
    const { p, base } = draft
    if (!base) {
      if (complete(draft, data!.categories)) await submit(draft)
      else go({ view: 'product', draft })
      return
    }
    if (!samePrice(p, base)) {
      const { priceCents, priceCurrency } = p
      const ok = await write((data) => {
        const now = data.products.find((row) => row.id === p.id)
        return now && samePrice(now, base) ? save(data, { ...now, priceCents, priceCurrency }) : undefined
      })
      if (!ok) return
    }
    if (back?.view !== 'product' || !hasChanges(back.draft)) return go()
    // The price is stored. Label edits that are still open continue on top of it.
    const now = collection.read().products.find((row) => row.id === p.id)
    if (!now) return go(back)
    const { priceCents, priceCurrency, priceConfirmedAt } = now
    const { draft: open } = back
    go({
      view: 'product',
      draft: {
        ...open,
        base: { ...open.base!, priceCents, priceCurrency, priceConfirmedAt },
        p: { ...open.p, priceCents, priceCurrency, priceConfirmedAt },
      },
    })
  }

  async function lookup(draft: Draft, from: 'camera' | 'field' | 'product') {
    request.current?.abort()
    const controller = new AbortController()
    const { signal } = controller
    request.current = controller
    setLoading(true)
    try {
      const { product, warning } = await lookupOff(draft.p.barcode, signal)
      if (signal.aborted) return
      const next = { ...fill(draft, product, data!.categories), warning }
      if (from !== 'product' && complete(next, data!.categories) && !lowEnergy(next.p))
        setTask({ view: 'price', draft: next })
      else setTask({ view: 'product', draft: { ...next, changed: true } })
    } catch (e) {
      if (signal.aborted) return
      const { message } = e as Error
      const { barcode } = draft.p
      if (from === 'product') setTask({ view: 'product', draft: { ...draft, warning: message } })
      else if (from === 'camera' && e instanceof NotFound) setTask({ view: 'scan', check: barcode })
      else setTask(label(barcode, message))
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }
  function useCode(barcode: string, scanned = false) {
    const known = findMatch(data!, { barcode })
    if (known) {
      select(known)
      return go({ view: 'price', draft: start(known, known) })
    }
    if (!online) return go(label(barcode, 'You are offline, so copy the label.'))
    const draft = start({ ...blank(), barcode, priceCurrency: settings.currency })
    go({ view: 'scan', pending: draft })
    void lookup(draft, scanned ? 'camera' : 'field')
  }

  function edit(draft: Draft) {
    request.current?.abort()
    setLoading(false)
    setTask({ ...task, draft } as Task)
  }
  const failure = error && (
    <div className="notice error" role="alert" ref={reveal}>
      {error}
    </div>
  )
  function conflict(task: Extract<Task, { draft: Draft }>) {
    const { p, base } = task.draft
    if (!base || busy) return
    const now = saved!.products.find((row) => row.id === p.id)
    if (now && (task.view === 'price' ? samePrice : sameRecord)(now, base)) return
    const mine = task.view === 'price' && now ? { ...now, ...pick(p) } : p
    return (
      <div className="notice" role="alert" ref={reveal}>
        {now ? 'This product changed in another tab.' : 'This product was deleted in another tab.'}
        <div className="line">
          <Button
            variant="outline"
            onClick={() => (now ? go({ ...task, back: undefined, draft: start(now, now) } as Task) : go())}
          >
            {now ? 'Use the newer version' : 'Leave it deleted'}
          </Button>
          <Button variant="outline" onClick={() => edit({ ...task.draft, base: now, p: mine })}>
            Keep mine
          </Button>
        </div>
      </div>
    )
  }

  function content(task: Task) {
    if (task.view === 'scan')
      return (
        <Scan
          data={data!}
          online={online}
          pending={task.pending?.p.barcode}
          check={task.check}
          problem={failure}
          choose={(p) => {
            select(p)
            go()
          }}
          code={useCode}
          confirm={() => go(label(task.check))}
          type={() => go(label(task.pending?.p.barcode))}
          scan={() => go({ view: 'scan' })}
          close={close}
        />
      )
    const problem = (
      <>
        {incoming && (
          <p className="notice waiting" role="status">
            Save or close this first. Then the shared products open.
          </p>
        )}
        {('draft' in task && conflict(task)) || failure}
      </>
    )
    if (task.view === 'label')
      return (
        <QuickLabel
          entry={task.entry}
          barcode={task.barcode}
          note={task.note}
          packName={nextPackName(products)}
          currency={settings.currency}
          problem={problem}
          set={(entry) => setTask({ ...task, entry })}
          close={close}
          next={(p) => go({ view: 'price', draft: { ...start(p), changed: true }, back: task })}
        />
      )
    const { draft } = task
    if (task.view === 'price')
      return (
        <Keypad
          draft={draft}
          data={data!}
          category={category}
          problem={problem}
          busy={busy || !!conflict(task)}
          set={edit}
          close={close}
          back={task.back && (() => go(task.back))}
          label={draft.base && !task.back ? () => go({ view: 'product', draft }) : undefined}
          chooseCurrency={(currency) => void write((data) => chooseCurrency(data, currency))}
          done={() => void finishPrice(task)}
        />
      )
    // A link carries the stored product, so that must be the one shown here. Only its price date can be newer.
    const { base } = draft
    const stored = products.find(({ id }) => id === draft.p.id)
    const shown = stored && base && sameRecord(stored, base) && !hasChanges(draft)
    return (
      <ProductEditor
        key={draft.p.id}
        draft={draft}
        data={data!}
        category={category}
        problem={problem}
        busy={busy || !!conflict(task)}
        loading={loading}
        online={online}
        set={edit}
        close={close}
        price={() => go({ view: 'price', draft: { ...draft }, back: task })}
        save={() => void submit(draft)}
        star={setStar}
        share={shown ? () => void share([stored]) : undefined}
        copy={() => go({ view: 'product', draft: copySize(draft) })}
        select={() => {
          close()
          tick([draft.p.id])
        }}
        remove={(id) => void removeProducts([id])}
        openOther={(p) => {
          select(p)
          setUndo({ text: 'Changes discarded', task })
          go({ view: 'product', draft: start(p, p) })
        }}
        lookup={() => void lookup(draft, 'product')}
      />
    )
  }

  return (
    <ExchangeContext value={fx}>
      <Offer
        data={data}
        selected={home}
        category={category}
        returned={returned}
        online={online}
        ready={offline.ready && !temporary}
        warning={
          temporary && (
            <div className="notice">
              {unreadable
                ? 'Your saved products are still on this device, but cannot be opened yet. New ones last only in this tab.'
                : 'Storage is unavailable, so products last only in this tab.'}{' '}
              Export a backup in Settings before closing.{' '}
              <button
                onClick={() => {
                  if (confirm('Reload to try storage again? Export your products first.')) location.reload()
                }}
              >
                Try again
              </button>
            </div>
          )
        }
        notices={!task && !sheet && !incoming && failure}
        setTarget={(update) =>
          void write((data) => ({
            ...data,
            settings: { ...data.settings, targetGrams: update(data.settings.targetGrams) },
          }))
        }
        open={(p) => (p.id === home?.id ? details(p) : select(p))}
        star={setStar}
        remove={(ids) => void removeProducts(ids)}
        share={(products) => void share(products)}
        ticked={ticked}
        tick={(ids) => {
          setError('')
          tick(ids)
        }}
        sortBy={(sort: Sort) => void write((data) => ({ ...data, settings: { ...data.settings, sort } }))}
        filter={(next) => {
          setFilter(next)
          if (next !== undefined && home?.category !== next) {
            const first = leader(data, next)
            if (first) choose(first.id)
          }
        }}
        scan={() => go({ view: 'scan' })}
        type={() => go(label())}
        settings={() => show('settings')}
        offline={() => show('offline')}
      />
      {/* An offer covers this message, so it waits with its time to undo. */}
      {undo && (task || !incoming) && (
        <UndoMessage
          text={undo.text}
          // Storage still holds a product that the list no longer shows. That deletion joins this message.
          growing={saved.products.some(({ id }) => !products.some((p) => p.id === id))}
          undo={() => void runUndo()}
          done={() => setUndo(undefined)}
        />
      )}
      {copied && <UndoMessage text="Link copied" done={() => setCopied(false)} />}
      {(task || incoming) && (
        <Dialog view={task ? task.view : 'shared'} close={task ? close : closeOffer}>
          {task
            ? content(task)
            : incoming && (
                <SharedProducts
                  key={incoming.link}
                  offer={incoming}
                  data={saved}
                  problem={failure}
                  busy={busy}
                  chooseCurrency={(currency) => void write((data) => chooseCurrency(data, currency))}
                  save={(chosen) => void saveShared(incoming, chosen)}
                  close={closeOffer}
                />
              )}
        </Dialog>
      )}
      {sheet === 'offline' && (
        <Sheet title="You are offline" close={() => setSheet(undefined)}>
          <p>
            Your list, the scanner and new labels all work. Looking up an unknown barcode needs a connection.
          </p>
        </Sheet>
      )}
      {sheet === 'settings' && (
        <Settings
          rates={notice}
          retryOffline={offline.failed ? offline.retry : undefined}
          update={offline.update}
          data={data}
          write={write}
          close={() => setSheet(undefined)}
          reset={() => {
            select(undefined)
            setFilter(undefined)
            setUndo(undefined)
            setSheet(undefined)
          }}
          temporary={temporary}
          failure={error}
        />
      )}
    </ExchangeContext>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
