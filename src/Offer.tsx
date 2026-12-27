import { useState, type ReactNode } from 'react'
import { Copy, ScanBarcode, Settings, Star, WifiOff } from 'lucide-react'
import { exampleComparison, type Action, type Draft } from './draft'
import { nextPackName } from './label'
import type { Category, Data, Product } from './model'
import { preferred, Sheet, type Write } from './ui'
import Browse from './Browse'
import ProductEditor, { copyVariant } from './ProductEditor'
import ProteinRuler from './ProteinRuler'
import QuickLabel from './QuickLabel'
import Results from './Results'
import Scanner from './Scanner'
import './offer.css'

const addMethods = [
  ['scan', 'Scan', 'Scan barcode'],
  ['search', 'Search', 'Search products'],
  ['manual', 'Manual', 'Enter manually'],
] as const
export type AddMode = (typeof addMethods)[number][0]
type Props = {
  problem: ReactNode
  trip: Product[]
  tripCategories: Category[]
  capture?: Draft
  cancelLookup: () => void
  quickDirty: (dirty: boolean) => void
  newLabel: (next: Draft) => void
  replaceLabel: (match: Product) => void
  mode?: AddMode
  camera: (available: boolean) => void
  switchAdd: (mode?: AddMode) => void
  choose: (p: Product) => void
  home: Draft
  draft: Draft
  target: number
  setTarget: (update: (grams: number) => number) => void
  data: Data
  write: Write
  set: (d: Draft) => void
  finish: () => void
  cancelEdit: () => void
  settings: () => void
  code: (barcode: string) => void
  submit: (action: Action) => void
  busy: boolean
  make: (p: Product) => void
  lookup: () => void
  loading: boolean
  online: boolean
}

export default function Offer(props: Props) {
  const { home, draft, trip, data, write, mode, switchAdd, choose, online, code, set, problem, busy } = props
  const [offlineInfo, setOfflineInfo] = useState(false)
  const [preview, setPreview] = useState<number>()
  const target = preview ?? props.target
  const { p, example, base } = home
  const snapshot = example
    ? exampleComparison(data)
    : {
        ...data,
        products: [...data.products, ...trip],
        categories: [...data.categories, ...props.tripCategories],
      }
  const favorite = preferred(data, p)
  const methods = mode && (
    <div className="segments" role="group" aria-label="Add method">
      {addMethods.map(([id, text, label]) => (
        <button key={id} aria-pressed={mode === id} aria-label={label} onClick={() => switchAdd(id)}>
          {text}
        </button>
      ))}
    </div>
  )
  return (
    <>
      {!draft.editing && problem}
      <div className="offer-body">
        <header className="dial">
          {!online && (
            <button
              className="offline-info"
              aria-haspopup="dialog"
              aria-label="Offline"
              title="Offline"
              onClick={() => setOfflineInfo(true)}
            >
              <WifiOff size={20} />
            </button>
          )}
          <button className="gear" aria-label="Settings" title="Settings" onClick={props.settings}>
            <Settings size={20} />
          </button>
          <h1 className="target">
            <strong>{target}</strong> g protein
          </h1>
          <ProteinRuler target={target} preview={setPreview} commit={props.setTarget} />
        </header>
        <Results
          p={p}
          data={{ ...snapshot, settings: { ...data.settings, targetGrams: target } }}
          choose={choose}
          trip={trip}
          example={!!example}
          sortBy={(sort) => void write({ ...data, settings: { ...data.settings, sort } })}
        />
        <nav className="offer-actions" aria-label="Product actions">
          {!example && (
            <>
              {snapshot.products.length > 1 && (
                <button
                  className="favorite"
                  aria-pressed={favorite}
                  aria-label={favorite ? 'Unset preferred' : 'Make preferred'}
                  title={favorite ? 'Unset preferred' : base ? 'Make preferred' : 'Save as preferred'}
                  disabled={busy || !p.priceCents || !!data.settings.currencyPending}
                  onClick={() => (base ? props.make(p) : props.submit('prefer'))}
                >
                  <Star size={20} fill={favorite ? 'currentColor' : 'none'} />
                </button>
              )}
              <button
                className="edit-offer"
                aria-label="Edit label"
                onClick={() => set({ ...home, editing: true })}
              >
                Edit
              </button>
            </>
          )}
          <button
            className="scan-offer"
            aria-label={example ? 'Add first product' : 'Add product'}
            onClick={() => switchAdd('scan')}
          >
            <ScanBarcode size={19} /> {example ? 'Add first product' : 'Add'}
          </button>
        </nav>
      </div>
      {(draft.editing || mode) && (
        <ProductEditor
          draft={draft}
          trip={trip}
          data={data}
          set={set}
          write={write}
          busy={busy}
          problem={problem}
          loading={props.loading}
          lookup={props.lookup}
          online={online}
          replaceLabel={props.replaceLabel}
          submit={props.submit}
          finish={props.finish}
          cancelEdit={draft.editing ? props.cancelEdit : () => switchAdd()}
        >
          {draft.editing ? (
            methods
          ) : (
            <div className="add-panel">
              {methods}
              {mode === 'scan' && (
                <>
                  <div className="product-picker">
                    <Scanner onCamera={props.camera} onClose={() => switchAdd()} onCode={code} />
                  </div>
                  {base && !!base.grams && (
                    <div className="capture-options">
                      <button className="link" onClick={() => set(copyVariant(home))}>
                        <Copy size={16} /> Copy for another size
                      </button>
                    </div>
                  )}
                </>
              )}
              {mode === 'manual' && (
                <QuickLabel
                  packName={nextPackName([...data.products, ...trip])}
                  capture={props.capture}
                  loading={props.loading}
                  cancelLookup={props.cancelLookup}
                  settings={data.settings}
                  dirty={props.quickDirty}
                  onAccept={props.newLabel}
                  onCurrency={(currency) =>
                    void write({ ...data, settings: { ...data.settings, currency, currencyPending: false } })
                  }
                />
              )}
              {mode === 'search' && (
                <Browse data={data} trip={trip} online={online} choose={choose} code={code} />
              )}
            </div>
          )}
        </ProductEditor>
      )}
      {offlineInfo && (
        <Sheet title="Offline" close={() => setOfflineInfo(false)}>
          <p>
            Compare saved products, scan known barcodes or enter labels manually. Online lookup needs a
            connection.
          </p>
        </Sheet>
      )}
    </>
  )
}
