import { useEffect, useState, type ReactNode } from 'react'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Item } from '@/components/ui/item'
import { lowEnergy } from './draft'
import { day, packSize } from './label'
import type { Data } from './model'
import { decimalText, moneyFromCents, type Currency } from './money'
import { propose, type Proposal } from './proposals'
import { CurrencySelect } from './Settings'
import type { Shared } from './shareLink'
import { isInstalled, Panel } from './ui'

/** What a link brought. One that cannot be read has a reason instead of products. */
export type Incoming = { link: string; shared: Shared[]; broken?: string }

type Props = {
  offer: Incoming
  /** The stored list. A change that is still being saved must not count as known. */
  data: Data
  problem: ReactNode
  busy: boolean
  chooseCurrency: (currency: Currency) => void
  save: (chosen: Proposal[]) => void
  close: () => void
}

/** Compares shared products with the list. Nothing is stored before Save. */
export default function SharedProducts({
  offer: { link, shared, broken },
  data,
  problem,
  busy,
  chooseCurrency,
  save,
  close,
}: Props) {
  const rows = propose(data, shared)
  // New products start ticked. After that, a tick counts only for the comparison it was made for.
  const [ticked, tick] = useState(() => rows.filter(({ mine }) => !mine).map(({ key }) => key))
  const [copied, setCopied] = useState('')
  // An offer can follow a label or another offer in the same place. It ignores taps for half a second, so
  // that a double tap there neither saves nor dismisses products unseen.
  const [quiet, setQuiet] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setQuiet(false), 500)
    return () => clearTimeout(timer)
  }, [])
  const added = rows.filter(({ mine }) => !mine)
  const known = rows.filter(({ mine }) => mine)
  const changed = known.filter(({ changes }) => changes.length)
  const chosen = [...added, ...changed].filter(({ key }) => ticked.includes(key))
  // The list needs its own currency before it can hold a price.
  const asksCurrency = !!data.settings.currencyPending && chosen.some(({ p }) => p.priceCents)

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied('Link copied')
    } catch {
      setCopied('Could not copy the link.')
    }
  }
  const choice = ({ key, p }: Proposal) => (
    <Item asChild>
      <label className="choice">
        <input
          type="checkbox"
          checked={ticked.includes(key)}
          onChange={(e) =>
            tick(e.target.checked ? [...ticked, key] : ticked.filter((other) => other !== key))
          }
        />
        <span>
          <b>{p.name}</b>
          <small>
            {[packSize(p), p.priceCents && day(p.priceConfirmedAt), p.retailer].filter(Boolean).join(' · ')}
          </small>
          {lowEnergy(p) && (
            <small>
              {decimalText(p.kcal)} kcal is low for {decimalText(p.protein)} g protein. Check the pack.
            </small>
          )}
        </span>
        <b>{p.priceCents ? moneyFromCents(p.priceCents, p.priceCurrency) : 'No price'}</b>
      </label>
    </Item>
  )
  return (
    <Panel
      title="Shared products"
      quiet={quiet}
      close={close}
      footer={
        added.length + changed.length > 0 && (
          <>
            {asksCurrency && (
              <label className="currency-first">
                <span>Which currency do you use?</span>
                <CurrencySelect onChange={chooseCurrency} />
              </label>
            )}
            <Button
              className="big"
              disabled={busy || asksCurrency || !chosen.length}
              onClick={() => save(chosen)}
            >
              Save {chosen.length > 1 ? chosen.length + ' products' : 'product'}
            </Button>
          </>
        )
      }
    >
      {broken && <p role="alert">{broken}</p>}
      {problem}
      {!broken && !isInstalled() && (
        <div className="notice">
          Using the installed app? It may keep separate products. Copy this link. Then tap the scan button in
          the app and paste it into “Name or barcode”.
          <div className="line">
            <Button variant="outline" onClick={() => void copy()}>
              <Copy /> Copy link
            </Button>
            <span role="status">{copied}</span>
          </div>
        </div>
      )}
      {added.map((row) => (
        <div key={row.key}>{choice(row)}</div>
      ))}
      {known.length > 0 && (
        <section className="known">
          <h3>Already on your list</h3>
          {changed.length > 0 && (
            <small>Tick a product to replace yours. Your category, notes and star stay.</small>
          )}
          {changed.map((row) => (
            <div key={row.key}>
              {choice(row)}
              <table aria-label={'Changes to ' + row.mine!.name}>
                <thead>
                  <tr>
                    <td />
                    <th scope="col">Yours</th>
                    <th scope="col">Shared</th>
                  </tr>
                </thead>
                <tbody>
                  {row.changes.map(([fact, yours, value]) => (
                    <tr key={fact}>
                      <th scope="row">{fact}</th>
                      <td>{yours}</td>
                      <td>{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          {known
            .filter(({ changes }) => !changes.length)
            .map(({ key, p }) => (
              <Item key={key} className="choice">
                <span>
                  <b>{p.name}</b>
                  <small>No changes</small>
                </span>
              </Item>
            ))}
        </section>
      )}
    </Panel>
  )
}
