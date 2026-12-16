import SwiftUI

/// Costanti visive dell'app, allineate al tema "Cartellino" del client web
/// (docs/brand-guidelines.md).
///
/// - Accento: inchiostro nel chiaro, giallo offerta nello scuro (AccentColor).
/// - Giallo offerta: solo per ciò che fa risparmiare, sempre come fondo con
///   testo inchiostro sopra, mai come colore del testo.
/// - Stati (verde, rosso, arancio) restano i colori di sistema: seguono da soli
///   chiaro/scuro e il contrasto elevato.
enum Theme {
    /// Superfici: card e riquadri.
    static let cornerRadius: CGFloat = 12
    /// Controlli e miniature.
    static let smallCornerRadius: CGFloat = 8
    /// Cartellini e badge: spigoli quasi vivi, come un'etichetta.
    static let tagCornerRadius: CGFloat = 5
    static let spacing: CGFloat = 16

    /// Il giallo dei cartellini offerta.
    static let offer = Color("Offer")
    /// Il testo sopra il giallo offerta.
    static let onOffer = Color("OnOffer")
    /// Il testo sopra l'accento: bianco sull'inchiostro, inchiostro sul giallo.
    static let onAccent = Color("OnAccent")

    /// Tracking riuscito, conferme.
    static let positive = Color.green
    /// Prezzo salito, errore.
    static let negative = Color.red
    /// Da verificare. Arancio, mai giallo, per non confondersi con l'offerta.
    static let warning = Color.orange

    static func tint(for health: TrackingHealth) -> Color {
        switch health {
        case .healthy: .green
        case .degraded: .orange
        case .broken, .blocked: .red
        case .unknown: .secondary
        }
    }

    static func tint(for filter: ProductFilter) -> Color {
        switch filter {
        case .all: .accentColor
        case .atTarget: offer
        case .attention: .orange
        case .unavailable: .gray
        }
    }

    /// Il colore del simbolo dentro il cerchio di `tint(for:)`: deve leggersi
    /// anche sul giallo e, nello scuro, sull'accento giallo.
    static func symbolColor(for filter: ProductFilter) -> Color {
        switch filter {
        case .all: onAccent
        case .atTarget: onOffer
        case .attention, .unavailable: .white
        }
    }
}

extension Font {
    /// Il prezzo come su un cartellino da scaffale: stretto e nero, cifre
    /// tabellari. Sul web è Archivo al 75% di larghezza; qui è SF condensato,
    /// che segue il Dynamic Type senza font da includere.
    static func price(_ style: Font.TextStyle) -> Font {
        .system(style, weight: .bold).width(.condensed).monospacedDigit()
    }

    /// Titoli: la stessa famiglia, più larga. Sul web Archivo al 112%.
    static func display(_ style: Font.TextStyle) -> Font {
        .system(style, weight: .semibold).width(.expanded)
    }
}

/// Una superficie raggruppata, come le celle di un elenco inset.
struct CardBackground: ViewModifier {
    var padding: CGFloat = Theme.spacing

    func body(content: Content) -> some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: Theme.cornerRadius, style: .continuous))
    }
}

extension View {
    func card(padding: CGFloat = Theme.spacing) -> some View {
        modifier(CardBackground(padding: padding))
    }
}

/// Il titolo di una card, con simbolo e azione facoltativa.
struct CardHeader<Trailing: View>: View {
    let title: String
    let systemImage: String
    @ViewBuilder var trailing: Trailing

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Label(title, systemImage: systemImage)
                .font(.headline)
                .labelStyle(.titleAndIcon)
            Spacer(minLength: 8)
            trailing
        }
    }
}

extension CardHeader where Trailing == EmptyView {
    init(title: String, systemImage: String) {
        self.init(title: title, systemImage: systemImage) { EmptyView() }
    }
}
