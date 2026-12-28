// Paper, inks and handwriting, as on the page.

import BulletCore
import SwiftUI

extension Color {
    init(_ t: Tint) { self.init(.sRGB, red: t.red, green: t.green, blue: t.blue) }

    static let paper = Color(Look.paper), postIt = Color(Look.postIt)
    static let ink = Color(Look.ink), inkSoft = Color(Look.inkSoft), inkFaint = Color(Look.inkFaint)
    static let redInk = Color(Look.red), greenInk = Color(Look.green)
}

/// The colours things are written in: on paper, on the dimmed screen of a wrist that hangs
/// down, or on the Lock Screen, where all is one colour.
struct Inks: Equatable {
    var ink = Color.ink, soft = Color.inkSoft, faint = Color.inkFaint
    var red = Color.redInk, green = Color.greenInk
    var paper = Color.paper
    /// the colours of categories and projects are seen
    var isColoured = true

    static let onPaper = Inks()
    static let onPostIt = Inks(paper: .postIt)
    static let dimmed = Inks(
        ink: Color(white: 0.82), soft: Color(white: 0.62), faint: Color(white: 0.45),
        red: Color(red: 0.85, green: 0.45, blue: 0.4), green: Color(red: 0.55, green: 0.72, blue: 0.5), paper: .black, isColoured: false
    )
    static let oneColour = Inks(ink: .primary, soft: .secondary, faint: .secondary, red: .primary, green: .primary, paper: .clear, isColoured: false)
}

private struct InksKey: EnvironmentKey { static let defaultValue = Inks.onPaper }
private struct HandKey: EnvironmentKey { static let defaultValue = Hand(Settings()) }

extension EnvironmentValues {
    var inks: Inks { get { self[InksKey.self] } set { self[InksKey.self] = newValue } }
    /// the handwriting chosen in the settings
    var hand: Hand { get { self[HandKey.self] } set { self[HandKey.self] = newValue } }
}

/// A handwriting: `hand(17)` is as large as Patrick Hand in 17, whichever it is.
struct Hand: Equatable {
    var font: HandFont
    init(_ settings: Settings) { font = Look.font(settings) }
    func callAsFunction(_ size: CGFloat) -> Font { .custom(font.name, fixedSize: size * font.size / 21) }
}

/// Dotted paper.
struct DottedPaper: View {
    @Environment(\.inks) private var inks
    var gap: CGFloat = 14

    var body: some View {
        Canvas { canvas, size in
            var dots = Path()
            for y in stride(from: gap * 0.6, to: size.height, by: gap) {
                for x in stride(from: gap * 0.6, to: size.width, by: gap) {
                    dots.addEllipse(in: CGRect(x: x - 0.55, y: y - 0.55, width: 1.1, height: 1.1))
                }
            }
            canvas.fill(dots, with: .color(Color(red: 64 / 255, green: 64 / 255, blue: 76 / 255).opacity(0.3)))
        }
        .background(inks.paper)
    }
}

/// "6 DIENSTAG" (or "DIENSTAG 6") in small capitals.
struct DayTitle: View {
    @Environment(\.hand) private var hand
    var day: DayKey
    var format: String
    var size: CGFloat

    var body: some View {
        let name = Days.weekdayName(day), number = Days.dayNumber(day)
        Text.smallCaps(format == "tag" ? "\(name) \(number)" : "\(number) \(name)", hand, size)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .accessibilityLabel("\(name), der \(number).")
    }
}

extension Text {
    /// Small capitals (the handwritings have none of their own): capital letters and numbers tall,
    /// all others as low capitals.
    static func smallCaps(_ words: String, _ hand: Hand, _ size: CGFloat) -> Text {
        var out = AttributedString()
        var run = "", tall = true
        let close = {
            guard !run.isEmpty else { return }
            var piece = AttributedString(tall ? run : run.uppercased())
            piece.swiftUI.font = hand(tall ? size : size * 0.78)
            out += piece
            run = ""
        }
        for c in words {
            let isTall = c.isUppercase || c.isNumber
            if isTall != tall, !c.isWhitespace { close(); tall = isTall }
            run.append(c)
        }
        close()
        return Text(out)
    }
}
