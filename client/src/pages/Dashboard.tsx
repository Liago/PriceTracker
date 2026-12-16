import { useLiveRefresh } from '../lib/useLiveRefresh'
import { useState, useEffect, useMemo, useCallback, type MouseEvent, type ReactNode } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { toast } from 'sonner'
import {
  Plus, Trash2, LayoutGrid, List, Search, Store, ArrowUpDown, ChevronDown, ImageOff, Target,
  TrendingDown, TrendingUp, Minus, RotateCw, X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import ConfirmationModal from '../components/ConfirmationModal'
import { supabase } from '../lib/supabase'
import TrackingHealthBadge, { needsAttention } from '../components/TrackingHealthBadge'
import PriceSparkline, { type SparkPoint } from '../components/PriceSparkline'
import type { LayoutContext } from '../components/Layout'
import type { Product, TrackingHealth } from '../lib/types'
import { LOCALE, formatDate, priceText, toNumber } from '../lib/format'
import { usePriceTrends, priceChange, formatPercent, type PriceChange } from '../lib/priceTrend'
import { Card } from '../components/ui/card'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Input, Select } from '../components/ui/input'
import { NumberTicker } from '../components/ui/number-ticker'
import { BlurFade } from '../components/ui/blur-fade'
import { cn } from '../lib/utils'

type ViewMode = 'grid' | 'list'
type SortKey = 'date-desc' | 'date-asc' | 'price-asc' | 'price-desc' | 'name-asc'
type StatusFilter = 'all' | 'target' | 'attention'

const SORT_KEYS: SortKey[] = ['date-desc', 'date-asc', 'price-asc', 'price-desc', 'name-asc']

/** Le colonne leggere che servono ai numeri in alto e all'elenco dei negozi. */
interface SummaryRow {
  id: string
  store: string | null
  current_price: number | string | null
  target_price: number | string | null
  tracking_health: TrackingHealth | null
}

const PAGE_SIZE = 12
const SEARCH_DEBOUNCE_MS = 250

function readViewMode(): ViewMode {
  try {
    return localStorage.getItem('viewMode') === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}

/** Il prezzo attuale è uguale o sotto l'obiettivo che l'utente ha fissato. */
function reachedTarget(row: Pick<SummaryRow, 'current_price' | 'target_price'>): boolean {
  const current = toNumber(row.current_price)
  const target = toNumber(row.target_price)
  return current !== null && target !== null && current <= target
}

/**
 * Filtri, ordinamento e pagina vivono nell'URL: un link condiviso o il tasto
 * "indietro" dal dettaglio riportano esattamente alla stessa vista, invece che
 * alla prima pagina senza filtri.
 */
function useDashboardParams() {
  const [params, setParams] = useSearchParams()

  const q = params.get('q') ?? ''
  const store = params.get('negozio') ?? 'all'
  const sortParam = params.get('ordine') as SortKey | null
  const sort: SortKey = sortParam && SORT_KEYS.includes(sortParam) ? sortParam : 'date-desc'
  const statusParam = params.get('stato')
  const status: StatusFilter = statusParam === 'target' || statusParam === 'attention' ? statusParam : 'all'
  const page = Math.max(1, Number(params.get('pagina')) || 1)

  /** Cambiare un filtro riporta sempre a pagina 1; i valori di default spariscono dall'URL. */
  const update = useCallback((changes: Partial<Record<'q' | 'negozio' | 'ordine' | 'stato' | 'pagina', string>>) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      const defaults: Record<string, string> = { q: '', negozio: 'all', ordine: 'date-desc', stato: 'all', pagina: '1' }
      if (!('pagina' in changes)) next.delete('pagina')
      for (const [key, value] of Object.entries(changes)) {
        if (value === undefined || value === defaults[key]) next.delete(key)
        else next.set(key, value)
      }
      return next
    }, { replace: true })
  }, [setParams])

  return { q, store, sort, status, page, update }
}

