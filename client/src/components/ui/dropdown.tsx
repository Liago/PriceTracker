import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface DropdownOption<T extends string> {
  value: T
  label: string
}

interface Props<T extends string> {
  /** Il nome per chi usa uno screen reader: il bottone mostra solo il valore. */
  label: string
  value: T
  options: DropdownOption<T>[]
  onChange: (value: T) => void
  icon?: ReactNode
  className?: string
}

/**
 * Il menu a tendina dell'app, al posto del <select> nativo: aperto ha la
 * stessa grafica di quando è chiuso (bordo, raggio, carattere, superficie),
 * invece del pannello di sistema che cambia da un sistema all'altro.
 *
 * Segue il pattern "select-only combobox" delle ARIA APG: il fuoco resta sul
 * bottone, l'opzione attiva è indicata con aria-activedescendant.
 * Tastiera: frecce, Home/Fine, Invio o spazio per scegliere, Esc per
 * chiudere, una lettera per saltare alla prima opzione che inizia così.
 */
export function Dropdown<T extends string>({ label, value, options, onChange, icon, className }: Props<T>) {
  const id = useId()
  const listId = `${id}-list`
  const [open, setOpen] = useState(false)
  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value))
  const [active, setActive] = useState(selectedIndex)
  const rootRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  const openList = () => {
    setActive(selectedIndex)
    setOpen(true)
  }

  const choose = (index: number) => {
    const option = options[index]
    if (option) onChange(option.value)
    setOpen(false)
  }

  // Un clic fuori chiude il menu senza cambiare la scelta.
  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [open])

  // L'opzione attiva resta visibile quando l'elenco scorre.
  useEffect(() => {
    if (!open) return
    const item = listRef.current?.children[active] as HTMLElement | undefined
    item?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = options.length - 1
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
        event.preventDefault()
        openList()
      }
      return
    }
    switch (event.key) {
      case 'ArrowDown': event.preventDefault(); setActive((i) => Math.min(last, i + 1)); break
      case 'ArrowUp': event.preventDefault(); setActive((i) => Math.max(0, i - 1)); break
      case 'Home': event.preventDefault(); setActive(0); break
      case 'End': event.preventDefault(); setActive(last); break
      case 'Enter':
      case ' ': event.preventDefault(); choose(active); break
      case 'Escape': event.preventDefault(); setOpen(false); break
      case 'Tab': setOpen(false); break
      default:
        if (event.key.length === 1) {
          const letter = event.key.toLowerCase()
          const from = active + 1
          const order = [...options.slice(from), ...options.slice(0, from)]
          const hit = order.find((o) => o.label.toLowerCase().startsWith(letter))
          if (hit) setActive(options.indexOf(hit))
        }
    }
  }

  const current = options[selectedIndex]

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <button
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${id}-opt-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        className={cn(
          'flex h-11 w-full cursor-pointer items-center gap-2 rounded-[8px] border bg-card px-3 text-left text-body text-foreground',
          'transition-[border-color,box-shadow] duration-150 ease-out',
          'focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-[color-mix(in_srgb,var(--accent)_22%,transparent)] focus-visible:outline-none',
          open ? 'border-accent ring-3 ring-[color-mix(in_srgb,var(--accent)_22%,transparent)]' : 'border-border hover:border-[var(--text-3)]',
        )}
      >
        {icon && <span className="shrink-0 text-subtle">{icon}</span>}
        <span className="min-w-0 flex-1 truncate">{current?.label}</span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={cn('shrink-0 text-subtle transition-transform duration-150 ease-out', open && 'rotate-180')}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={label}
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: [0.23, 1, 0.32, 1] }}
            className={cn(
              'absolute top-[calc(100%+6px)] left-0 z-50 max-h-72 min-w-full origin-top overflow-y-auto',
              'rounded-[8px] border border-border bg-card p-1 text-body text-foreground shadow-[0_12px_32px_-12px_color-mix(in_srgb,var(--ink)_35%,transparent)]',
            )}
          >
            {options.map((option, index) => {
              const selected = option.value === value
              return (
                <li
                  key={option.value}
                  id={`${id}-opt-${index}`}
                  role="option"
                  aria-selected={selected}
                  // Il fuoco resta sul bottone: il clic non deve portarlo via.
                  onPointerDown={(event) => event.preventDefault()}
                  onPointerMove={() => setActive(index)}
                  onClick={() => choose(index)}
                  className={cn(
                    'flex h-10 cursor-pointer items-center gap-2 rounded-[5px] px-2.5 whitespace-nowrap',
                    index === active && 'bg-soft',
                    selected && 'font-semibold',
                  )}
                >
                  <Check size={16} aria-hidden="true" className={cn('shrink-0', selected ? 'text-foreground' : 'invisible')} />
                  {option.label}
                </li>
              )
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}
