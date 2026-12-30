import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, ChevronRight, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Item } from '@/components/ui/item'
import { useExchange } from './exchange'
import { printed, validGTIN } from './gtin'
import { packSize } from './label'
import { searchOff, type Hit } from './lookup'
import type { Data, Product } from './model'
import { productSearch } from './productSearch'
import Scanner from './Scanner'
import { isShareLink, linkIn } from './shareLink'
import { Credit, packLabel } from './ui'

type Props = {
  data: Data
  online: boolean
  /** The barcode being looked up. */
  pending?: string
  /** A scanned barcode that was not found. The camera can have misread it. */
  check?: string
  problem: ReactNode
  choose: (p: Product) => void
  code: (barcode: string, scanned?: boolean) => void
  confirm: () => void
  type: () => void
  scan: () => void
  close: () => void
}

export default function Scan(props: Props) {
  const { data, online, pending, check, problem, choose, code, confirm, type, scan, close } = props
  const fx = useExchange()
  const heading = useRef<HTMLHeadingElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | null>(null)
  const [query, setQuery] = useState('')
  const [denied, setDenied] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [page, setPage] = useState(1)
  const [hits, setHits] = useState<Hit[]>()
  const text = query.trim()
  const barcode = /^\d+$/.test(text)
  const known = text ? data.products.filter(productSearch(data, text)) : []

  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    return () => request.current?.abort()
  }, [])
  function clear() {
    request.current?.abort()
    setError('')
    setHits(undefined)
    setLoading(false)
  }
  async function search(page: number) {
    clear()
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    try {
      const found = await searchOff(text, page, controller.signal)
      if (controller.signal.aborted) return
      setHits(found)
      setPage(page)
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message)
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }
  function submit() {
    if (!text || loading) return
    field.current?.blur()
    if (barcode) {
      if (validGTIN(text)) code(text)
      else setError('Check the barcode length and digits.')
    } else if (!online) {
      if (known.length === 1) choose(known[0])
      else setError('Offline. Only your own list can be searched.')
    } else if (text.length < 2) setError('Type at least 2 letters.')
    else void search(1)
  }

  return (
    <section className="scan">
      <h2 id="sheet-title" className="hidden-title" tabIndex={-1} ref={heading}>
        Scan a pack
      </h2>
      <Button variant="ghost" size="icon" className="round" aria-label="Close" onClick={close}>
        <X />
      </Button>
      <div className="scan-view">
        {pending ? (
          <div className="scan-status">
            <p role="status">Looking up {pending}…</p>
            <Button variant="link" onClick={scan}>
              Cancel
            </Button>
          </div>
        ) : text ? (
          <div className="hits">
            {known.length > 0 && <h3>On your list</h3>}
            {known.map((p) => (
              <Item asChild key={p.id}>
                <button onClick={() => choose(p)}>
                  <span>
                    <b>{p.name}</b>
                    <small>{[p.brand, packSize(p)].filter(Boolean).join(' · ')}</small>
                  </span>
                  <b>{packLabel(p, fx)}</b>
                </button>
              </Item>
            ))}
            {loading && (
              <p role="status">
                Searching…{' '}
                <Button variant="link" onClick={clear}>
                  Cancel
                </Button>
              </p>
            )}
            {hits && (
              <>
                <h3>Online</h3>
                <Credit />
                {!hits.length && <p role="status">No matches on this page.</p>}
                {hits.map((hit) => (
                  <Item asChild key={hit.code}>
                    <button onClick={() => code(hit.code)}>
                      <span>
                        <b>{hit.name || 'Unnamed product'}</b>
                        <small>
                          {hit.brand || 'Unknown brand'} · {hit.quantity || 'Unknown size'} · {hit.code}
                        </small>
                      </span>
                      <ChevronRight />
                    </button>
                  </Item>
                ))}
                <div className="line">
                  {page > 1 && (
                    <Button variant="link" onClick={() => search(page - 1)}>
                      Previous
                    </Button>
                  )}
                  {hits.length > 0 && page < 100 && (
                    <Button variant="link" onClick={() => search(page + 1)}>
                      Next page
                    </Button>
                  )}
                </div>
              </>
            )}
            {!hits && !loading && !error && !barcode && online && text.length > 1 && (
              <Button variant="link" onClick={submit}>
                Search online for “{text}”
              </Button>
            )}
          </div>
        ) : check ? (
          <div className="scan-status">
            <p role="status">
              No product found for <b>{printed(check)}</b> Is this the number on the pack?
            </p>
            <div className="scan-answers">
              <Button variant="secondary" onClick={scan}>
                No, scan again
              </Button>
              <Button variant="secondary" onClick={confirm}>
                Yes
              </Button>
            </div>
          </div>
        ) : denied ? (
          <p className="scan-status" role="status">
            Camera unavailable
          </p>
        ) : (
          <>
            <Scanner onCode={(barcode) => code(barcode, true)} onUnavailable={() => setDenied(true)} />
            <span className="scan-frame" aria-hidden="true" />
            <p className="scan-tip">Point at the barcode</p>
          </>
        )}
      </div>
      {!pending && (
        <form
          className="scan-form"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          {problem}
          {error && <p role="alert">{error}</p>}
          <div className="scan-field">
            <Input
              ref={field}
              type="search"
              enterKeyHint="search"
              aria-label="Name or barcode"
              placeholder="Name or barcode"
              value={query}
              aria-invalid={barcode && !!error}
              onChange={(e) => {
                const { value } = e.target
                // A pasted link goes the same way as a tapped one.
                if (isShareLink(value)) return location.replace(linkIn(value))
                clear()
                setQuery(value)
              }}
            />
            {query && (
              <Button
                variant="ghost"
                size="icon"
                type="button"
                aria-label="Clear"
                onClick={() => {
                  clear()
                  setQuery('')
                  field.current?.focus()
                }}
              >
                <X />
              </Button>
            )}
            {text && (
              <Button
                size="icon"
                type="submit"
                disabled={loading}
                aria-label={barcode ? 'Use barcode' : 'Search'}
              >
                <ArrowRight />
              </Button>
            )}
          </div>
        </form>
      )}
      <Button variant="link" className="plain" onClick={type}>
        No barcode? Type the label
      </Button>
    </section>
  )
}
