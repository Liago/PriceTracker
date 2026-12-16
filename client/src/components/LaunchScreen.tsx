import './launch.css'

/**
 * La schermata di avvio, mentre Supabase recupera la sessione: il cartellino
 * del marchio con la sua linea a gradini che si disegna e ricomincia.
 * Annuncia il caricamento a chi usa un lettore di schermo.
 */
export default function LaunchScreen() {
  return (
    <div className="launch" role="status" aria-live="polite">
      <div className="launch-inner">
        <svg viewBox="0 0 32 32" className="launch-mark" aria-hidden="true" focusable="false">
          <path
            d="M2.6 16 9.4 7.2A2 2 0 0 1 11 6.4h16.6a2 2 0 0 1 2 2v15.2a2 2 0 0 1-2 2H11a2 2 0 0 1-1.6-.8L2.6 16Z"
            fill="var(--mark-tag)"
          />
          <circle cx="9.6" cy="16" r="2.1" fill="var(--bg)" />
          <path
            className="launch-line"
            d="M14.5 11.5h4v4.5h4v4.5h3.5"
            pathLength={1}
            fill="none"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            stroke="var(--mark-line)"
          />
        </svg>
        <span className="wordmark text-heading">PriceTracker</span>
        <span className="sr-only">Caricamento in corso</span>
      </div>
    </div>
  )
}
