// The colours and handwritings of the page (src/lib/colors.ts, src/lib/fonts.ts), chosen
// the same way from what the journal says.

import Foundation

/// A colour, each part from 0 to 1.
public struct Tint: Equatable, Hashable, Sendable {
    public var red: Double, green: Double, blue: Double

    /// "#rrggbb"
    public init?(_ hex: String) {
        guard hex.count == 7, hex.first == "#", let n = UInt32(hex.dropFirst(), radix: 16) else { return nil }
        red = Double(n >> 16 & 255) / 255
        green = Double(n >> 8 & 255) / 255
        blue = Double(n & 255) / 255
    }

    /// Whether white writing stands well on it.
    public var isDark: Bool { 0.299 * red + 0.587 * green + 0.114 * blue < 0.6 }
}

/// A handwriting: the name iOS knows it by, and the size at which it fills a line like the others
/// (on lines of 28).
public struct HandFont: Equatable, Sendable {
    public var key: String
    public var name: String
    public var size: Double
}

public enum Look {
    /// The paper and the inks of the page (src/styles/base.css).
    public static let paper = Tint("#fbf8f1")!, paperWarm = Tint("#f7f2e7")!, postIt = Tint("#fdf0a2")!
    public static let ink = Tint("#2b2b30")!, inkSoft = Tint("#55555d")!, inkFaint = Tint("#9b978d")!
    public static let red = Tint("#cc3a2e")!, green = Tint("#4f7a46")!, accent = Tint("#c98a24")!

    public static func marker(of c: Category) -> Tint { Tint(entry(c).marker)! }
    public static func ink(of c: Category) -> Tint { Tint(entry(c).ink)! }

    private static func entry(_ c: Category) -> (key: String, marker: String, ink: String) {
        LookData.categories.first { $0.key == c.color } ?? LookData.categories[0]
    }

    /// One of the colours by name, or any other as "#rrggbb".
    public static func ink(of p: Project) -> Tint {
        Tint(p.color) ?? Tint((LookData.projects.first { $0.key == p.color } ?? LookData.projects[0]).ink)!
    }

    /// The book cloth the pages lie on.
    public static func cover(_ s: Settings) -> Tint {
        Tint(s.cover) ?? Tint((LookData.covers.first { $0.key == s.cover } ?? LookData.covers[0]).color)!
    }

    public static func font(_ s: Settings) -> HandFont { LookData.fonts.first { $0.key == s.font } ?? LookData.fonts[0] }
    public static var fonts: [HandFont] { LookData.fonts }
}