export default function Dashboard() {
  const { user } = useAuth()
  const [viewMode, setViewMode] = useState<ViewMode>(readViewMode)
  const { q: searchTerm, store: selectedStore, sort: sortBy, status, page, update } = useDashboardParams()

  useEffect(() => {
    try {
      localStorage.setItem('viewMode', viewMode)
    } catch {
      // Preferenza solo per questa sessione.
    }
  }, [viewMode])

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

  // Context from Layout for refresh trigger
  const outlet = useOutletContext<LayoutContext | undefined>()
  const refreshTrigger = outlet?.refreshTrigger ?? 0

  // Una sola lettura leggera di tutti i prodotti: da qui escono l'elenco dei
  // negozi per il filtro, i quattro numeri in alto e gli id per i filtri di stato.
  const [liveVersion, setLiveVersion] = useState(0)
  const [summary, setSummary] = useState<SummaryRow[] | null>(null)
  useEffect(() => {
    if (!user) return
    const fetchSummary = async () => {
      const { data } = await supabase
        .from('products')
        .select('id, store, current_price, target_price, tracking_health')
      setSummary((data as SummaryRow[]) || [])
    }
    fetchSummary()
  }, [user, refreshTrigger, liveVersion]) // Background checks refresh totals too

  // "Al prezzo obiettivo" confronta due colonne, e PostgREST non lo sa fare in
  // un filtro: gli id si ricavano dal riepilogo, che è già in memoria.
  const statusIds = useMemo(() => {
    if (status === 'all' || !summary) return null
    return summary
      .filter((row) => (status === 'target' ? reachedTarget(row) : needsAttention(row.tracking_health)))
      .map((row) => row.id)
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

      let query = supabase
        .from('products')
        .select('*', { count: 'exact' })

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
      const to = from + PAGE_SIZE - 1

      const { data, error, count } = await query.range(from, to)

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

  useLiveRefresh('products', () => { void fetchProducts(); setLiveVersion(v => v + 1) })

  const visibleIds = useMemo(() => products.map((p) => p.id), [products])
  const trends = usePriceTrends(visibleIds, liveVersion + refreshTrigger)

  const rows = useMemo(() => summary ?? [], [summary])
  const uniqueStores = useMemo(
    () => [...new Set(rows.map((p) => p.store).filter((s): s is string => Boolean(s)))].sort((a, b) => a.localeCompare(b)),
    [rows],
  )

  const stats = useMemo(() => ({
    tracked: rows.length,
    atTarget: rows.filter(reachedTarget).length,
    attention: rows.filter((row) => needsAttention(row.tracking_health)).length,
    stores: uniqueStores.length,
  }), [rows, uniqueStores])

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
    toast.success(name ? `«${name}» non è più monitorato` : 'Prodotto eliminato')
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

  // Il titolo dice il punto, ed è vero per i dati che ha sotto.
  const headline = summary === null
    ? 'I tuoi prodotti'
    : stats.tracked === 0
      ? 'Inizia a monitorare un prodotto'
      : stats.attention > 0
        ? 'Alcuni prodotti non si leggono bene'
        : stats.atTarget > 0
          ? 'Alcuni prezzi hanno raggiunto il tuo obiettivo'
          : 'I tuoi prezzi sono sotto controllo'

  const today = new Date().toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })

  const toggleStatus = (next: StatusFilter) => update({ stato: status === next ? 'all' : next })

  return (
    <div>
      <BlurFade>
        <p className="text-label text-muted-foreground first-letter:uppercase">{today}</p>
        <h1 className="mt-1 font-display text-title">{headline}</h1>
      </BlurFade>

      {/* I quattro numeri che contano, in una sola fascia. Due fanno anche da filtro. */}
      <BlurFade delay={0.05}>
        <Card className="mt-6 grid grid-cols-2 overflow-hidden lg:grid-cols-4 [&>*]:border-border max-lg:[&>*:nth-child(odd)]:border-r max-lg:[&>*:nth-child(-n+2)]:border-b lg:[&>*:not(:last-child)]:border-r">
          <StatTile label="Prodotti monitorati" value={stats.tracked} />
          <StatTile
            label="Al prezzo obiettivo"
            value={stats.atTarget}
            tone={stats.atTarget > 0 ? 'good' : undefined}
            active={status === 'target'}
            onToggle={stats.atTarget > 0 || status === 'target' ? () => toggleStatus('target') : undefined}
          />
          <StatTile
            label="Da verificare"
            value={stats.attention}
            tone={stats.attention > 0 ? 'watch' : undefined}
            active={status === 'attention'}
            onToggle={stats.attention > 0 || status === 'attention' ? () => toggleStatus('attention') : undefined}
          />
          <StatTile label="Negozi" value={stats.stores} />
        </Card>
      </BlurFade>

      {/* Ricerca, filtri e vista: una riga sola sopra tutto quello che filtrano. */}
      <BlurFade delay={0.1}>
        <Card className="mt-6 flex flex-col gap-2 p-3 md:flex-row md:items-center md:justify-between md:gap-3">
          <div className="flex w-full gap-2 md:max-w-xs">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle" size={18} aria-hidden="true" />
              <Input
                type="search"
                placeholder="Cerca un prodotto"
                aria-label="Cerca un prodotto"
                className="pl-10"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
            <ViewToggle id="mobile" viewMode={viewMode} setViewMode={setViewMode} className="md:hidden" />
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

            <ViewToggle id="desktop" viewMode={viewMode} setViewMode={setViewMode} className="hidden md:flex" />
          </div>
        </Card>
      </BlurFade>

      {/* Quanti risultati e quali filtri: annunciato anche a chi usa uno screen reader. */}
      <div className="mt-4 flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2 text-label text-muted-foreground" aria-live="polite">
        {loadedOnce && !fetchError && (
          <span className="tabular-nums">
            {totalProducts === 1 ? '1 prodotto' : `${totalProducts} prodotti`}
            {isFiltered && ' con questi filtri'}
          </span>
        )}
        {status !== 'all' && (
          <Badge tone={status === 'target' ? 'good' : 'watch'} className="pr-1">
            {status === 'target' ? 'Al prezzo obiettivo' : 'Da verificare'}
            <button
              type="button"
              onClick={() => update({ stato: 'all' })}
              className="ml-0.5 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full hover:bg-[color-mix(in_srgb,currentColor_14%,transparent)]"
              aria-label="Togli il filtro di stato"
            >
              <X size={12} aria-hidden="true" />
            </button>
          </Badge>
        )}
        {isFiltered && (
          <button type="button" onClick={clearFilters} className="cursor-pointer text-foreground underline decoration-border underline-offset-4 hover:decoration-current">
            Togli i filtri
          </button>
        )}
      </div>

      {/* Prodotti */}
      <div
        className={cn(
          'mt-3 grid gap-4 transition-opacity duration-200',
          viewMode === 'grid' ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1',
          loading && loadedOnce && 'opacity-60',
        )}
        aria-busy={loading}
      >
        {!loadedOnce ? (
          Array.from({ length: 6 }, (_, i) => <ProductSkeleton key={i} viewMode={viewMode} />)
        ) : fetchError ? (
          <Card className="col-span-full flex flex-col items-center px-6 py-14 text-center">
            <h2 className="font-display text-heading">Non riesco a caricare i prodotti</h2>
            <p className="mt-2 max-w-md text-muted-foreground">
              Controlla la connessione e riprova. I prezzi continuano a essere controllati anche se questa pagina non si carica.
            </p>
            <Button variant="outline" className="mt-5" onClick={() => void fetchProducts()}>
              <RotateCw size={16} aria-hidden="true" />
              Riprova
            </Button>
          </Card>
        ) : products.length === 0 ? (
          <Card className="col-span-full flex flex-col items-center px-6 py-14 text-center">
            {isFiltered ? (
              <>
                <h2 className="font-display text-heading">Nessun prodotto corrisponde ai filtri</h2>
                <Button variant="outline" className="mt-5" onClick={clearFilters}>
                  Togli i filtri
                </Button>
              </>
            ) : (
              <>
                <h2 className="font-display text-heading">Non stai ancora monitorando nessun prodotto</h2>
                <p className="mt-2 max-w-md text-muted-foreground">
                  Incolla il link di una pagina prodotto: il prezzo viene controllato in automatico.
                </p>
                <Button variant="main" className="mt-5" onClick={() => outlet?.openAddProduct()}>
                  <Plus size={18} aria-hidden="true" />
                  Aggiungi il primo prodotto
                </Button>
              </>
            )}
          </Card>
        ) : (
          products.map((product, index) => (
            <BlurFade key={product.id} delay={0.12 + Math.min(index, 8) * 0.04}>
              <ProductCard
                product={product}
                trend={trends.get(product.id)}
                viewMode={viewMode}
                onDelete={() => setDeleteProductId(product.id)}
              />
            </BlurFade>
          ))
        )}
      </div>

      {/* Paginazione: solo quando c'è più di una pagina. */}
      {totalPages > 1 && (
        <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Pagine">
          <Button
            variant="outline"
            onClick={() => update({ pagina: String(Math.max(1, page - 1)) })}
            disabled={page === 1 || loading}
          >
            Precedente
          </Button>
          <span className="px-2 text-label text-muted-foreground tabular-nums" aria-current="page">
            Pagina {page} di {totalPages}
          </span>
          <Button
            variant="outline"
            onClick={() => update({ pagina: String(page + 1) })}
            disabled={page >= totalPages || loading}
          >
            Successiva
          </Button>
        </nav>
      )}

      <ConfirmationModal
        isOpen={deleteProductId !== null}
        onClose={() => setDeleteProductId(null)}
        onConfirm={() => {
          if (deleteProductId) void handleDelete(deleteProductId)
          setDeleteProductId(null)
        }}
        title="Eliminare il prodotto?"
        message="Il prodotto esce dall'elenco e il suo storico prezzi viene cancellato."
        confirmText="Elimina"
        isDanger
      />
    </div>
  )
}

