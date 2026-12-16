import { cn } from '../lib/utils'

/**
 * Il marchio di PriceTracker: un cartellino del prezzo con dentro la linea a
 * gradini dello storico, la stessa forma del grafico e delle sparkline.
 *
 * Nel chiaro il cartellino è inchiostro e la linea è gialla; nello scuro si
 * invertono, così il marchio resta un oggetto pieno su qualsiasi fondo.
 * Il foro del cartellino è il colore della pagina, non bianco fisso.
 */
export default function BrandMark({ className, size = 32 }: { className?: string; size?: number }) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={cn('shrink-0', className)}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2.6 16 9.4 7.2A2 2 0 0 1 11 6.4h16.6a2 2 0 0 1 2 2v15.2a2 2 0 0 1-2 2H11a2 2 0 0 1-1.6-.8L2.6 16Z"
        fill="var(--mark-tag)"
      />
      <circle cx="9.6" cy="16" r="2.1" fill="var(--bg)" />
      <path
        d="M14.5 11.5h4v4.5h4v4.5h3.5"
        fill="none"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="var(--mark-line)"
      />
    </svg>
  )
}
