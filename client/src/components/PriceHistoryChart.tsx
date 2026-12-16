import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { motion } from 'motion/react'
import { ChevronLeft, ChevronRight, TableProperties } from 'lucide-react'
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine, ReferenceDot,
} from 'recharts'
import type { PricePoint } from '../lib/types'
import { useTheme } from '../context/ThemeContext'
import { Button } from './ui/button'
import { cn } from '../lib/utils'
import { LOCALE } from '../lib/format'

/**
 * Lo storico prezzi, leggibile.
 *
 * Il grafico precedente disegnava l'intera serie in trecento pixel, con un
 * pallino su ogni punto: dopo qualche mese di controlli ogni due ore, il
 * risultato non era un grafico ma una siepe. Nessuna delle informazioni che
 * uno storico prezzi dovrebbe dare - quando è cambiato, di quanto, quanto è
 * durato - era ancora leggibile.
 *
 * Due difetti, uno di forma e uno più profondo.
 *
 * Il primo: l'asse X usava la data GIÀ FORMATTATA come stringa, quindi per
 * Recharts era una categoria. Due letture a cinque minuti di distanza
 * occupavano lo stesso spazio di due a una settimana, e la forma della curva
 * mentiva sui tempi. Qui l'asse è temporale davvero (`type="number"`,
 * `scale="time"`), così la distanza orizzontale è tempo.
 *
 * Il secondo: non c'era modo di guardare un pezzo. La finestra è ora uno stato
 * esplicito, che si sposta con i pulsanti, le frecce della tastiera, il
 * trascinamento e la rotella. L'ampiezza si sceglie dai preset.
 */

const DAY_MS = 24 * 60 * 60 * 1000

interface Preset {
  id: string
  label: string
  span: number | null
}

/** Le ampiezze che si scelgono davvero. `null` significa tutto lo storico. */
const PRESETS: Preset[] = [
  { id: '7d', label: '7 giorni', span: 7 * DAY_MS },
  { id: '30d', label: '30 giorni', span: 30 * DAY_MS },
  { id: '90d', label: '90 giorni', span: 90 * DAY_MS },
  { id: 'all', label: 'Tutto', span: null },
]

/**
 * Oltre questa densità i pallini smettono di essere marcatori e diventano
 * rumore - è quello che rendeva illeggibile il grafico precedente, che li
 * disegnava sempre.
 *
 * La soglia è tarata sul ritmo reale dei controlli: ogni due ore fanno 84
 * letture a settimana, e su una finestra di sette giorni i punti vanno visti.
 */
const DOTS_MAX_POINTS = 100

/** Quanto si sposta la finestra a ogni passo: mezza schermata, come uno scroll. */
const PAN_FRACTION = 0.5

/**
 * Colori del tema Cartellino: la serie è inchiostro nel chiaro e giallo nello
 * scuro, griglia e assi in grigio, la soglia obiettivo tratteggiata.
 * Recharts disegna attributi SVG, quindi servono valori reali e non var(--x).
 */
const PALETTE = {
  light: { surface: '#ffffff', series: '#1a1f2b', axis: '#646b78', grid: '#eceef1', text: '#1a1f2b', line: '#dfe1e6' },
  dark: { surface: '#191c22', series: '#ffd23f', axis: '#8a909c', grid: '#23272e', text: '#eef0f3', line: '#2b2f37' },
} as const

interface Window {
  start: number
  end: number
}

/**
 * Il formato dell'asse deve avere la risoluzione dell'INTERVALLO FRA I TICCHI,
 * non quella della finestra.
 *
 * Sembra la stessa cosa e non lo e': su sette giorni ci stanno una decina di
 * tacche, cioe' piu' di una al giorno, e un formato "giorno e mese" le rende
 * come «Sep 3, Sep 3, Sep 4» - etichette diverse che dicono la stessa cosa.
 * Le fasce qui sotto sono scelte perche' a ciascuna corrisponda un'etichetta
 * che cambia a ogni tacca.
 */
function makeTickFormatter(span: number) {
  const options: Intl.DateTimeFormatOptions = span <= 2 * DAY_MS
    ? { hour: '2-digit', minute: '2-digit' }
    : span <= 14 * DAY_MS
      ? { day: 'numeric', month: 'short', hour: '2-digit' }
      : span <= 400 * DAY_MS
        ? { day: 'numeric', month: 'short' }
        : { month: 'short', year: '2-digit' }

  const format = new Intl.DateTimeFormat(LOCALE, options)
  return (value: number) => format.format(new Date(value))
}