/* ------------------------------------------------------------------------ */

interface StatTileProps {
  label: string
  value: number
  tone?: 'good' | 'watch'
  /** Se c'è, la tessera filtra l'elenco: diventa un bottone con stato premuto. */
  onToggle?: () => void
  active?: boolean
}

function StatTile({ label, value, tone, onToggle, active = false }: StatTileProps) {
  const body = (
    <>
      <p className="text-label text-muted-foreground">{label}</p>
      <p className={cn('figure mt-2 text-num', tone === 'good' && 'text-good', tone === 'watch' && 'text-watch')}>
        <NumberTicker value={value} />
      </p>
    </>
  )

  if (!onToggle) return <div className="px-5 py-4">{body}</div>

  return (
    <div
      className={cn(
        'relative transition-colors duration-150 ease-out',
        // Premuta: la cella si tinge e prende un filo d'inchiostro sotto, come una scheda attiva.
        active ? 'bg-soft shadow-[inset_0_-3px_0_var(--accent)]' : 'hover:bg-soft',
      )}
    >
      {/* Il bottone copre tutta la tessera: bersaglio grande, un solo tab stop. */}
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={active}
        aria-label={`${active ? 'Mostra tutti i prodotti' : `Mostra solo: ${label.toLowerCase()}`} (${value})`}
        className="absolute inset-0 z-10 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
      />
      <div className="px-5 py-4">{body}</div>
    </div>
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

function ViewToggle({ id, viewMode, setViewMode, className }: { id: string; viewMode: ViewMode; setViewMode: (mode: ViewMode) => void; className?: string }) {
  return (
    <div className={cn('flex shrink-0 rounded-[8px] border border-border bg-soft p-1', className)} role="group" aria-label="Vista">
      <ViewButton active={viewMode === 'grid'} onClick={() => setViewMode('grid')} label="Griglia" layoutId={`view-mode-${id}`}>
        <LayoutGrid size={18} aria-hidden="true" />
      </ViewButton>
      <ViewButton active={viewMode === 'list'} onClick={() => setViewMode('list')} label="Elenco" layoutId={`view-mode-${id}`}>
        <List size={18} aria-hidden="true" />
      </ViewButton>
    </div>
  )
}

function ViewButton({ active, onClick, label, layoutId, children }: { active: boolean; onClick: () => void; label: string; layoutId: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        'pressable relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-[5px] transition-colors duration-150',
        active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {active && (
        <motion.span
          layoutId={layoutId}
          className="absolute inset-0 rounded-[5px] border border-border bg-card shadow-card"
          transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
        />
      )}
      <span className="relative">{children}</span>
    </button>
  )
}

function ProductImage({ product, className }: { product: Product; className?: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <div className={cn('relative flex items-center justify-center overflow-hidden', product.image && !failed ? 'bg-white' : 'bg-soft', className)}>
      {product.image && !failed ? (
        <img
          src={product.image}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain p-3 mix-blend-multiply"
        />
      ) : (
        <span className="flex flex-col items-center gap-1 text-label text-subtle">
          <ImageOff size={20} aria-hidden="true" />
          Nessuna immagine
        </span>
      )}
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
      <span className="inline-flex items-center gap-1 text-label text-muted-foreground">
        <Minus size={14} aria-hidden="true" />
        Stabile {period}
      </span>
    )
  }

  if (change.direction === 'down') {
    return (
      <span className="inline-flex items-center gap-2 text-label text-muted-foreground">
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
    <span className="inline-flex items-center gap-1 text-label tabular-nums text-muted-foreground">
      <TrendingUp size={14} aria-hidden="true" className="text-bad" />
      <span className="sr-only">Salito del</span>
      <span className="font-semibold text-bad">{formatPercent(change.percent)}</span>
      {period}
    </span>
  )
}

function ProductCard({ product, trend, viewMode, onDelete }: { product: Product; trend?: SparkPoint[]; viewMode: ViewMode; onDelete: () => void }) {
  const isList = viewMode === 'list'
  const currency = product.currency ?? ''
  const hasTarget = toNumber(product.target_price) !== null
  const atTarget = reachedTarget(product)
  const showHealth = product.tracking_health && product.tracking_health !== 'healthy'
  const change = priceChange(trend, toNumber(product.current_price))

  const remove = (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    onDelete()
  }

  return (
    <Card
      className={cn(
        'group relative h-full overflow-hidden transition-[border-color,box-shadow] duration-150 ease-out',
        'hover:border-[color-mix(in_srgb,var(--accent)_45%,var(--line))] focus-within:border-[color-mix(in_srgb,var(--accent)_45%,var(--line))]',
      )}
    >
      <Link
        to={`/product/${product.id}`}
        className={cn('flex h-full rounded-[12px] outline-none focus-visible:ring-2 focus-visible:ring-accent', isList ? 'flex-row items-stretch' : 'flex-col')}
      >
        <ProductImage
          product={product}
          className={cn(isList ? 'w-28 shrink-0 border-r border-border sm:w-36' : 'aspect-video border-b border-border')}
        />

        <div className={cn('flex min-w-0 flex-1 flex-col p-4', isList && 'sm:flex-row sm:items-center sm:gap-6')}>
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex flex-wrap items-center gap-1.5 pr-10">
              <Badge tone="neutral">
                <span className="truncate">{product.store || 'Negozio sconosciuto'}</span>
              </Badge>
              {showHealth && <TrackingHealthBadge health={product.tracking_health} compact />}
              {atTarget && (
                <Badge tone="offer">
                  <Target size={13} aria-hidden="true" />
                  Obiettivo raggiunto
                </Badge>
              )}
            </div>
            <h3 className="line-clamp-2 text-body font-medium tracking-normal [font-stretch:100%]" title={product.name ?? undefined}>
              {product.name || 'Prodotto senza nome'}
            </h3>
          </div>

          {/* Il prezzo come su un cartellino: grande, stretto, nero. L'obiettivo sotto, piccolo. */}
          <div className={cn('mt-4', isList && 'sm:mt-0 sm:shrink-0 sm:text-right')}>
            <p className="figure text-title whitespace-nowrap">
              <span className="sr-only">Prezzo attuale: </span>
              {currency && <span className="figure-unit">{currency}</span>}
              {priceText(product.current_price)}
            </p>
            {hasTarget && (
              <p className="mt-1 text-label text-muted-foreground tabular-nums">
                Obiettivo {currency} {priceText(product.target_price)}
              </p>
            )}
          </div>

          {/* Tendenza: la variazione scritta a sinistra, la sua forma a destra. */}
          {change && (
            <div className={cn('mt-3 flex items-center justify-between gap-3', isList && 'sm:hidden')}>
              <TrendLabel change={change} />
              <PriceSparkline points={trend ?? []} />
            </div>
          )}

          {(product.last_checked_at || product.monitoring_until) && (
            <p className={cn('mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-label text-subtle', isList && 'sm:hidden')}>
              {product.last_checked_at && <span>Ultimo controllo: {formatDate(product.last_checked_at)}</span>}
              {product.monitoring_until && <span>Fino al: {formatDate(product.monitoring_until)}</span>}
            </p>
          )}
          {isList && (change || product.last_checked_at || product.monitoring_until) && (
            <div className="hidden w-48 shrink-0 flex-col gap-1 text-label text-subtle sm:flex">
              {change && <PriceSparkline points={trend ?? []} className="mb-1" />}
              {change && <TrendLabel change={change} />}
              {product.last_checked_at && <span>Ultimo controllo: {formatDate(product.last_checked_at)}</span>}
              {product.monitoring_until && <span>Fino al: {formatDate(product.monitoring_until)}</span>}
            </div>
          )}
        </div>
      </Link>

      <Button
        variant="outline"
        size="icon-sm"
        onClick={remove}
        aria-label={`Elimina ${product.name || 'prodotto'}`}
        title="Elimina"
        className={cn(
          'absolute top-3 right-3 z-10 text-muted-foreground hover:border-bad hover:text-bad',
          // Su desktop compare al passaggio; sul touch resta sempre visibile e
          // cresce a 40px, perché lì si preme con un dito e non con un puntatore.
          '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100',
          '[@media(hover:none)]:h-10 [@media(hover:none)]:w-10',
          'transition-[opacity,transform,color,border-color] duration-150',
          isList && 'top-auto bottom-3',
        )}
      >
        <Trash2 size={15} aria-hidden="true" />
      </Button>
    </Card>
  )
}

function ProductSkeleton({ viewMode }: { viewMode: ViewMode }) {
  const isList = viewMode === 'list'
  return (
    <Card className={cn('overflow-hidden', isList && 'flex')} aria-hidden="true">
      <div className={cn('animate-pulse bg-soft', isList ? 'h-28 w-36' : 'aspect-video')} />
      <div className="flex-1 space-y-3 p-4">
        <div className="h-5 w-24 animate-pulse rounded-full bg-soft" />
        <div className="h-4 w-full animate-pulse rounded bg-soft" />
        <div className="h-4 w-2/3 animate-pulse rounded bg-soft" />
        <div className="flex items-end justify-between">
          <div className="h-7 w-28 animate-pulse rounded bg-soft" />
          <div className="h-8 w-[120px] animate-pulse rounded bg-soft" />
        </div>
      </div>
    </Card>
  )
}
