import { useLiveRefresh } from '../lib/useLiveRefresh'
import { useState, useEffect, useMemo, useCallback, useRef, type FormEvent, type ReactNode, type RefObject } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  Plus, Trash2, Search, Store, ArrowUpDown, ChevronDown, ImageOff, Target, Link2,
  TrendingDown, TrendingUp, Minus, RotateCw, Loader2, AlertCircle, AlertTriangle,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import ConfirmationModal from '../components/ConfirmationModal'
import ProductPanel from '../components/ProductPanel'
import { supabase } from '../lib/supabase'
import { needsAttention } from '../components/TrackingHealthBadge'
import PriceSparkline, { type SparkPoint } from '../components/PriceSparkline'
import type { LayoutContext } from '../components/Layout'
import type { Product, TrackingHealth } from '../lib/types'
import { LOCALE, formatDate, formatDateTime, priceText, toNumber } from '../lib/format'
import { moneyDiff } from '../lib/money'
import { errorMessage } from '../lib/api'
import { useMediaQuery } from '../lib/useMediaQuery'
import { usePriceTrends, priceChange, formatPercent, type PriceChange } from '../lib/priceTrend'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Input, Select } from '../components/ui/input'
import { cn } from '../lib/utils'

type SortKey = 'date-desc' | 'date-asc' | 'price-asc' | 'price-desc' | 'name-asc'
type StatusFilter = 'all' | 'target' | 'attention' | 'notarget'

const SORT_KEYS: SortKey[] = ['date-desc', 'date-asc', 'price-asc', 'price-desc', 'name-asc']
const STATUS_KEYS: StatusFilter[] = ['all', 'target', 'attention', 'notarget']

/** Le colonne leggere che servono alle schede, ai negozi e all'ora dell'ultimo controllo. */
interface SummaryRow {
  id: string
  store: string | null
  current_price: number | string | null
  target_price: number | string | null
  tracking_health: TrackingHealth | null
  last_checked_at: string | null
}

const PAGE_SIZE = 20
const SEARCH_DEBOUNCE_MS = 250
/** Da questa larghezza il dettaglio si apre accanto alla tabella; sotto, si va alla scheda. */
const WIDE_QUERY = '(min-width: 75rem)'

/** Il prezzo attuale è uguale o sotto l'obiettivo che l'utente ha fissato. */
function reachedTarget(row: Pick<SummaryRow, 'current_price' | 'target_price'>): boolean {
  const current = toNumber(row.current_price)
  const target = toNumber(row.target_price)
  return current !== null && target !== null && current <= target
}

function matchesStatus(row: SummaryRow, status: StatusFilter): boolean {
  switch (status) {
    case 'target': return reachedTarget(row)
    case 'attention': return needsAttention(row.tracking_health)
    case 'notarget': return toNumber(row.target_price) === null
    default: return true
  }
}

/**
 * Filtri, ordinamento, pagina e prodotto aperto vivono nell'URL: un link
 * condiviso o il tasto "indietro" riportano esattamente alla stessa vista.
 */
function useDashboardParams() {
  const [params, setParams] = useSearchParams()

  const q = params.get('q') ?? ''
  const store = params.get('negozio') ?? 'all'
  const sortParam = params.get('ordine') as SortKey | null
  const sort: SortKey = sortParam && SORT_KEYS.includes(sortParam) ? sortParam : 'date-desc'
  const statusParam = params.get('stato') as StatusFilter | null
  const status: StatusFilter = statusParam && STATUS_KEYS.includes(statusParam) ? statusParam : 'all'
  const page = Math.max(1, Number(params.get('pagina')) || 1)
  const selected = params.get('prodotto')

  /** Cambiare un filtro riporta sempre a pagina 1; i valori di default spariscono dall'URL. */
  const update = useCallback((changes: Partial<Record<'q' | 'negozio' | 'ordine' | 'stato' | 'pagina' | 'prodotto', string>>) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      const defaults: Record<string, string> = { q: '', negozio: 'all', ordine: 'date-desc', stato: 'all', pagina: '1', prodotto: '' }
      if (!('pagina' in changes) && !('prodotto' in changes)) next.delete('pagina')
      for (const [key, value] of Object.entries(changes)) {
        if (value === undefined || value === defaults[key]) next.delete(key)
        else next.set(key, value)
      }
      return next
    }, { replace: true })
  }, [setParams])

  /** L'indirizzo che apre un prodotto nel pannello, tenendo filtri e pagina. */
  const searchWith = useCallback((id: string) => {
    const next = new URLSearchParams(params)
    next.set('prodotto', id)
    return `?${next.toString()}`
  }, [params])

  return { q, store, sort, status, page, selected, update, searchWith }
}

