# PriceTracker: linee guida del marchio

L'identità si chiama **Cartellino**. Prende la sua grafica dai cartellini dei prezzi sugli scaffali, non da uno style kit. I token vivono in `client/src/index.css`: questo documento spiega le scelte, il CSS è la fonte dei valori.

## Colore

| Nome | Chiaro | Scuro | Uso |
|---|---|---|---|
| Carta | `#FFFFFF` | `#111318` | Fondo della pagina |
| Scaffale | `#F2F3F5` | `#0B0D11` | Superfici secondarie, campi, segnaposto |
| Inchiostro | `#1A1F2B` | `#EEF0F3` | Testo; nel chiaro anche bottone principale, focus, serie del grafico |
| Giallo offerta | `#FFD23F` | `#FFD23F` | **Solo** ciò che fa risparmiare: ribassi, obiettivo raggiunto. Nello scuro è anche l'azione principale |
| Rialzo / errore | `#C8102E` | `#FF6B7D` | Prezzi in salita, azioni distruttive, tracking rotto |
| Da verificare | `#9A4A00` | `#FFA04D` | Letture incerte. Arancio, mai giallo, per non confondersi con l'offerta |
| Buono | `#0B7A3B` | `#4FD17F` | Tracking ok e conferme |

Regole:
- Sul giallo il testo è sempre inchiostro (`--on-offer`). Il giallo non si usa mai per il testo su fondo bianco, perché non passa il contrasto.
- Un ribasso usa il cartellino giallo, un rialzo testo rosso senza fondo. La direzione è detta anche da freccia, segno e parola, mai dal solo colore.

## Tipografia

Un'unica famiglia: **Archivo** (Google Fonts, variabile su peso e larghezza). La gerarchia nasce dalla larghezza, non dal cambio di font.

| Ruolo | Larghezza | Peso | Dimensione |
|---|---|---|---|
| Testo e interfaccia | 100% | 400 / 500 | 16px, etichette 13px |
| Titoli (`h1`–`h3`) | 112% | 650 | 34 / 22px |
| Marchio (`.wordmark`) | 115% | 750 | 22px |
| Prezzi e numeri (`.figure`) | 75% | 750 | 44 / 34 / 22px, cifre tabellari |

- La valuta accanto a un prezzo usa `.figure-unit`: stessa riga, larghezza normale, 60% della dimensione, grigia.
- I prezzi si scrivono come li salva il database (`379.99`), senza separatore delle migliaia. Le percentuali seguono la stessa convenzione (`−10.7%`).
- Date in italiano (`it-IT`), sempre.
- Niente maiuscolo per le etichette, niente spaziatura allargata.

## Marchio

`client/src/components/BrandMark.tsx` e `client/public/favicon.svg`: un cartellino con il foro, e dentro la linea a gradini dello storico, la stessa forma del grafico e delle sparkline.

- Nel chiaro il cartellino è inchiostro e la linea gialla; nello scuro si invertono (`--mark-tag`, `--mark-line`).
- Dimensione minima: 16px. Intorno lascia uno spazio libero pari al diametro del foro.
- Accanto al marchio va il nome in `.wordmark`, scritto «PriceTracker» tutto attaccato.
- Il marchio non va ruotato né sfumato. Sul giallo va solo nella versione inchiostro, come nell'icona dell'app: mai il cartellino giallo su fondo giallo.
- Icona iOS (`ios/PriceTracker/Assets.xcassets/AppIcon.appiconset`): stessa geometria su fondo giallo offerta, con il cartellino inchiostro largo circa il 62% del lato. Le varianti di iOS 18 seguono il marchio web: nella **scura** il cartellino è giallo con la linea inchiostro su fondo trasparente, nella **tinta** è bianco con la linea grigio scuro, e iOS applica il colore scelto dall'utente. `AppLogo` usa la variante chiara.

## App iOS

L'app nativa segue le stesse regole, con gli strumenti di iOS (`ios/PriceTracker/DesignSystem/Theme.swift`).

- **Colori** nel catalogo asset: `AccentColor` è inchiostro nel chiaro e giallo nello scuro, `OnAccent` è il testo che ci va sopra, `Offer` e `OnOffer` sono il giallo offerta e il suo testo. Verde, rosso e arancio restano i colori di sistema.
- **Bottoni pieni** (`.borderedProminent`): l'etichetta usa sempre `Theme.onAccent`. iOS la scriverebbe in bianco, che sul giallo dello scuro non si legge.
- **Tipografia**: SF Pro con lo stesso sistema di larghezze del web. `Font.price` (condensato e grassetto) per i prezzi, `Font.display` (espanso) per i titoli. Segue il Dynamic Type e non richiede font da includere.
- **Risparmi**: `OfferTag` e `StatusBadge(filled: true)` per l'obiettivo raggiunto; `PriceChangeLabel` mette i ribassi su cartellino giallo e i rialzi in rosso senza fondo.
- **Raggi**: `Theme.cornerRadius` 12, `smallCornerRadius` 8, `tagCornerRadius` 5.

## Forme

- Raggi con gerarchia: superfici 12px, controlli 8px, cartellini e badge 4px.
- Ombre quasi assenti: un filo nel chiaro, nessuna nello scuro. A separare le superfici sono i bordi.
- I numeri di riepilogo stanno in **una** fascia divisa da filetti, non in quattro card uguali.

## Voce

PriceTracker parla come un commesso che conosce i prezzi: preciso, breve, dalla parte di chi compra.

| Tratto | Sì | No |
|---|---|---|
| Concreto | «Sceso del 10.7% in 30 giorni» | «Ottime notizie sui prezzi!» |
| Onesto sull'incertezza | «L'ultimo controllo non ha prodotto un prezzo attendibile» | «Errore» |
| Orientato all'azione | «Togli i filtri», «Riprova» | «Nessun risultato :(» |
| Sobrio | Niente emoji, niente punti esclamativi | «Fantastico! 🎉» |

- Bottoni con verbi all'infinito o all'imperativo che dicono cosa succede: «Aggiungi prodotto», «Elimina», «Salva».
- Lo stesso nome lungo tutto il flusso: il bottone «Elimina» produce il toast «… non è più monitorato».
- Gli errori dicono cosa è successo e cosa fare, senza scuse.
