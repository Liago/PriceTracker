import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import type { SparkPoint } from '../components/PriceSparkline'

/**
 * Le ultime settimane di prezzi dei prodotti visibili nella dashboard.
 *
 * Una richiesta per prodotto, non una sola con `in(...)`: i controlli ogni due
 * ore fanno circa 360 letture al mese per prodotto, e una richiesta unica per
 * dodici prodotti supererebbe il tetto di righe di PostgREST, tagliando in
 * silenzio la coda (cioè i prezzi più recenti, i più importanti).
 */

export const TREND_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000
const BUCKET_MS = 6 * 60 * 60 * 1000 // una lettura ogni sei ore basta a una riga alta 32px

interface HistoryRow {
  price: number | string
  recorded_at: string
}

/** Tiene l'ultima lettura di ogni fascia di sei ore: la forma resta, i punti calano. */
function downsample(points: SparkPoint[]): SparkPoint[] {
  const byBucket = new Map<number, SparkPoint>()
  for (const point of points) byBucket.set(Math.floor(point.timestamp / BUCKET_MS), point)
  return [...byBucket.values()]
}

export function usePriceTrends(productIds: string[], version: number): Map<string, SparkPoint[]> {
  const [trends, setTrends] = useState<Map<string, SparkPoint[]>>(new Map())
  // La chiave è una stringa: un array nuovo con gli stessi id non deve rifare le richieste.
  const key = useMemo(() => productIds.join(','), [productIds])

  useEffect(() => {
    if (!key) return
    let cancelled = false
    const since = new Date(Date.now() - TREND_DAYS * DAY_MS).toISOString()

    Promise.all(
      key.split(',').map(async (id) => {
        const { data } = await supabase
          .from('price_history')
          .select('price, recorded_at')
          .eq('product_id', id)
          .gte('recorded_at', since)
          .order('recorded_at', { ascending: true })
          .limit(1000)
        const points = ((data as HistoryRow[] | null) ?? [])
          .map((row) => ({ price: Number(row.price), timestamp: new Date(row.recorded_at).getTime() }))
          .filter((p) => Number.isFinite(p.price) && Number.isFinite(p.timestamp))
        return [id, downsample(points)] as const
      }),
    ).then((entries) => {
      if (!cancelled) setTrends(new Map(entries))
    }).catch(() => {
      // La tendenza è un di più: se non arriva, la card mostra il prezzo e basta.
    })

    return () => {
      cancelled = true
    }
  }, [key, version])

  return key ? trends : EMPTY
}

const EMPTY: Map<string, SparkPoint[]> = new Map()

export interface PriceChange {
  /** Variazione percentuale, negativa se il prezzo è sceso. */
  percent: number
  direction: 'down' | 'up' | 'flat'
  /** Giorni coperti dalle letture, al massimo TREND_DAYS. */
  days: number
}

/**
 * Di quanto è cambiato il prezzo dalla prima lettura del periodo a oggi.
 * `null` quando non c'è abbastanza storia per dirlo onestamente.
 */
export function priceChange(points: SparkPoint[] | undefined, current: number | null): PriceChange | null {
  if (!points || points.length < 2) return null
  const start = points[0].price
  const end = current ?? points[points.length - 1].price
  if (start <= 0) return null

  const percent = ((end - start) / start) * 100
  const days = Math.max(1, Math.min(TREND_DAYS, Math.round((Date.now() - points[0].timestamp) / DAY_MS)))
  // Sotto lo 0,05% è rumore di arrotondamento, non un movimento.
  const direction = Math.abs(percent) < 0.05 ? 'flat' : percent < 0 ? 'down' : 'up'
  return { percent, direction, days }
}

// Punto decimale come nei prezzi (379.99): una card non mescola 379.99 e 10,7%.
const percentFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 0 })

export function formatPercent(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${percentFormat.format(Math.abs(value))}%`
}
