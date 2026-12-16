import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import ThemeToggle from '../components/ThemeToggle'
import { useTheme } from '../context/ThemeContext'
import dashLight from '../assets/landing/dash-light.webp'
import dashDark from '../assets/landing/dash-dark.webp'
import chartLight from '../assets/landing/chart-light.webp'
import chartDark from '../assets/landing/chart-dark.webp'
import notifLight from '../assets/landing/notif-light.webp'
import notifDark from '../assets/landing/notif-dark.webp'
import './landing.css'

/**
 * I negozi preconfigurati, come li ha seminati la migrazione 001. Dalla 008 il
 * motore accetta anche gli altri: l'elenco dice dove funziona già, non dove si
 * ferma.
 */
const NEGOZI: { nome: string; domini: string[] }[] = [
  { nome: 'Amazon', domini: ['amazon.it', 'amazon.com', 'amazon.co.uk', 'amazon.de', 'amazon.fr', 'amazon.es'] },
  { nome: 'Swappie', domini: ['swappie.com'] },
  { nome: 'Refurbed', domini: ['refurbed.it'] },
]

interface Shot {
  light: string
  dark: string
  width: number
  height: number
  alt: string
}

const SHOTS = {
  dashboard: {
    light: dashLight,
    dark: dashDark,
    width: 2240,
    height: 1560,
    alt: "L’elenco dei prodotti seguiti: per ognuno il negozio, il prezzo attuale, l’obiettivo e l'andamento degli ultimi 30 giorni.",
  },
  storico: {
    light: chartLight,
    dark: chartDark,
    width: 2240,
    height: 1084,
    alt: 'Il grafico dello storico prezzi di un prodotto: una linea a gradini che scende sotto la soglia tratteggiata del prezzo obiettivo.',
  },
  avvisi: {
    light: notifLight,
    dark: notifDark,
    width: 1576,
    height: 940,
    alt: 'La pagina delle notifiche: due cali di prezzo da leggere e un aumento, ciascuno con il prezzo di prima e quello nuovo.',
  },
} satisfies Record<string, Shot>

/** Una cattura dell’app vera, nella versione chiara o scura secondo il tema. */
function Screenshot({ shot, priority = false, children }: { shot: Shot; priority?: boolean; children?: ReactNode }) {
  const { resolved } = useTheme()
  return (
    <div className="lp-shot-wrap">
      <figure className="lp-shot" data-slot="screenshot" data-kind="product">
        <img
          src={resolved === 'dark' ? shot.dark : shot.light}
          width={shot.width}
          height={shot.height}
          alt={shot.alt}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          decoding="async"
        />
      </figure>
      {children}
    </div>
  )
}

