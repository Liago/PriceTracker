import SwiftUI

/// Un cartellino di stato, per stati e disponibilità.
///
/// `filled` è per il giallo offerta: fondo pieno e testo inchiostro, perché
/// il giallo come colore del testo non si legge su fondo chiaro.
struct StatusBadge: View {
    let title: String
    let systemImage: String
    var tint: Color = .secondary
    var filled: Bool = false

    var body: some View {
        Label(title, systemImage: systemImage)
            .font(.caption.weight(.semibold))
            .labelStyle(.titleAndIcon)
            .foregroundStyle(filled ? Theme.onOffer : tint)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(filled ? tint : tint.opacity(0.14), in: .rect(cornerRadius: Theme.tagCornerRadius, style: .continuous))
    }
}

/// Il cartellino giallo dei risparmi: obiettivo raggiunto, prezzo sceso.
struct OfferTag: View {
    let title: String
    var systemImage: String?

    var body: some View {
        HStack(spacing: 4) {
            if let systemImage {
                Image(systemName: systemImage)
                    .fontWeight(.bold)
            }
            Text(title)
        }
        .font(.caption.weight(.bold))
        .monospacedDigit()
        .foregroundStyle(Theme.onOffer)
        .padding(.horizontal, 7)
        .padding(.vertical, 3)
        .background(Theme.offer, in: .rect(cornerRadius: Theme.tagCornerRadius, style: .continuous))
    }
}

/// La variazione di un prezzo, con freccia e segno.
///
/// Un ribasso è un'offerta e prende il cartellino giallo; un rialzo resta
/// testo rosso senza fondo, come sul web. La direzione è detta anche dalla
/// freccia e dal segno, mai dal solo colore.
struct PriceChangeLabel: View {
    let change: Decimal
    let ratio: Double?
    let currency: String?
    var font: Font = .subheadline

    var body: some View {
        let isDown = change < 0
        content
            .font(font.weight(.semibold))
            .monospacedDigit()
            .padding(.horizontal, isDown ? 7 : 0)
            .padding(.vertical, isDown ? 3 : 0)
            .foregroundStyle(isDown ? Theme.onOffer : (change == 0 ? Color.secondary : Theme.negative))
            .background(isDown ? Theme.offer : Color.clear, in: .rect(cornerRadius: Theme.tagCornerRadius, style: .continuous))
            .accessibilityElement(children: .combine)
            .accessibilityLabel(accessibilityText)
    }

    private var content: some View {
        HStack(spacing: 4) {
            Image(systemName: change == 0 ? "equal" : (change < 0 ? "arrow.down.right" : "arrow.up.right"))
                .fontWeight(.bold)
            Text(PriceFormatting.signedString(change, currency: currency))
            if let ratio, change != 0 {
                Text("(\(PriceFormatting.percent(ratio)))")
            }
        }
    }

    private var accessibilityText: String {
        if change == 0 { return "Prezzo invariato" }
        let amount = PriceFormatting.string(change < 0 ? -change : change, currency: currency)
        return change < 0 ? "Sceso di \(amount)" : "Salito di \(amount)"
    }
}