/** "oggi alle 08:15", "ieri alle 22:40" oppure la data intera. */
function lastCheckLabel(iso: string): string {
  const date = new Date(iso)
  const time = date.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return `oggi alle ${time}`
  if (date.toDateString() === yesterday.toDateString()) return `ieri alle ${time}`
  return formatDateTime(iso)
}

export default function Dashboard() {
  const { user } = useAuth()
  const wide = useMediaQuery(WIDE_QUERY)
  const { q: searchTerm, store: selectedStore, sort: sortBy, status, page, selected, update, searchWith } = useDashboardParams()

  // La casella di ricerca risponde subito; la query parte quando si smette di scrivere.
  const [searchInput, setSearchInput] = useState(searchTerm)
  useEffect(() => setSearchInput(searchTerm), [searchTerm])
  useEffect(() => {
    if (searchInput === searchTerm) return
    const timer = setTimeout(() => update({ q: searchInput.trim() }), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [searchInput, searchTerm, update])

  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [loadedOnce, setLoadedOnce] = useState(false)
  const [fetchError, setFetchError] = useState(false)
  const [deleteProductId, setDeleteProductId] = useState<string | null>(null)
  const [totalProducts, setTotalProducts] = useState(0)

  const outlet = useOutletContext<LayoutContext | undefined>()
  const refreshTrigger = outlet?.refreshTrigger ?? 0

  // Una sola lettura leggera di tutti i prodotti: da qui escono i conteggi
  // delle schede, l'elenco dei negozi, l'ultimo controllo e gli id dei filtri.
  const [liveVersion, setLiveVersion] = useState(0)
  const [summary, setSummary] = useState<SummaryRow[] | null>(null)
  useEffect(() => {
    if (!user) return
    const fetchSummary = async () => {
      const { data, error } = await supabase
        .from('products')
        .select('id, store, current_price, target_price, tracking_health, last_checked_at')
      // Se la lettura fallisce i conteggi spariscono: uno zero sarebbe falso.
      setSummary(error ? null : (data as SummaryRow[]) || [])
    }
    fetchSummary()
  }, [user, refreshTrigger, liveVersion])

  // I filtri di stato confrontano colonne fra loro, e PostgREST non lo sa fare
  // in un filtro: gli id si ricavano dal riepilogo, che è già in memoria.
  const statusIds = useMemo(() => {
    if (status === 'all' || !summary) return null
    return summary.filter((row) => matchesStatus(row, status)).map((row) => row.id)
  }, [status, summary])
  const statusKey = statusIds?.join(',') ?? ''

  const fetchProducts = useCallback(async () => {
    if (!user) return
    // Il filtro di stato aspetta il riepilogo: senza gli id mostrerebbe tutto.
    if (status !== 'all' && summary === null) return
    setLoading(true)
    setFetchError(false)
    try {
      const ids = statusKey ? statusKey.split(',') : []
      if (status !== 'all' && ids.length === 0) {
        setProducts([])
        setTotalProducts(0)
        return
      }

      let query = supabase.from('products').select('*', { count: 'exact' })

      if (searchTerm) query = query.ilike('name', `%${searchTerm}%`)
      if (selectedStore !== 'all') query = query.eq('store', selectedStore)
      if (status !== 'all') query = query.in('id', ids)

      switch (sortBy) {
        case 'date-desc': query = query.order('created_at', { ascending: false }); break
        case 'date-asc': query = query.order('created_at', { ascending: true }); break
        case 'price-asc': query = query.order('current_price', { ascending: true }); break
        case 'price-desc': query = query.order('current_price', { ascending: false }); break
        case 'name-asc': query = query.order('name', { ascending: true }); break
      }

      const from = (page - 1) * PAGE_SIZE
      const { data, error, count } = await query.range(from, from + PAGE_SIZE - 1)

      if (error) throw error
      setProducts((data as Product[]) || [])
      setTotalProducts(count || 0)
    } catch (error) {
      console.error('Error fetching products:', error)
      setFetchError(true)
    } finally {
      setLoading(false)
      setLoadedOnce(true)
    }
  }, [user, page, searchTerm, selectedStore, sortBy, status, statusKey, summary])

  useEffect(() => {
    fetchProducts()
  }, [fetchProducts, refreshTrigger])

  useLiveRefresh('products', () => { void fetchProducts(); setLiveVersion((v) => v + 1) })

  const visibleIds = useMemo(() => products.map((p) => p.id), [products])
  const trends = usePriceTrends(visibleIds, liveVersion + refreshTrigger)

  const rows = useMemo(() => summary ?? [], [summary])
  const uniqueStores = useMemo(
    () => [...new Set(rows.map((p) => p.store).filter((s): s is string => Boolean(s)))].sort((a, b) => a.localeCompare(b)),
    [rows],
  )

  const counts = useMemo(() => ({
    all: rows.length,
    target: rows.filter((row) => matchesStatus(row, 'target')).length,
    attention: rows.filter((row) => matchesStatus(row, 'attention')).length,
    notarget: rows.filter((row) => matchesStatus(row, 'notarget')).length,
  }), [rows])

  const lastCheck = useMemo(() => {
    const times = rows.map((row) => row.last_checked_at).filter((t): t is string => Boolean(t))
    return times.length ? times.reduce((a, b) => (a > b ? a : b)) : null
  }, [rows])

  // Il pannello mostra il prodotto scelto solo se è nella pagina: con un
  // filtro che lo esclude, si chiude da solo invece di mostrare un fantasma.
  const selectedProduct = wide && selected ? products.find((p) => p.id === selected) ?? null : null
  const closePanel = useCallback(() => update({ prodotto: '' }), [update])

  const handleDelete = async (id: string) => {
    const name = products.find((p) => p.id === id)?.name
    const { error } = await supabase.from('products').delete().eq('id', id)
    if (error) {
      toast.error('Non è stato possibile eliminare il prodotto. Riprova.')
      return
    }
    setProducts((prev) => prev.filter((p) => p.id !== id))
    setSummary((prev) => prev?.filter((p) => p.id !== id) ?? prev)
    setTotalProducts((prev) => Math.max(0, prev - 1))
    if (selected === id) closePanel()
    toast.success(name ? `«${name}» non è più seguito` : 'Prodotto eliminato')
  }

  const handleUpdated = (next: Product) => {
    setProducts((prev) => prev.map((p) => (p.id === next.id ? next : p)))
    setSummary((prev) => prev?.map((row) => (row.id === next.id ? { ...row, target_price: next.target_price } : row)) ?? prev)
    toast.success(next.target_price == null ? 'Obiettivo tolto' : 'Obiettivo salvato')
  }

  const totalPages = Math.max(1, Math.ceil(totalProducts / PAGE_SIZE))
  const isFiltered = searchTerm !== '' || selectedStore !== 'all' || status !== 'all'
  const clearFilters = () => {
    setSearchInput('')
    update({ q: '', negozio: 'all', stato: 'all' })
  }

  // Se la pagina nell'URL non esiste più (prodotti eliminati), si torna all'ultima.
  useEffect(() => {
    if (loadedOnce && !loading && page > totalPages) update({ pagina: String(totalPages) })
  }, [loadedOnce, loading, page, totalPages, update])

  const addInputRef = useRef<HTMLInputElement>(null)

  const tabs: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: 'Tutti', count: counts.all },
    { key: 'target', label: 'Sotto l’obiettivo', count: counts.target },
    { key: 'attention', label: 'Da verificare', count: counts.attention },
    { key: 'notarget', label: 'Senza obiettivo', count: counts.notarget },
  ]

  return (
    <div>
      <AddInline inputRef={addInputRef} onAdd={outlet?.addProduct} />

      <div className="mt-10 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="font-display text-title">Prodotti</h1>
        {lastCheck && (
          <p className="text-label text-muted-foreground">Ultimo controllo {lastCheckLabel(lastCheck)}</p>
        )}
      </div>

      {/* Le schede filtrano e contano: il numero dice quanti prodotti ci sono dietro. */}
      <nav aria-label="Filtra i prodotti" className="mt-5 flex gap-1 overflow-x-auto border-b border-border [scrollbar-width:none]">
        {tabs.map((tab) => {
          const current = status === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => update({ stato: tab.key })}
              aria-pressed={current}
              className={cn(
                'inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-t-[8px] px-3 text-label font-medium whitespace-nowrap',
                'transition-[color,box-shadow] duration-150 ease-out',
                current ? 'text-foreground shadow-[inset_0_-3px_0_var(--accent)]' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {tab.label}
              {summary !== null && (
                <span className="min-w-[22px] rounded-[4px] bg-soft px-1 text-center text-[12px] tabular-nums text-muted-foreground">
                  {tab.count}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      {/* Ricerca e ordinamento: una riga sopra la tabella che governano. */}
      <div className="mt-4 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle" size={18} aria-hidden="true" />
          <Input
            type="search"
            placeholder="Cerca tra i prodotti"
            aria-label="Cerca tra i prodotti"
            className="pl-10"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 md:flex">
          <SelectField icon={<Store size={16} aria-hidden="true" />} className="min-w-0 md:w-44">
            <Select aria-label="Negozio" value={selectedStore} onChange={(e) => update({ negozio: e.target.value })} className="pl-9">
              <option value="all">Tutti i negozi</option>
              {uniqueStores.map((store) => (
                <option key={store} value={store}>{store}</option>
              ))}
            </Select>
          </SelectField>
          <SelectField icon={<ArrowUpDown size={16} aria-hidden="true" />} className="min-w-0 md:w-52">
            <Select aria-label="Ordina per" value={sortBy} onChange={(e) => update({ ordine: e.target.value })} className="pl-9">
              <option value="date-desc">Più recenti</option>
              <option value="date-asc">Meno recenti</option>
              <option value="price-asc">Prezzo crescente</option>
              <option value="price-desc">Prezzo decrescente</option>
              <option value="name-asc">Nome A-Z</option>
            </Select>
          </SelectField>
        </div>
      </div>

      {/* Quanti risultati: annunciato anche a chi usa uno screen reader. */}
      <div className="mt-3 flex min-h-6 flex-wrap items-center gap-x-3 text-label text-muted-foreground" aria-live="polite">
        {loadedOnce && !fetchError && (
          <span className="tabular-nums">
            {totalProducts === 1 ? '1 prodotto' : `${totalProducts} prodotti`}
            {isFiltered && ' con questi filtri'}
          </span>
        )}
        {isFiltered && (
          <button type="button" onClick={clearFilters} className="cursor-pointer text-foreground underline decoration-border underline-offset-4 hover:decoration-current">
            Togli i filtri
          </button>
        )}
      </div>

      <div className={cn('mt-2 grid items-start gap-6', selectedProduct && 'min-[75rem]:grid-cols-[minmax(0,1fr)_380px]')}>
        <div className={cn('min-w-0 transition-opacity duration-200', loading && loadedOnce && 'opacity-60')} aria-busy={loading}>
          {!loadedOnce ? (
            <LedgerSkeleton />
          ) : fetchError ? (
            <StateBox
              icon={<AlertTriangle size={26} aria-hidden="true" />}
              tone="bad"
              title="Non riesco a caricare i prodotti"
              text="Controlla la connessione e riprova. I prezzi continuano a essere controllati anche se questa pagina non si carica."
              action={(
                <Button variant="outline" onClick={() => void fetchProducts()}>
                  <RotateCw size={16} aria-hidden="true" />
                  Riprova
                </Button>
              )}
            />
          ) : products.length === 0 ? (
            isFiltered ? (
              <StateBox
                title="Nessun prodotto corrisponde ai filtri"
                action={<Button variant="outline" onClick={clearFilters}>Togli i filtri</Button>}
              />
            ) : (
              <StateBox
                title="Ancora nessun prodotto"
                text="Incolla qui sopra il link di una pagina prodotto: il prezzo viene controllato in automatico."
                action={(
                  <Button variant="main" onClick={() => addInputRef.current?.focus()}>
                    <Link2 size={16} aria-hidden="true" />
                    Incolla un link
                  </Button>
                )}
              />
            )
          ) : (
            <Ledger
              products={products}
              trends={trends}
              selectedId={selectedProduct?.id ?? null}
              hrefFor={(id) => (wide ? searchWith(id) : `/product/${id}`)}
              onDelete={setDeleteProductId}
            />
          )}

          {/* Paginazione: solo quando c'è più di una pagina. */}
          {totalPages > 1 && (
            <nav className="mt-6 flex items-center justify-center gap-3" aria-label="Pagine">
              <Button variant="outline" onClick={() => update({ pagina: String(Math.max(1, page - 1)) })} disabled={page === 1 || loading}>
                Precedente
              </Button>
              <span className="px-2 text-label text-muted-foreground tabular-nums" aria-current="page">
                Pagina {page} di {totalPages}
              </span>
              <Button variant="outline" onClick={() => update({ pagina: String(page + 1) })} disabled={page >= totalPages || loading}>
                Successiva
              </Button>
            </nav>
          )}
        </div>

        {selectedProduct && (
          <ProductPanel
            key={`${selectedProduct.id}:${selectedProduct.target_price ?? ''}`}
            product={selectedProduct}
            trend={trends.get(selectedProduct.id)}
            onClose={closePanel}
            onDelete={() => setDeleteProductId(selectedProduct.id)}
            onUpdated={handleUpdated}
          />
        )}
      </div>

      <ConfirmationModal
        isOpen={deleteProductId !== null}
        onClose={() => setDeleteProductId(null)}
        onConfirm={() => {
          if (deleteProductId) void handleDelete(deleteProductId)
          setDeleteProductId(null)
        }}
        title="Smettere di seguire il prodotto?"
        message="Il prodotto esce dall'elenco e il suo storico prezzi viene cancellato."
        confirmText="Smetti di seguire"
        isDanger
      />
    </div>
  )
}

/* ------------------------------------------------------------------------ */

/**
 * L'aggiunta in riga, al posto della finestra modale: incolli il link e
 * premi Invio. Mentre il server legge la pagina il campo resta occupato.
 */
function AddInline({ inputRef, onAdd }: { inputRef: RefObject<HTMLInputElement | null>; onAdd?: (url: string) => Promise<void> }) {
  const [url, setUrl] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!onAdd || !url.trim()) return
    setAdding(true)
    setError('')
    try {
      await onAdd(url.trim())
      setUrl('')
      toast.success('Prodotto aggiunto: il primo prezzo è già nell’elenco')
    } catch (err) {
      setError(errorMessage(err, 'Non è stato possibile aggiungere il prodotto'))
    } finally {
      setAdding(false)
    }
  }

  return (
    <form onSubmit={submit} className="rounded-[12px] border border-border bg-soft px-4 py-4 sm:px-5">
      <label htmlFor="add-url" className="text-label font-semibold">Segui un nuovo prodotto</label>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Link2 className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle" size={18} aria-hidden="true" />
          <Input
            ref={inputRef}
            id="add-url"
            type="url"
            required
            inputMode="url"
            autoComplete="off"
            placeholder="Incolla il link della pagina prodotto"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={adding}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'add-url-error' : adding ? 'add-url-status' : undefined}
            className="pl-10"
          />
        </div>
        <Button type="submit" variant="main" disabled={adding || !onAdd}>
          {adding ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
          {adding ? 'Leggo la pagina…' : 'Segui'}
        </Button>
      </div>
      {adding && (
        <p id="add-url-status" role="status" className="mt-2 text-label text-muted-foreground">
          La lettura del prezzo può richiedere qualche istante.
        </p>
      )}
      {error && (
        <p id="add-url-error" role="alert" className="mt-2 flex items-start gap-2 text-label text-bad">
          <AlertCircle size={16} className="mt-px shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </form>
  )
}

function SelectField({ icon, className, children }: { icon: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={cn('relative', className)}>
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle">{icon}</span>
      {children}
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-subtle" size={16} aria-hidden="true" />
    </div>
  )
}

function StateBox({ icon, tone, title, text, action }: { icon?: ReactNode; tone?: 'bad'; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-[12px] border border-dashed border-border px-6 py-14 text-center">
      {icon && (
        <span className={cn('mb-4 grid h-14 w-14 place-items-center rounded-full', tone === 'bad' ? 'bg-bad-bg text-bad' : 'bg-soft text-muted-foreground')}>
          {icon}
        </span>
      )}
      <h2 className="font-display text-heading">{title}</h2>
      {text && <p className="mt-2 max-w-md text-muted-foreground">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

/* ------------------------------------------------------------------------ */

// Su telefono la tabella diventa un elenco di schede: stesse celle, in griglia.
const TH = 'h-10 px-4 text-left align-middle text-[13px] font-normal whitespace-nowrap text-muted-foreground'
const TD = 'px-4 py-3 align-middle max-md:p-0'

/**
 * Il registro dei prezzi: una riga per prodotto, con la distanza
 * dall'obiettivo come colonna principale. Il giallo compare solo quando il
 * prezzo è sceso sotto l'obiettivo.
 */
function Ledger({ products, trends, selectedId, hrefFor, onDelete }: {
  products: Product[]
  trends: Map<string, SparkPoint[]>
  selectedId: string | null
  hrefFor: (id: string) => string
  onDelete: (id: string) => void
}) {
  return (
    <div className="overflow-x-auto rounded-[12px] border border-border bg-card">
      <table className="w-full border-collapse text-label max-md:block">
        <thead className="bg-soft max-md:sr-only">
          <tr>
            <th scope="col" className={TH}>Prodotto</th>
            <th scope="col" className={cn(TH, 'text-right')}>Prezzo</th>
            <th scope="col" className={cn(TH, 'text-right')}>Obiettivo</th>
            <th scope="col" className={TH}>Distanza dall’obiettivo</th>
            <th scope="col" className={TH}>Andamento</th>
            <th scope="col" className={TH}><span className="sr-only">Azioni</span></th>
          </tr>
        </thead>
        <tbody className="max-md:block">
          {products.map((product) => (
            <LedgerRow
              key={product.id}
              product={product}
              trend={trends.get(product.id)}
              selected={product.id === selectedId}
              href={hrefFor(product.id)}
              onDelete={() => onDelete(product.id)}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function LedgerRow({ product, trend, selected, href, onDelete }: {
  product: Product
  trend?: SparkPoint[]
  selected: boolean
  href: string
  onDelete: () => void
}) {
  const currency = product.currency ?? ''
  const price = toNumber(product.current_price)
  const target = toNumber(product.target_price)
  const showHealth = needsAttention(product.tracking_health)

  return (
    <tr
      className={cn(
        'group border-b border-border transition-colors duration-150 last:border-b-0',
        'max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:gap-y-2 max-md:p-4',
        selected ? 'bg-soft shadow-[inset_3px_0_0_var(--accent)]' : 'hover:bg-[color-mix(in_srgb,var(--soft)_60%,transparent)]',
      )}
    >
      <td className={cn(TD, 'min-w-[260px] max-md:col-start-1 max-md:row-start-1 max-md:min-w-0')}>
        <div className="flex items-center gap-3">
          <Thumb product={product} />
          <div className="min-w-0">
            <Link
              to={href}
              aria-current={selected ? 'true' : undefined}
              className="line-clamp-2 rounded-[4px] text-body font-semibold underline-offset-4 hover:underline"
              title={product.name ?? undefined}
            >
              {product.name || 'Prodotto senza nome'}
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <Badge tone="neutral" className="max-w-[180px]">
                <span className="truncate">{product.store || 'Negozio sconosciuto'}</span>
              </Badge>
              {showHealth && (
                <span className="inline-flex items-center gap-1 rounded-[4px] bg-watch-bg px-1.5 py-px text-[12px] font-medium text-watch">
                  <AlertTriangle size={12} aria-hidden="true" />
                  Da verificare
                </span>
              )}
            </div>
          </div>
        </div>
      </td>
      <td className={cn(TD, 'text-right max-md:col-start-2 max-md:row-start-1 max-md:self-start')}>
        <span className="figure text-heading whitespace-nowrap">
          <span className="sr-only">Prezzo attuale: </span>
          {currency && <span className="figure-unit">{currency}</span>}
          {priceText(product.current_price)}
        </span>
      </td>
      <td className={cn(TD, 'text-right max-md:hidden')}>
        {target === null ? (
          <span className="text-muted-foreground">Nessuno</span>
        ) : (
          <span className="figure text-body whitespace-nowrap">
            {currency && <span className="figure-unit">{currency}</span>}
            {priceText(product.target_price)}
          </span>
        )}
      </td>
      <td className={cn(TD, 'max-md:col-span-2')}>
        <Distance price={price} target={target} currency={currency} href={href} />
      </td>
      <td className={cn(TD, 'max-md:col-span-2')}>
        <Trend product={product} points={trend} current={price} />
      </td>
      <td className={cn(TD, 'w-12 text-right max-md:hidden')}>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onDelete}
          aria-label={`Smetti di seguire ${product.name || 'il prodotto'}`}
          title="Smetti di seguire"
          className={cn(
            'hover:text-bad',
            // Compare al passaggio sulla riga; con la tastiera e sul touch c'è sempre.
            '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100',
            'transition-[opacity,color,background-color] duration-150',
          )}
        >
          <Trash2 size={15} aria-hidden="true" />
        </Button>
      </td>
    </tr>
  )
}

function Thumb({ product }: { product: Product }) {
  const [failed, setFailed] = useState(false)
  const show = product.image && !failed
  return (
    <span className={cn('grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-[8px] border border-border', show ? 'bg-white' : 'bg-soft')}>
      {show ? (
        <img src={product.image!} alt="" loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-contain p-1 mix-blend-multiply" />
      ) : (
        <ImageOff size={16} className="text-subtle" aria-hidden="true" />
      )}
    </span>
  )
}

/**
 * Quanto manca all'obiettivo. Sotto l'obiettivo è il cartellino giallo
 * "Sotto di € X"; sopra, il testo "mancano € X" e una barra che si riempie
 * man mano che il prezzo si avvicina.
 */
function Distance({ price, target, currency, href }: { price: number | null; target: number | null; currency: string; href: string }) {
  if (price === null) return <span className="text-muted-foreground">Prezzo non letto</span>

  if (target === null) {
    return (
      <Link to={href} className="rounded-[4px] text-muted-foreground underline underline-offset-4 hover:text-foreground">
        Fissa un obiettivo
      </Link>
    )
  }

  if (price <= target) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[4px] bg-offer px-2 py-1 font-semibold whitespace-nowrap text-on-offer">
        <Target size={14} aria-hidden="true" />
        Sotto di <span className="figure text-[15px]">{currency} {moneyDiff(target, price)}</span>
      </span>
    )
  }

  const closeness = Math.max(0, Math.min(1, target / price))
  return (
    <span className="grid w-[140px] gap-1.5">
      <span className="whitespace-nowrap text-muted-foreground">
        mancano <span className="figure text-[15px] text-foreground">{currency} {moneyDiff(price, target)}</span>
      </span>
      <span className="block h-1 overflow-hidden rounded-full bg-soft" aria-hidden="true">
        <span className="block h-full origin-left rounded-full bg-[var(--text-3)]" style={{ transform: `scaleX(${closeness})` }} />
      </span>
    </span>
  )
}

/**
 * La colonna di destra, come nella vista a elenco di prima: la forma del
 * periodo, la variazione scritta con il suo periodo, poi ultimo controllo e
 * data di fine monitoraggio.
 */
function Trend({ product, points, current }: { product: Product; points?: SparkPoint[]; current: number | null }) {
  const change = priceChange(points, current)
  return (
    <div className="flex w-52 flex-col gap-1 text-label text-subtle max-md:w-auto">
      {change && <PriceSparkline points={points ?? []} width={120} height={32} className="mb-1" />}
      {change && <TrendLabel change={change} />}
      {product.last_checked_at && <span>Ultimo controllo: {formatDate(product.last_checked_at)}</span>}
      {product.monitoring_until && <span>Fino al: {formatDate(product.monitoring_until)}</span>}
    </div>
  )
}

/**
 * La variazione del periodo, scritta: freccia + segno + parola, mai il solo
 * colore. Un ribasso è un'offerta e prende il cartellino giallo; un rialzo
 * resta testo rosso, senza fondo: non c'è niente da festeggiare.
 */
function TrendLabel({ change }: { change: PriceChange }) {
  const period = change.days >= 30 ? 'in 30 giorni' : change.days === 1 ? 'da ieri' : `in ${change.days} giorni`

  if (change.direction === 'flat') {
    return (
      <span className="inline-flex items-center gap-1 text-muted-foreground">
        <Minus size={14} aria-hidden="true" />
        Stabile {period}
      </span>
    )
  }

  if (change.direction === 'down') {
    return (
      <span className="inline-flex items-center gap-2 text-muted-foreground">
        <Badge tone="offer" className="tabular-nums">
          <TrendingDown size={14} aria-hidden="true" />
          <span className="sr-only">Sceso del</span>
          {formatPercent(change.percent)}
        </Badge>
        {period}
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1 tabular-nums text-muted-foreground">
      <TrendingUp size={14} aria-hidden="true" className="text-bad" />
      <span className="sr-only">Salito del</span>
      <span className="font-semibold text-bad">{formatPercent(change.percent)}</span>
      {period}
    </span>
  )
}

function LedgerSkeleton() {
  return (
    <div className="overflow-hidden rounded-[12px] border border-border bg-card" aria-hidden="true">
      <div className="h-10 bg-soft max-md:hidden" />
      {[78, 62, 70, 55, 48, 66].map((width, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-border px-4 py-4 last:border-b-0">
          <div className="h-10 w-10 shrink-0 animate-pulse rounded-[8px] bg-soft" />
          <div className="h-3 animate-pulse rounded bg-soft" style={{ width: `${width / 3}%` }} />
          <div className="ml-auto h-5 w-16 animate-pulse rounded bg-soft" />
          <div className="hidden h-3 w-28 animate-pulse rounded bg-soft md:block" />
          <div className="hidden h-6 w-24 animate-pulse rounded bg-soft lg:block" />
        </div>
      ))}
    </div>
  )
}
