import { useId } from 'react'
import { cn } from '../lib/utils'

/**
 * La tendenza di un prezzo in una riga, dentro la card.
 *
 * Regole dalla guida dataviz:
 * - è un "trend" da stat tile: linea nel colore di de-enfasi, solo l'ultimo
 *   punto nell'accento (accent), perché è il prezzo di oggi;
 * - sotto i quattro punti non si disegna: una linea fatta di due letture
 *   suggerisce una tendenza che non esiste, meglio il solo numero;
 * - a gradini, non curva: fra due letture il prezzo resta quello, e una curva
 *   morbida inventerebbe prezzi intermedi che nessuno ha mai visto;
 * - è decorativa per gli screen reader: la variazione è scritta in chiaro
 *   accanto, e il dettaglio prodotto ha il grafico completo con la tabella.
 */

export interface SparkPoint {
  price: number
  timestamp: number
}

interface Props {
  points: SparkPoint[]
  className?: string
  width?: number
  height?: number
}

export const SPARKLINE_MIN_POINTS = 4

export default function PriceSparkline({ points, className, width = 120, height = 32 }: Props) {
  const gradientId = useId()

  if (points.length < SPARKLINE_MIN_POINTS) return null

  const pad = 3 // spazio per il pallino finale, che non deve uscire dal riquadro
  const first = points[0].timestamp
  const last = points[points.length - 1].timestamp
  const span = Math.max(last - first, 1)
  const prices = points.map((p) => p.price)
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  const range = max - min

  const x = (t: number) => pad + ((t - first) / span) * (width - pad * 2)
  // Prezzo piatto: la linea sta a metà, non schiacciata su un bordo.
  const y = (price: number) => (range === 0 ? height / 2 : pad + (1 - (price - min) / range) * (height - pad * 2))

  // Percorso a gradini: orizzontale fino alla lettura successiva, poi verticale.
  let d = `M${x(points[0].timestamp).toFixed(1)},${y(points[0].price).toFixed(1)}`
  for (let i = 1; i < points.length; i++) {
    d += ` H${x(points[i].timestamp).toFixed(1)} V${y(points[i].price).toFixed(1)}`
  }

  const endX = x(last)
  const endY = y(points[points.length - 1].price)
  const area = `${d} V${height} H${x(first).toFixed(1)} Z`

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={cn('block shrink-0 overflow-visible', className)}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--text-3)" stopOpacity="0.14" />
          <stop offset="100%" stopColor="var(--text-3)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradientId})`} />
      <path d={d} fill="none" stroke="var(--text-3)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={endX} cy={endY} r={3} fill="var(--accent)" stroke="var(--card)" strokeWidth={1.5} />
    </svg>
  )
}
