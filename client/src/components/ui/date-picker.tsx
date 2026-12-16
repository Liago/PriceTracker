import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react'
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Il selettore di data dell'app, al posto di <input type="date">: il
 * calendario nativo cambia da un browser all'altro, parla inglese su metà
 * dei sistemi e non segue il tema.
 *
 * L'apertura, la chiusura (Esc, clic fuori), il ritorno del fuoco e il
 * posizionamento sono il Popover di Headless UI, che non ha un calendario:
 * la griglia è qui, con la tastiera dei calendari ARIA (frecce, Pag su e
 * Pag giù per il mese, Home e Fine per la settimana, Invio per scegliere).
 *
 * Il valore è la stessa stringa di <input type="date">, `AAAA-MM-GG`, o ''
 * per nessuna data, così chi lo usa salva esattamente quello che salvava.
 */

interface Props {
  id?: string
  value: string
  onChange: (value: string) => void
  /** Prima data sceglibile, `AAAA-MM-GG`. */
  min?: string
  placeholder?: string
  className?: string
}

const LOCALE = 'it-IT'
const WEEKDAYS = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom']

/* Le date si trattano come giorni di calendario, mai come istanti: si
   costruiscono in ora locale a mezzogiorno, così nessun fuso le sposta.
   Di un timestamp conta solo il giorno scritto, non l'istante. */
function parse(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : null
}