/** La linea a gradini del marchio, da sola: apre la fascia di come funziona. */
function StepLine() {
  return (
    <svg className="lp-steps-mark" viewBox="0 0 112 40" aria-hidden="true" focusable="false">
      <path
        d="M4 6h30v14h30v14h44"
        fill="none"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function Azioni({ compact = false }: { compact?: boolean }) {
  const size = compact ? ' lp-btn-sm' : ''
  return (
    <>
      <Link to="/signup" className={`lp-btn lp-btn-main${size}`}>Crea un account</Link>
      <Link to="/login" className={`lp-btn lp-btn-quiet${size}`}>Accedi</Link>
    </>
  )
}

/**
 * La pagina pubblica: la vede chi apre PriceTracker senza essere entrato.
 * Mostra il prodotto vero (catture con dati di prova) e i negozi già pronti;
 * nessun numero inventato.
 */
export default function Landing() {
  return (
    <div className="lp">
      <header className="lp-wrap lp-nav">
        <Link to="/" className="lp-brand" aria-label="PriceTracker, pagina iniziale">
          <BrandMark size={34} />
          <span className="wordmark text-heading">PriceTracker</span>
        </Link>
        <nav className="lp-nav-actions" aria-label="Account">
          <ThemeToggle />
          <Link to="/login" className="lp-btn lp-btn-quiet lp-btn-sm">Accedi</Link>
          <Link to="/signup" className="lp-btn lp-btn-main lp-btn-sm">Crea un account</Link>
        </nav>
      </header>

      <main>
        <section className="lp-wrap lp-hero" aria-labelledby="lp-title">
          <div>
            <h1 id="lp-title" className="lp-display">Ti avvisa quando il prezzo scende</h1>
            <p className="lp-lead">Incolla il link, fissa l’obiettivo: ti scriviamo quando il prezzo ci arriva.</p>
            <div className="lp-actions">
              <Azioni />
            </div>
          </div>
          <Screenshot shot={SHOTS.dashboard} priority>
            <p className="lp-tag" aria-hidden="true">
              Sotto l’obiettivo
              <span className="figure lp-tag-figure"><span className="figure-unit">€</span>279.9</span>
            </p>
          </Screenshot>
        </section>

        <section className="lp-section" aria-labelledby="lp-storico">
          <div className="lp-wrap lp-split">
            <div>
              <h2 id="lp-storico" className="lp-h2">Lo storico, gradino per gradino</h2>
              <p className="lp-p">
                Ogni lettura del prezzo resta nel grafico, con il tuo obiettivo tratteggiato e il minimo segnato.
              </p>
            </div>
            <Screenshot shot={SHOTS.storico} />
          </div>
        </section>

        <section className="lp-band lp-section" aria-labelledby="lp-come">
          <div className="lp-wrap">
            <h2 id="lp-come" className="sr-only">Come funziona</h2>
            <StepLine />
            <ol className="lp-steps">
              <li>Incolla il link del prodotto.</li>
              <li>Scegli il prezzo che aspetti.</li>
              <li>Leggi l’email quando ci arriva.</li>
            </ol>
            <p className="lp-steps-note">
              I controlli partono da soli, a intervalli regolari. Se una pagina smette di leggersi bene,
              il prodotto finisce tra quelli da verificare.
            </p>
          </div>
        </section>

        <section className="lp-section" aria-labelledby="lp-negozi">
          <div className="lp-wrap">
            <h2 id="lp-negozi" className="lp-h2">Dove guarda</h2>
            <p className="lp-p">
              Questi negozi sono già configurati. Per gli altri incolla il link lo stesso: PriceTracker prova a
              leggere qualunque pagina prodotto pubblica.
            </p>
            <table className="lp-table">
              <thead>
                <tr>
                  <th scope="col">Negozio</th>
                  <th scope="col">Indirizzi</th>
                </tr>
              </thead>
              <tbody>
                {NEGOZI.map((negozio) => (
                  <tr key={negozio.nome}>
                    <th scope="row">{negozio.nome}</th>
                    <td>
                      <ul className="lp-domains">
                        {negozio.domini.map((dominio) => <li key={dominio}>{dominio}</li>)}
                      </ul>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lp-section" aria-labelledby="lp-avvisi">
          <div className="lp-wrap lp-split lp-split-rev">
            <Screenshot shot={SHOTS.avvisi} />
            <div>
              <h2 id="lp-avvisi" className="lp-h2">Gli avvisi restano anche nell’app</h2>
              <p className="lp-p">
                Ogni calo arriva per email e finisce nell’elenco delle notifiche, con il prezzo di prima e quello nuovo.
              </p>
            </div>
          </div>
        </section>

        <section className="lp-close lp-section" aria-labelledby="lp-inizia">
          <div className="lp-wrap lp-close-inner">
            <h2 id="lp-inizia" className="lp-h2">Inizia dal prodotto che aspetti</h2>
            <div className="lp-actions">
              <Azioni />
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-inner">
          <span className="inline-flex items-center gap-2">
            <BrandMark size={20} />
            <span className="wordmark text-body">PriceTracker</span>
          </span>
          <span>Le schermate mostrano dati di prova.</span>
          <nav className="lp-footer-links" aria-label="Account">
            <Link to="/login">Accedi</Link>
            <Link to="/signup">Crea un account</Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