const fullDate = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
})

/** Il passo "tondo" più vicino: 1, 2, 2.5 o 5 per una potenza di dieci. */
function niceStep(raw: number): number {
  if (!(raw > 0)) return 1
  const power = 10 ** Math.floor(Math.log10(raw))
  const fraction = raw / power
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10
  return nice * power
}

/** Riporta una finestra dentro i limiti dei dati senza cambiarne l'ampiezza. */
function clampWindow({ start, end }: Window, bounds: Window): Window {
  const span = end - start
  const available = bounds.end - bounds.start

  if (span >= available) return { start: bounds.start, end: bounds.end }
  if (start < bounds.start) return { start: bounds.start, end: bounds.start + span }
  if (end > bounds.end) return { start: bounds.end - span, end: bounds.end }
  return { start, end }
}

interface Props {
  /** Ordinato per tempo. */
  history?: PricePoint[]
  currency?: string
  /** Il prezzo obiettivo dell'utente, disegnato come soglia. */
  targetPrice?: number | null
}

/** Quante variazioni mostra la tabella prima di dire "e altre N". */
const TABLE_MAX_ROWS = 50

export default function PriceHistoryChart({ history = [], currency = '', targetPrice = null }: Props) {
  const { resolved } = useTheme()
  const colors = PALETTE[resolved]
  const [presetId, setPresetId] = useState('30d')
  // La finestra esplicita esiste solo DOPO che il lettore l'ha spostata.
  // Finché è null, quella mostrata si ricava dal preset: è un valore derivato,
  // e tenerlo in stato sincronizzato da un effetto significherebbe due sorgenti
  // di verità per la stessa cosa, più un render in più a ogni cambio di dati.
  const [panned, setPanned] = useState<Window | null>(null)
  const frameRef = useRef<HTMLDivElement>(null)

  const bounds = useMemo<Window | null>(() => {
    if (history.length === 0) return null
    return { start: history[0].timestamp, end: history[history.length - 1].timestamp }
  }, [history])

  // Il preset fissa l'ampiezza e ancora la finestra alla fine: chi apre la
  // pagina vuole vedere gli ultimi prezzi, non i primi.
  const defaultWindow = useMemo<Window | null>(() => {
    if (!bounds) return null
    const span = PRESETS.find((preset) => preset.id === presetId)?.span
    if (!span || bounds.end - bounds.start <= span) return { start: bounds.start, end: bounds.end }
    return clampWindow({ start: bounds.end - span, end: bounds.end }, bounds)
  }, [presetId, bounds])

  // Il clamp si riapplica anche qui: i dati possono essere cambiati sotto una
  // finestra spostata, per esempio dopo un aggiornamento manuale del prezzo.
  const view = useMemo<Window | null>(() => {
    if (!bounds) return null
    return panned ? clampWindow(panned, bounds) : defaultWindow
  }, [panned, defaultWindow, bounds])

  const span = view ? view.end - view.start : 0

  const choosePreset = (id: string) => {
    setPresetId(id)
    setPanned(null)
  }

  const visible = useMemo(() => {
    if (!view) return []
    return history.filter((point) => point.timestamp >= view.start && point.timestamp <= view.end)
  }, [history, view])

  const atStart = !view || !bounds || view.start <= bounds.start
  const atEnd = !view || !bounds || view.end >= bounds.end
  const canPan = Boolean(bounds) && bounds !== null && span < bounds.end - bounds.start

  const pan = useCallback((direction: number) => {
    if (!bounds || !view) return
    const step = Math.max((view.end - view.start) * PAN_FRACTION, 1)
    setPanned(clampWindow({
      start: view.start + direction * step,
      end: view.end + direction * step,
    }, bounds))
  }, [bounds, view])

  /** Trascinamento e rotella: lo scorrimento che ci si aspetta da un grafico. */
  useEffect(() => {
    const node = frameRef.current
    if (!node || !canPan || !view || !bounds) return

    // Il listener è registrato a mano perché serve non passivo: senza
    // preventDefault la rotella orizzontale scorrerebbe anche la pagina.
    const onWheel = (event: WheelEvent) => {
      const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY)
      if (!horizontal && !event.shiftKey) return

      event.preventDefault()
      const delta = horizontal ? event.deltaX : event.deltaY
      const step = (view.end - view.start) * (delta / node.clientWidth)
      setPanned(clampWindow({ start: view.start + step, end: view.end + step }, bounds))
    }

    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [canPan, view, bounds])

  const dragRef = useRef<{ x: number; start: number; end: number } | null>(null)

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!canPan || !view) return
    dragRef.current = { x: event.clientX, start: view.start, end: view.end }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || !bounds || !frameRef.current) return

    // Si trascina il contenuto, non la finestra: spostando il dito a destra si
    // va indietro nel tempo, come su una mappa.
    const ratio = (event.clientX - drag.x) / frameRef.current.clientWidth
    const step = (drag.end - drag.start) * ratio
    setPanned(clampWindow({ start: drag.start - step, end: drag.end - step }, bounds))
  }

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!canPan || !bounds) return
    if (event.key === 'ArrowLeft') { event.preventDefault(); pan(-1) }
    if (event.key === 'ArrowRight') { event.preventDefault(); pan(1) }
    if (event.key === 'Home') { event.preventDefault(); setPanned(clampWindow({ start: bounds.start, end: bounds.start + span }, bounds)) }
    if (event.key === 'End') { event.preventDefault(); setPanned(clampWindow({ start: bounds.end - span, end: bounds.end }, bounds)) }
  }

  const tickFormatter = useMemo(() => makeTickFormatter(span), [span])

  const stats = useMemo(() => {
    if (visible.length === 0) return null
    const prices = visible.map((p) => p.price)
    const min = Math.min(...prices)
    // Il primo punto al minimo: è lì che si etichetta "minimo", una volta sola.
    const minPoint = visible.find((p) => p.price === min) ?? visible[0]
    return { min, max: Math.max(...prices), count: visible.length, minPoint }
  }, [visible])

  /**
   * La soglia obiettivo entra nella scala solo se è vicina ai dati.
   *
   * Un obiettivo a 50 su una serie fra 120 e 130 trascinerebbe l'asse fino a
   * 50 e appiattirebbe la curva: in quel caso la soglia resta fuori, e la
   * distanza si legge nel riepilogo sopra il grafico.
   */
  const targetInView = useMemo(() => {
    if (targetPrice === null || !stats) return false
    const range = Math.max(stats.max - stats.min, stats.max * 0.05)
    return targetPrice >= stats.min - range && targetPrice <= stats.max + range
  }, [targetPrice, stats])

  /**
   * Le variazioni, per la vista tabella: solo le letture in cui il prezzo è
   * cambiato. Trecento righe identiche non sono un'alternativa accessibile al
   * grafico, sono un muro.
   */
  const changes = useMemo(() => {
    const rows: { timestamp: number; price: number; delta: number | null }[] = []
    let previous: number | null = null
    for (const point of visible) {
      if (previous === null || point.price !== previous) {
        rows.push({ timestamp: point.timestamp, price: point.price, delta: previous === null ? null : point.price - previous })
      }
      previous = point.price
    }
    return rows.reverse() // le più recenti prima
  }, [visible])

  const [showTable, setShowTable] = useState(false)

  /**
   * L'asse verticale si stringe sui dati della finestra.
   *
   * Con `domain={['auto', 'auto']}` Recharts arrotondava fino a zero, e una
   * serie che oscilla fra 89 e 130 finiva schiacciata nel decimo inferiore del
   * grafico: tecnicamente corretta, praticamente una riga piatta. Un margine
   * del 5% sopra e sotto tiene la curva staccata dai bordi senza inventare
   * spazio vuoto.
   */
  const { priceDomain, priceTicks } = useMemo(() => {
    if (!stats) return { priceDomain: ['auto', 'auto'] as [number | string, number | string], priceTicks: undefined }
    const low = targetInView && targetPrice !== null ? Math.min(stats.min, targetPrice) : stats.min
    const high = targetInView && targetPrice !== null ? Math.max(stats.max, targetPrice) : stats.max
    const padding = Math.max((high - low) * 0.08, 1)
    // Tacche "tonde" (1, 2, 5 × 10^n): 350, 375, 400 si leggono, 344, 369, 394 no.
    const step = niceStep((high - low + padding * 2) / 4)
    const start = Math.max(Math.floor((low - padding) / step) * step, 0)
    const end = Math.ceil((high + padding) / step) * step
    const ticks: number[] = []
    for (let t = start; t <= end + step / 2; t += step) ticks.push(Number(t.toFixed(6)))
    return { priceDomain: [start, end] as [number | string, number | string], priceTicks: ticks }
  }, [stats, targetInView, targetPrice])

  if (history.length === 0) {
    return (
      <div className="flex h-[300px] items-center justify-center rounded-[8px] bg-soft text-muted-foreground">
        Nessuno storico prezzi, per ora.
      </div>
    )
  }

  const showDots = visible.length <= DOTS_MAX_POINTS

  return (
    <div>
      {/* I controlli stanno sopra il grafico, in una riga sola. */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-[8px] border border-border bg-soft p-1" role="group" aria-label="Intervallo">
          {PRESETS.map((preset) => {
            const active = presetId === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => choosePreset(preset.id)}
                aria-pressed={active}
                className={cn(
                  'pressable relative cursor-pointer rounded-[5px] px-3 py-1.5 text-label font-medium transition-colors duration-150',
                  active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {active && (
                  <motion.span
                    layoutId="chart-preset"
                    className="absolute inset-0 rounded-[5px] border border-border bg-card shadow-card"
                    transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                  />
                )}
                <span className="relative">{preset.label}</span>
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="icon"
            onClick={() => pan(-1)}
            disabled={!canPan || atStart}
            aria-label="Periodo precedente"
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={() => pan(1)}
            disabled={!canPan || atEnd}
            aria-label="Periodo successivo"
          >
            <ChevronRight size={18} aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Che cosa si sta guardando: senza, una finestra scorrevole disorienta. */}
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-label">
        <span className="text-muted-foreground tabular-nums">
          {view ? `${fullDate.format(new Date(view.start))} – ${fullDate.format(new Date(view.end))}` : ''}
        </span>
        {stats && (
          <span className="text-subtle tabular-nums">
            {stats.count} letture · min {currency} {stats.min.toFixed(2)} · max {currency} {stats.max.toFixed(2)}
            {targetPrice !== null && !targetInView && ` · obiettivo ${currency} ${targetPrice.toFixed(2)}`}
          </span>
        )}
      </div>

      <div
        ref={frameRef}
        tabIndex={0}
        role="group"
        aria-label="Grafico dello storico prezzi. Frecce sinistra e destra per scorrere."
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={cn(
          'h-[300px] w-full touch-pan-y rounded-[8px] outline-none select-none focus-visible:ring-2 focus-visible:ring-accent',
          canPan && 'cursor-grab active:cursor-grabbing',
        )}
      >
        {visible.length === 0 || !view ? (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            Nessuna lettura in questo periodo.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={visible} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
              <CartesianGrid stroke={colors.grid} strokeWidth={1} vertical={false} />
              <XAxis
                dataKey="timestamp"
                type="number"
                scale="time"
                domain={[view.start, view.end]}
                allowDataOverflow
                tickFormatter={tickFormatter}
                stroke={colors.line}
                tick={{ fill: colors.axis, fontSize: 13 }}
                tickMargin={10}
                minTickGap={72}
              />
              <YAxis
                stroke={colors.line}
                tick={{ fill: colors.axis, fontSize: 13 }}
                width={56}
                domain={priceDomain}
                ticks={priceTicks}
                interval={0}
                // Solo il numero: la valuta e' gia' scritta sopra il grafico e
                // nel tooltip. Ripeterla su ogni tacca allarga l'asse, manda a
                // capo l'etichetta e non aggiunge nulla - l'unita' di una scala
                // si dichiara una volta.
                tickFormatter={(value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2))}
              />
              <Tooltip
                cursor={{ stroke: colors.axis, strokeWidth: 1 }}
                labelFormatter={(value) => fullDate.format(new Date(Number(value)))}
                formatter={(value) => [`${currency} ${Number(value).toFixed(2)}`, 'Prezzo']}
                contentStyle={{
                  backgroundColor: colors.surface,
                  border: `1px solid ${colors.line}`,
                  borderRadius: 10,
                  color: colors.text,
                  fontFamily: 'var(--font)',
                  boxShadow: '0 4px 20px rgba(0,0,0,.075)',
                }}
                labelStyle={{ color: colors.axis, fontSize: 13, marginBottom: 4 }}
                itemStyle={{ color: colors.text, fontWeight: 600, fontSize: 16 }}
              />
              {targetInView && targetPrice !== null && (
                // Tratteggiata di proposito: è una soglia, non un dato.
                <ReferenceLine
                  y={targetPrice}
                  stroke={colors.axis}
                  strokeDasharray="4 4"
                  strokeWidth={1}
                  ifOverflow="extendDomain"
                  label={{ value: `Obiettivo ${currency} ${targetPrice.toFixed(2)}`, position: 'insideTopLeft', fill: colors.axis, fontSize: 12 }}
                />
              )}
              {stats && stats.max > stats.min && (
                <ReferenceDot
                  x={stats.minPoint.timestamp}
                  y={stats.min}
                  r={0}
                  // Sotto la linea, ancorata verso l'interno del grafico: un punto
                  // al bordo sinistro non deve mandare l'etichetta sopra l'asse.
                  label={({ viewBox }: { viewBox?: { x?: number; y?: number } }) => {
                    const leftHalf = stats.minPoint.timestamp - view.start < span / 2
                    return (
                      <text
                        x={(viewBox?.x ?? 0) + (leftHalf ? 6 : -6)}
                        y={(viewBox?.y ?? 0) + 18}
                        textAnchor={leftHalf ? 'start' : 'end'}
                        fill={colors.text}
                        fontSize={12}
                      >
                        {`min ${stats.min.toFixed(2)}`}
                      </text>
                    )
                  }}
                />
              )}
              <Line
                // A gradini: fra due letture il prezzo resta quello. La curva
                // "monotone" di prima inventava prezzi intermedi e, ai cambi
                // bruschi, li anticipava come se il calo fosse graduale.
                type="stepAfter"
                dataKey="price"
                stroke={colors.series}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                isAnimationActive={false}
                dot={showDots ? { r: 3.5, fill: colors.series, stroke: colors.surface, strokeWidth: 2 } : false}
                activeDot={{ r: 6, fill: colors.series, stroke: colors.surface, strokeWidth: 2 }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-label text-subtle">
          {canPan ? 'Trascina il grafico per scorrere, o usa le frecce della tastiera dopo averlo selezionato.' : '\u00a0'}
        </p>
        {changes.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setShowTable((v) => !v)} aria-expanded={showTable} aria-controls="price-changes-table">
            <TableProperties size={15} aria-hidden="true" />
            {showTable ? 'Nascondi tabella' : 'Mostra come tabella'}
          </Button>
        )}
      </div>

      {/* L'alternativa al grafico: ogni valore leggibile senza passare il mouse. */}
      {showTable && (
        <div id="price-changes-table" className="mt-3 max-h-80 overflow-auto rounded-[8px] border border-border">
          <table className="w-full text-left text-label tabular-nums">
            <caption className="sr-only">Variazioni di prezzo nel periodo mostrato, dalla più recente</caption>
            <thead className="sticky top-0 bg-soft text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Data</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Prezzo</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Variazione</th>
              </tr>
            </thead>
            <tbody>
              {changes.slice(0, TABLE_MAX_ROWS).map((row) => (
                <tr key={row.timestamp} className="border-t border-border">
                  <td className="px-3 py-2 text-muted-foreground">{fullDate.format(new Date(row.timestamp))}</td>
                  <td className="px-3 py-2 text-right text-foreground">{currency} {row.price.toFixed(2)}</td>
                  <td className={cn('px-3 py-2 text-right', row.delta === null ? 'text-subtle' : row.delta < 0 ? 'text-good' : 'text-bad')}>
                    {row.delta === null ? 'prima lettura' : `${row.delta < 0 ? '−' : '+'}${Math.abs(row.delta).toFixed(2)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {changes.length > TABLE_MAX_ROWS && (
            <p className="border-t border-border px-3 py-2 text-label text-subtle">
              E altre {changes.length - TABLE_MAX_ROWS} variazioni: restringi il periodo per vederle.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
