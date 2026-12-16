import { useId, useState } from 'react'
import type { SparkPoint } from './PriceSparkline'
import { LOCALE } from '../lib/format'

/**
 * Il grafico del pannello di dettaglio: gli stessi punti della sparkline
 * (30 giorni, una lettura ogni sei ore), disegnati più grandi con assi,
 * obiettivo tratteggiato e prezzo di oggi nell'accento.
 *
 * È SVG puro: il pannello si apre a ogni clic su una riga e non deve
 * aspettare Recharts, che resta nella scheda completa del prodotto.
 * Il viewBox è largo quanto il pannello, così il testo resta a 11px veri.
 */

const W = 340
const H = 150
const PAD_LEFT = 40
const PAD_BOTTOM = 22
const PAD_TOP = 8

/** Un passo "rotondo" (1, 2, 5 × 10ⁿ) che dà circa quattro tacche. */
function niceStep(range: number): number {
  const raw = range / 4 || 1
  const power = 10 ** Math.floor(Math.log10(raw))
  const unit = raw / power
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power
}

interface Props {
  points: SparkPoint[]
  targetPrice: number | null
  currentPrice: number | null
  currency: string
}

export default function StepChart({ points, targetPrice, currentPrice, currency }: Props) {
  const titleId = useId()
  // L'istante in cui si apre il pannello: basta per mettere il prezzo di oggi in fondo.
  const [now] = useState(() => Date.now())
  if (points.length < 2) return null

  // L'ultimo punto è il prezzo di oggi, anche se la lettura è di qualche ora fa.
  const series = currentPrice !== null
    ? [...points, { price: currentPrice, timestamp: Math.max(now, points[points.length - 1].timestamp) }]
    : points

  const prices = series.map((p) => p.price)
  const values = targetPrice !== null ? [...prices, targetPrice] : prices
  const rawMin = Math.min(...values)
  const rawMax = Math.max(...values)
  const step = niceStep(rawMax - rawMin)
  const lo = Math.floor(rawMin / step) * step
  const hi = Math.max(Math.ceil(rawMax / step) * step, lo + step)
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100)

  const t0 = series[0].timestamp
  const t1 = series[series.length - 1].timestamp
  const x = (t: number) => PAD_LEFT + ((t - t0) / Math.max(t1 - t0, 1)) * (W - PAD_LEFT - 4)
  const y = (p: number) => PAD_TOP + (1 - (p - lo) / (hi - lo)) * (H - PAD_TOP - PAD_BOTTOM)

  let d = `M${x(series[0].timestamp).toFixed(1)},${y(series[0].price).toFixed(1)}`
  for (let i = 1; i < series.length; i++) {
    d += ` H${x(series[i].timestamp).toFixed(1)} V${y(series[i].price).toFixed(1)}`
  }
  const end = series[series.length - 1]

  const dateFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' })
  const xTicks = [0, 0.5, 1].map((f) => t0 + f * (t1 - t0))

  const min = Math.min(...prices)
  const max = Math.max(...prices)

  return (
    <figure className="mt-6">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-label">
        <span className="font-medium">Ultimi 30 giorni</span>
        <span className="text-muted-foreground tabular-nums">min {currency} {min}, max {currency} {max}</span>
        {targetPrice !== null && (
          <span className="inline-flex w-full items-center gap-2 text-muted-foreground">
            <svg width="20" height="2" aria-hidden="true" className="shrink-0 overflow-visible">
              <line x1="0" x2="20" y1="1" y2="1" stroke="var(--text-3)" strokeDasharray="4 4" />
            </svg>
            Obiettivo {currency} {targetPrice}
          </span>
        )}
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-2 block h-auto w-full overflow-visible"
        role="img"
        aria-labelledby={titleId}
      >
        <title id={titleId}>
          {`Prezzo negli ultimi 30 giorni, da ${currency} ${series[0].price} a ${currency} ${end.price}${targetPrice !== null ? `, obiettivo ${currency} ${targetPrice}` : ''}`}
        </title>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD_LEFT} x2={W} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
            <text x={PAD_LEFT - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--text-3)" className="tabular-nums">
              {t}
            </text>
          </g>
        ))}
        {targetPrice !== null && (
          <line x1={PAD_LEFT} x2={W} y1={y(targetPrice)} y2={y(targetPrice)} stroke="var(--text-3)" strokeDasharray="4 4" />
        )}
        <path d={d} fill="none" stroke="var(--text)" strokeWidth={2} strokeLinejoin="round" />
        <circle cx={x(end.timestamp)} cy={y(end.price)} r={4} fill="var(--accent)" stroke="var(--card)" strokeWidth={2} />
        {xTicks.map((t, i) => (
          <text
            key={t}
            x={x(t)}
            y={H - 4}
            textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}
            fontSize={11}
            fill="var(--text-3)"
          >
            {dateFmt.format(t)}
          </text>
        ))}
      </svg>
    </figure>
  )
}
