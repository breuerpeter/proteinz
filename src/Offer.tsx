import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { ScanBarcode, Settings2, Share2, Trash2, WifiOff, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useExchange } from './exchange'
import { limit, listing, metrics } from './math'
import { defaults, type Data, type Product, type Sort } from './model'
import { money, moneyFromCents } from './money'
import ProteinWheel from './ProteinWheel'
import Results from './Results'
import { decimal, Facts, portion } from './ui'
import './offer.css'

type Props = {
  data: Data
  selected?: Product
  category?: number
  returned: string[]
  online: boolean
  /** The app shell is stored and works offline. */
  ready: boolean
  /** Lasts as long as the list, so it scrolls with the rows and never covers one. */
  warning: ReactNode
  notices: ReactNode
  setTarget: (update: (grams: number) => number) => void
  open: (p: Product) => void
  star: (id: string, on: boolean) => void
  remove: (ids: string[]) => void
  share: (products: Product[]) => void
  /** Products picked to be shared or deleted together. Without it nothing is being selected. */
  ticked?: string[]
  tick: (ids?: string[]) => void
  sortBy: (sort: Sort) => void
  filter: (category?: number) => void
  scan: () => void
  type: () => void
  settings: () => void
  offline: () => void
}

/** The products being compared, as chosen in the category picker. */
export const inView = (products: Product[], category?: number) =>
  category === undefined ? products : products.filter((p) => p.category === category)

type DockProps = Pick<Props, 'data' | 'category' | 'open' | 'scan'> & { p: Product; target: number }
function Dock({ p, data, target, category, open, scan }: DockProps) {
  const fx = useExchange()
  const m = metrics(p, target, defaults, fx)
  const max = limit(p, inView(data.products, category), fx)
  const facts = [
    data.settings.sort === 'calories'
      ? Number.isFinite(m.cost)
        ? money(m.cost, fx.currency)
        : ''
      : Number.isFinite(m.calories)
        ? decimal(m.calories, 0) + ' kcal'
        : '',
    portion(m.foodGrams, target / m.packProtein),
  ]
  const most = max ? moneyFromCents(max, fx.currency) : ''
  const wide = most.length > 8
  return (
    <nav className="dock" aria-label="Selected product">
      <button className="dock-product" aria-haspopup="dialog" onClick={() => open(p)}>
        <strong>{p.name}</strong>
        <span className="dock-facts facts">
          <Facts parts={facts.filter(Boolean)} />
        </span>
        <span className="dock-limit" data-wide={wide || undefined}>
          {max ? (wide ? 'Best up to ' : 'Best value up to ') + most : p.priceCents ? '' : 'Add its price'}
        </span>
      </button>
      <button className="dock-scan" aria-label="Scan a pack" aria-haspopup="dialog" onClick={scan}>
        <ScanBarcode size={30} />
      </button>
    </nav>
  )
}

type SelectionProps = Pick<Props, 'tick' | 'remove' | 'share'> & { picked: Product[] }
/** Takes the place of the dock while several products are being selected. */
function SelectionBar({ picked, tick, remove, share }: SelectionProps) {
  const stop = useEffectEvent(() => tick(undefined))
  useEffect(() => {
    // Escape, and the back gesture of an installed Android app.
    if (typeof CloseWatcher === 'function') {
      const watcher = new CloseWatcher()
      watcher.onclose = () => stop()
      return () => watcher.destroy()
    }
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && stop()
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])
  return (
    <div className="dock" role="group" aria-label="Selected products">
      <button className="dock-stop" aria-label="Stop selecting" onClick={() => tick(undefined)}>
        <X size={26} />
      </button>
      <button className="dock-act dock-share" disabled={!picked.length} onClick={() => share(picked)}>
        <Share2 size={24} /> Share
      </button>
      <button className="dock-act" disabled={!picked.length} onClick={() => remove(picked.map((p) => p.id))}>
        <Trash2 size={24} /> Delete
      </button>
    </div>
  )
}

export default function Offer(props: Props) {
  const { data, selected, category, online, warning, notices, ticked } = props
  const fx = useExchange()
  const [preview, setPreview] = useState<number>()
  const target = preview ?? data.settings.targetGrams
  const { sort } = data.settings
  const rows = listing(inView(data.products, category), sort, fx, target)
  return (
    <main
      className="offer"
      data-first={selected ? undefined : ''}
      data-offline={props.ready ? 'ready' : undefined}
    >
      <header className="dial">
        {!online && (
          <button
            className="offline-info"
            aria-haspopup="dialog"
            aria-label="Offline"
            onClick={props.offline}
          >
            <WifiOff size={20} />
          </button>
        )}
        <button className="gear" aria-label="Settings" aria-haspopup="dialog" onClick={props.settings}>
          <Settings2 size={22} />
        </button>
        <ProteinWheel target={target} first={!selected} preview={setPreview} commit={props.setTarget} />
        {!selected && (
          <div className="hello">
            <h2>What does your protein really cost?</h2>
            <Button className="big lime" onClick={props.scan}>
              <ScanBarcode /> Scan a pack
            </Button>
            <Button variant="link" className="plain" onClick={props.type}>
              Type it in
            </Button>
          </div>
        )}
      </header>
      {selected && (
        <div className="board">
          <Results
            data={data}
            target={target}
            rows={rows}
            selected={selected}
            category={category}
            returned={props.returned}
            warning={warning}
            open={props.open}
            star={props.star}
            remove={props.remove}
            ticked={ticked}
            tick={props.tick}
            sortBy={props.sortBy}
            filter={props.filter}
          />
          {ticked ? (
            <SelectionBar
              picked={rows.map(({ product }) => product).filter(({ id }) => ticked.includes(id))}
              tick={props.tick}
              remove={props.remove}
              share={props.share}
            />
          ) : (
            <Dock
              p={selected}
              data={data}
              target={target}
              category={category}
              open={props.open}
              scan={props.scan}
            />
          )}
        </div>
      )}
      <div className="notices">
        {!selected && warning}
        {notices}
      </div>
    </main>
  )
}
