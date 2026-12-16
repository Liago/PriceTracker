import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowUpRight, ExternalLink, Loader2, Target, Trash2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Product } from '../lib/types'
import type { SparkPoint } from './PriceSparkline'
import { formatDate, formatDateTime, priceText, toNumber } from '../lib/format'
import { moneyDiff } from '../lib/money'
import TrackingHealthBadge from './TrackingHealthBadge'
import StepChart from './StepChart'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Input, Label } from './ui/input'

interface Props {
  product: Product
  trend: SparkPoint[] | undefined
  onClose: () => void
  onDelete: () => void
  /** Il prodotto con l'obiettivo appena salvato, per aggiornare la tabella senza ricaricarla. */
  onUpdated: (product: Product) => void
}

/**
 * Il dettaglio della riga scelta, accanto alla tabella: prezzo, obiettivo
 * (modificabile qui), grafico dei 30 giorni e le azioni sul prodotto.
 * La scheda completa resta a un clic, per storico lungo e specifiche.
 */
export default function ProductPanel({ product, trend, onClose, onDelete, onUpdated }: Props) {
  const currency = product.currency ?? ''
  const price = toNumber(product.current_price)
  const target = toNumber(product.target_price)
  const under = price !== null && target !== null && price <= target

  // Il campo parte dall'obiettivo salvato. Chi usa il pannello gli passa una
  // `key` con id e obiettivo: un'altra riga, o un obiettivo nuovo, lo riparte.
  const [targetInput, setTargetInput] = useState(target !== null ? String(product.target_price) : '')
  const [saving, setSaving] = useState(false)

  // Esc chiude il pannello, come una finestra.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !(event.target instanceof HTMLInputElement)) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const parsedInput = targetInput.trim() === '' ? null : Number(targetInput.replace(',', '.'))
  const inputInvalid = parsedInput !== null && (!Number.isFinite(parsedInput) || parsedInput <= 0)
  const unchanged = parsedInput === target

  const saveTarget = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (inputInvalid || unchanged) return
    setSaving(true)
    const { error } = await supabase.from('products').update({ target_price: parsedInput }).eq('id', product.id)
    setSaving(false)
    if (error) {
      toast.error('Non è stato possibile salvare l’obiettivo. Riprova.')
      return
    }
    onUpdated({ ...product, target_price: parsedInput })
  }

  return (
    <aside
      aria-labelledby="panel-title"
      className="rounded-[12px] border border-border bg-card p-5 text-foreground shadow-card min-[75rem]:sticky min-[75rem]:top-[88px]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">{product.store || 'Negozio sconosciuto'}</Badge>
            {product.tracking_health && product.tracking_health !== 'healthy' && (
              <TrackingHealthBadge health={product.tracking_health} compact />
            )}
          </div>
          <h2 id="panel-title" className="mt-2 font-display text-heading [overflow-wrap:break-word]">
            {product.name || 'Prodotto senza nome'}
          </h2>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Chiudi il dettaglio" title="Chiudi (Esc)">
          <X size={18} aria-hidden="true" />
        </Button>
      </div>

      <div className="mt-5 flex items-end justify-between gap-4">
        <div>
          <p className="text-label text-muted-foreground">Prezzo attuale</p>
          <p className="figure mt-1 text-num leading-none whitespace-nowrap">
            {currency && <span className="figure-unit">{currency}</span>}
            {priceText(product.current_price)}
          </p>
        </div>
        {target !== null && (
          <div className="text-right">
            <p className="text-label text-muted-foreground">Obiettivo</p>
            <p className="figure mt-1 text-heading leading-none whitespace-nowrap">
              {currency && <span className="figure-unit">{currency}</span>}
              {priceText(product.target_price)}
            </p>
          </div>
        )}
      </div>

      {under && price !== null && target !== null && (
        <p className="mt-4 flex items-center gap-2 rounded-[4px] bg-offer px-3 py-2 text-label font-semibold text-on-offer">
          <Target size={15} aria-hidden="true" />
          Sotto l’obiettivo di <span className="figure text-body">{currency} {moneyDiff(target, price)}</span>
        </p>
      )}

      <StepChart points={trend ?? []} targetPrice={target} currentPrice={price} currency={currency} />
      {(!trend || trend.length < 2) && (
        <p className="mt-6 text-label text-muted-foreground">
          Il grafico compare dopo qualche controllo: per ora c’è solo il prezzo di oggi.
        </p>
      )}

      <form onSubmit={saveTarget} className="mt-6 border-t border-border pt-5">
        <Label htmlFor="panel-target">Avvisami quando scende a</Label>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            {currency && (
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">{currency}</span>
            )}
            <Input
              id="panel-target"
              inputMode="decimal"
              autoComplete="off"
              placeholder="Nessun obiettivo"
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              aria-invalid={inputInvalid || undefined}
              aria-describedby={inputInvalid ? 'panel-target-error' : undefined}
              // Lo spazio a sinistra segue la valuta: "€" e "EUR" non sono larghi uguali.
              style={currency ? { paddingLeft: `calc(${currency.length}ch + 1.25rem)` } : undefined}
            />
          </div>
          <Button type="submit" variant="main" disabled={saving || inputInvalid || unchanged}>
            {saving && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
            Salva
          </Button>
        </div>
        {inputInvalid && (
          <p id="panel-target-error" className="mt-2 text-label text-bad">Scrivi un prezzo maggiore di zero, per esempio 249.90.</p>
        )}
      </form>

      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-5 text-label">
        <div>
          <dt className="text-muted-foreground">Ultimo controllo</dt>
          <dd className="mt-0.5 font-medium">{formatDateTime(product.last_checked_at)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Seguito dal</dt>
          <dd className="mt-0.5 font-medium">{formatDate(product.created_at)}</dd>
        </div>
        {product.monitoring_until && (
          <div>
            <dt className="text-muted-foreground">Seguito fino al</dt>
            <dd className="mt-0.5 font-medium">{formatDate(product.monitoring_until)}</dd>
          </div>
        )}
      </dl>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Link
          to={`/product/${product.id}`}
          className="pressable inline-flex h-10 items-center gap-2 rounded-[8px] border border-border bg-card px-3 text-label font-medium transition-colors duration-150 hover:bg-soft"
        >
          <ArrowUpRight size={16} aria-hidden="true" />
          Scheda completa
        </Link>
        <a
          href={product.url}
          target="_blank"
          rel="noopener noreferrer"
          className="pressable inline-flex h-10 items-center gap-2 rounded-[8px] border border-border bg-card px-3 text-label font-medium transition-colors duration-150 hover:bg-soft"
        >
          <ExternalLink size={16} aria-hidden="true" />
          Apri il negozio
        </a>
        <Button variant="ghost" size="sm" onClick={onDelete} className="ml-auto hover:text-bad">
          <Trash2 size={15} aria-hidden="true" />
          Smetti di seguire
        </Button>
      </div>
    </aside>
  )
}