function toValue(date: Date): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${mm}-${dd}`
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12)
}

/** Stesso giorno del mese successivo o precedente, o l'ultimo se non c'è (31 → 30). */
function addMonths(date: Date, months: number): Date {
  const last = new Date(date.getFullYear(), date.getMonth() + months + 1, 0, 12).getDate()
  return new Date(date.getFullYear(), date.getMonth() + months, Math.min(date.getDate(), last), 12)
}

function today(): Date {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12)
}

/** Sei settimane che partono dal lunedì prima del primo del mese. */
function monthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1, 12)
  const offset = (first.getDay() + 6) % 7
  const start = addDays(first, -offset)
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

const longDate = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' })
const fieldDate = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric' })
const monthTitle = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' })

export function DatePicker({ id, value, onChange, min, placeholder = 'Nessuna data', className }: Props) {
  const selected = parse(value)

  return (
    <Popover className={cn('relative', className)}>
      <PopoverButton
        id={id}
        aria-label={selected ? undefined : placeholder}
        className={cn(
          'group flex h-11 w-full cursor-pointer items-center gap-2 rounded-[8px] border border-border bg-card px-3 text-left text-body text-foreground',
          'transition-[border-color,box-shadow] duration-150 ease-out',
          'data-[hover]:border-[var(--text-3)] focus:outline-none',
          'data-[focus]:border-accent data-[focus]:ring-3 data-[focus]:ring-[color-mix(in_srgb,var(--accent)_22%,transparent)]',
          'data-[open]:border-accent data-[open]:ring-3 data-[open]:ring-[color-mix(in_srgb,var(--accent)_22%,transparent)]',
        )}
      >
        <Calendar size={16} aria-hidden="true" className="shrink-0 text-subtle" />
        <span className={cn('min-w-0 flex-1 truncate tabular-nums', !selected && 'text-subtle')}>
          {selected ? fieldDate.format(selected) : placeholder}
        </span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className="shrink-0 text-subtle transition-transform duration-150 ease-out group-data-[open]:rotate-180"
        />
      </PopoverButton>

      <PopoverPanel
        anchor={{ to: 'bottom start', gap: 6 }}
        transition
        className={cn(
          'z-50 w-[19rem] rounded-[8px] border border-border bg-card p-3 text-foreground',
          'shadow-[0_12px_32px_-12px_color-mix(in_srgb,var(--ink)_35%,transparent)] focus:outline-none',
          'origin-top transition duration-150 ease-out data-[closed]:-translate-y-1 data-[closed]:scale-[0.98] data-[closed]:opacity-0',
          'motion-reduce:data-[closed]:translate-y-0 motion-reduce:data-[closed]:scale-100',
        )}
      >
        {({ close }) => (
          <CalendarGrid
            selected={selected}
            min={min ? parse(min) : null}
            onPick={(date) => {
              onChange(date ? toValue(date) : '')
              close()
            }}
          />
        )}
      </PopoverPanel>
    </Popover>
  )
}

/**
 * Il calendario vive solo mentre il pannello è aperto: a ogni apertura
 * riparte dalla data scelta, o da oggi.
 */
function CalendarGrid({
  selected,
  min,
  onPick,
}: {
  selected: Date | null
  min: Date | null
  onPick: (date: Date | null) => void
}) {
  const [now] = useState(today)
  const [cursor, setCursor] = useState<Date>(() => selected ?? (min && min > now ? min : now))
  const grid = useMemo(() => monthGrid(cursor), [cursor])
  const gridRef = useRef<HTMLTableElement>(null)
  // Il fuoco va sul giorno attivo all'apertura e dopo ogni tasto; con le frecce del mese resta sul bottone.
  const focusDay = useRef(true)

  const selectedValue = selected ? toValue(selected) : ''
  const cursorValue = toValue(cursor)
  const todayValue = toValue(now)
  const minValue = min ? toValue(min) : ''
  const isDisabled = (date: Date) => minValue !== '' && toValue(date) < minValue

  useEffect(() => {
    if (!focusDay.current) return
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${cursorValue}"]`)?.focus()
  }, [cursorValue])

  function move(next: Date, focus = true) {
    focusDay.current = focus
    setCursor(next)
  }

  function onKeyDown(e: KeyboardEvent<HTMLTableElement>) {
    const steps: Record<string, () => Date> = {
      ArrowLeft: () => addDays(cursor, -1),
      ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7),
      ArrowDown: () => addDays(cursor, 7),
      PageUp: () => addMonths(cursor, e.shiftKey ? -12 : -1),
      PageDown: () => addMonths(cursor, e.shiftKey ? 12 : 1),
      Home: () => addDays(cursor, -((cursor.getDay() + 6) % 7)),
      End: () => addDays(cursor, 6 - ((cursor.getDay() + 6) % 7)),
    }
    const step = steps[e.key]
    if (!step) return
    e.preventDefault()
    move(step())
  }

  const navButton =
    'grid size-9 cursor-pointer place-items-center rounded-[5px] text-muted-foreground transition-colors duration-150 ' +
    'hover:bg-soft hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent'

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <button type="button" className={navButton} onClick={() => move(addMonths(cursor, -1), false)} aria-label="Mese precedente">
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <p className="text-body font-semibold first-letter:uppercase" aria-live="polite">
          {monthTitle.format(cursor)}
        </p>
        <button type="button" className={navButton} onClick={() => move(addMonths(cursor, 1), false)} aria-label="Mese successivo">
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>

      <table ref={gridRef} role="grid" aria-label={monthTitle.format(cursor)} className="w-full border-collapse" onKeyDown={onKeyDown}>
        <thead>
          <tr>
            {WEEKDAYS.map((day) => (
              <th key={day} scope="col" className="h-8 text-center text-label font-medium text-subtle">
                {day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 6 }, (_, week) => (
            <tr key={week}>
              {grid.slice(week * 7, week * 7 + 7).map((date) => {
                const day = toValue(date)
                const outside = date.getMonth() !== cursor.getMonth()
                const isSelected = day === selectedValue
                const isToday = day === todayValue
                const disabled = isDisabled(date)
                return (
                  <td key={day} className="p-0.5 text-center">
                    <button
                      type="button"
                      data-day={day}
                      tabIndex={day === cursorValue ? 0 : -1}
                      disabled={disabled}
                      aria-pressed={isSelected}
                      aria-current={isToday ? 'date' : undefined}
                      aria-label={longDate.format(date)}
                      onClick={() => onPick(date)}
                      className={cn(
                        'relative mx-auto grid size-9 cursor-pointer place-items-center rounded-[5px] text-body tabular-nums',
                        'transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent',
                        outside ? 'text-subtle' : 'text-foreground',
                        !isSelected && 'hover:bg-soft',
                        isSelected && 'bg-foreground font-semibold text-background',
                        isToday && !isSelected && 'font-semibold',
                        disabled && 'cursor-not-allowed opacity-35 hover:bg-transparent',
                      )}
                    >
                      {date.getDate()}
                      {isToday && (
                        <span
                          aria-hidden="true"
                          className={cn('absolute bottom-1 h-0.5 w-3 rounded-full', isSelected ? 'bg-background' : 'bg-foreground')}
                        />
                      )}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
        <button
          type="button"
          onClick={() => onPick(null)}
          disabled={!selected}
          className="h-9 cursor-pointer rounded-[5px] px-2.5 text-label font-medium text-muted-foreground transition-colors duration-150 hover:bg-soft hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
        >
          Nessuna data
        </button>
        <button
          type="button"
          onClick={() => onPick(now)}
          disabled={isDisabled(now)}
          className="h-9 cursor-pointer rounded-[5px] px-2.5 text-label font-medium text-foreground transition-colors duration-150 hover:bg-soft disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
        >
          Oggi
        </button>
      </div>
    </div>
  )
}
