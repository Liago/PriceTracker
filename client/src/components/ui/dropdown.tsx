import type { ReactNode } from 'react'
import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from '@headlessui/react'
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
 * Il comportamento è il Listbox di Headless UI: ruoli ARIA, tastiera
 * (frecce, Home/Fine, Invio, Esc, ricerca per lettere), clic fuori,
 * posizionamento che non esce dallo schermo. Qui c'è solo l'aspetto.
 */
export function Dropdown<T extends string>({ label, value, options, onChange, icon, className }: Props<T>) {
  const current = options.find((o) => o.value === value) ?? options[0]

  return (
    <Listbox value={value} onChange={onChange}>
      <div className={cn('relative', className)}>
        <ListboxButton
          aria-label={label}
          className={cn(
            'group flex h-11 w-full cursor-pointer items-center gap-2 rounded-[8px] border border-border bg-card px-3 text-left text-body text-foreground',
            'transition-[border-color,box-shadow] duration-150 ease-out',
            'data-[hover]:border-[var(--text-3)] focus:outline-none',
            'data-[focus]:border-accent data-[focus]:ring-3 data-[focus]:ring-[color-mix(in_srgb,var(--accent)_22%,transparent)]',
            'data-[open]:border-accent data-[open]:ring-3 data-[open]:ring-[color-mix(in_srgb,var(--accent)_22%,transparent)]',
          )}
        >
          {icon && <span className="shrink-0 text-subtle">{icon}</span>}
          <span className="min-w-0 flex-1 truncate">{current?.label}</span>
          <ChevronDown
            size={16}
            aria-hidden="true"
            className="shrink-0 text-subtle transition-transform duration-150 ease-out group-data-[open]:rotate-180"
          />
        </ListboxButton>

        <ListboxOptions
          anchor={{ to: 'bottom start', gap: 6 }}
          transition
          className={cn(
            'z-50 max-h-72 w-[var(--button-width)] min-w-max overflow-y-auto rounded-[8px] border border-border bg-card p-1',
            'text-body text-foreground shadow-[0_12px_32px_-12px_color-mix(in_srgb,var(--ink)_35%,transparent)] focus:outline-none',
            // Entrata breve, dall'alto; chi chiede meno movimento ha solo la dissolvenza.
            'origin-top transition duration-150 ease-out data-[closed]:-translate-y-1 data-[closed]:scale-[0.98] data-[closed]:opacity-0',
            'motion-reduce:data-[closed]:translate-y-0 motion-reduce:data-[closed]:scale-100',
          )}
        >
          {options.map((option) => (
            <ListboxOption
              key={option.value}
              value={option.value}
              className={cn(
                'group flex h-10 cursor-pointer items-center gap-2 rounded-[5px] px-2.5 whitespace-nowrap select-none',
                'data-[focus]:bg-soft data-[selected]:font-semibold',
              )}
            >
              <Check size={16} aria-hidden="true" className="invisible shrink-0 group-data-[selected]:visible" />
              {option.label}
            </ListboxOption>
          ))}
        </ListboxOptions>
      </div>
    </Listbox>
  )
}
