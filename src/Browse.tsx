import { productSearch } from './productSearch'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Item } from '@/components/ui/item'
import { Fragment, useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronRight, X } from 'lucide-react'
import { packSize } from './label'
import { type Data, type Product } from './model'
import { useExchange } from './exchange'
import { validGTIN } from './gtin'
import { searchOff, type Hit } from './lookup'
import './browse.css'
import { catName, Credit, packLabel, preferred, Preferred } from './ui'

type Props = {
  trip: Product[]
  data: Data
  online: boolean
  choose: (item: Product) => void
  code: (code: string) => void
}
export default function Browse({ trip, data, online, choose, code }: Props) {
  const [query, setQuery] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [hits, setHits] = useState<Hit[]>()
  const [loading, setLoading] = useState(false)
  const request = useRef<AbortController | null>(null)
  const [page, setPage] = useState(1)
  const products = [...trip, ...data.products]
  const temporary = new Set(trip.map((row) => row.id))
  const fx = useExchange()
  const text = query.trim()
  const shown = products.filter(productSearch(data, text))
  function clear() {
    request.current?.abort()
    setError('')
    setHits(undefined)
    setLoading(false)
  }
  useEffect(() => () => request.current?.abort(), [])
  async function search(page: number) {
    if (!online) {
      setError('Offline. Search saved products or enter the label.')
      return
    }
    clear()
    const r = new AbortController()
    request.current = r
    setLoading(true)
    try {
      const found = await searchOff(text, page, r.signal)
      if (!r.signal.aborted) {
        setHits(found)
        setPage(page)
      }
    } catch (e) {
      if (!r.signal.aborted) setError((e as Error).message)
    } finally {
      if (!r.signal.aborted) setLoading(false)
    }
  }
  const useCode = (value: string) => {
    if (!validGTIN(value)) {
      setError('Check the barcode length and digits.')
      return
    }
    code(value)
  }
  const isBarcode = /^\d+$/.test(text)
  const canSubmit = isBarcode || text.length >= 2
  return (
    <div className="product-picker">
      <form
        className="search"
        onSubmit={(event) => {
          event.preventDefault()
          if (!text || loading) return
          searchInput.current?.blur()
          if (isBarcode) useCode(text)
          else if (shown.length === 1 && (!canSubmit || !online)) choose(shown[0])
          else if (canSubmit) void search(1)
        }}
      >
        <Input
          ref={searchInput}
          autoFocus
          aria-label="Search products"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          placeholder="Name or barcode"
          value={query}
          onChange={(e) => {
            clear()
            setQuery(e.target.value)
          }}
        />
        {query && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Clear search"
            onClick={() => {
              clear()
              setQuery('')
              searchInput.current?.focus()
            }}
          >
            <X size={18} />
          </Button>
        )}
        {canSubmit && (isBarcode || online) && (
          <Button
            type="submit"
            size="icon"
            disabled={loading}
            aria-label={isBarcode ? 'Use barcode' : 'Search Open Food Facts'}
          >
            <ArrowRight />
          </Button>
        )}
      </form>
      {shown.length > 0 && <small>Pack prices</small>}
      {shown.map((p, index) => {
        const isTrip = temporary.has(p.id)
        return (
          <Fragment key={p.id}>
            {isTrip && index === 0 && <h3>This trip</h3>}
            {!isTrip && index > 0 && temporary.has(shown[index - 1].id) && <h3>Saved</h3>}
            <Item className="product-row" size="split">
              <button className="item" onClick={() => choose(p)}>
                <span className="grow">
                  {p.name} <Preferred active={preferred(data, p)} />
                  <small>
                    {p.brand && !p.name.includes(p.brand) ? p.brand + ' · ' : ''}
                    {isTrip ? '' : catName(data, p.category) + ' · '}
                    {packSize(p)}
                  </small>
                </span>
                <span className="amount">
                  <b>{packLabel(p, fx)}</b>
                </span>
              </button>
            </Item>
          </Fragment>
        )
      })}
      {products.length > 0 && !shown.length && !!text && <p>No local matches.</p>}
      {text && (
        <section className="remote">
          {loading && <button onClick={clear}>Searching… Cancel</button>}
          {hits && (
            <>
              <Credit />
              {hits.length === 0 && <p>No matches on this page.</p>}
              {hits.map((h) => (
                <Item asChild key={h.code}>
                  <button className="item" onClick={() => code(h.code)}>
                    <span>
                      <b>{h.name || 'Unnamed product'}</b>
                      <small>
                        {h.brand || 'Unknown brand'} · {h.quantity || 'Unknown size'} · {h.code}
                      </small>
                    </span>
                    <ChevronRight />
                  </button>
                </Item>
              ))}
              {page > 1 && <button onClick={() => search(page - 1)}>Previous</button>}
              {hits.length > 0 && page < 100 && <button onClick={() => search(page + 1)}>Next page</button>}
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </section>
      )}
    </div>
  )
}
