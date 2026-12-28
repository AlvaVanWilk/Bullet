// The small drawings of the journal, each the same as on the page (src/ui/ink.tsx,
// ProjectIcon.tsx, machineIcons.tsx, Household.tsx): lines on a square of a given size.

import Foundation

/// The box before a task (on 22 × 22).
public struct BoxDrawing: Sendable {
    public static let size = 22.0
    public let frame: Stroke
    /// scribbled full: done
    public let fill: Stroke
    /// ">": it went on to a later day
    public let arrow: Stroke
    /// a line through it: left undone
    public let dash: Stroke
    /// an hourglass: it lies with someone else
    public let glass: Stroke

    public init(_ name: String) {
        let s = Rough.seed(of: name)
        frame = Rough(seed: s, roughness: 0.75, bowing: 0.6).rectangle(3.5, 3.5, 15, 15)
        let scribble = Rough(seed: s, roughness: 0.9)
        // (the outline is thrown away, but its wobble comes first)
        _ = scribble.rectangle(5, 5, 12, 12)
        fill = scribble.zigzag([Rough.corners(5, 5, 12, 12)], gap: 2.1, angle: -41)
        arrow = Rough(seed: s, roughness: 0.6).polyline([Point(7.5, 6.5), Point(14.5, 11), Point(7.5, 15.5)])
        dash = Rough(seed: s, roughness: 0.5).line(Point(0.5, 11.2), Point(21.5, 10.6))
        glass = Rough(seed: s, roughness: 0.45).path(Drawings.hourglass)
    }
}

public struct IconShape: Sendable {
    public var paths: [String]
    /// which of the paths are hatched
    public var fill: Set<Int>
}

public enum Drawings {
    static let hourglass = "M7.4 6.6 H14.6 M7.4 15.4 H14.6 M8 7 C8.4 9.6 10.2 10.4 11 11 C11.8 11.6 13.6 12.4 14 15 M14 7 C13.6 9.6 11.8 10.4 11 11 C10.2 11.6 8.4 12.4 8 15"

    /// A box around something, drawn with the fineliner.
    public static func frame(_ name: String, width: Double, height: Double) -> Stroke {
        Rough(seed: Rough.seed(of: name), roughness: 0.9, bowing: 1.1).rectangle(3, 3, width - 6, height - 6)
    }

    /// The small triangle that folds what is under a task away and out (on 16 × 16, pointing right).
    public static func fold(_ name: String) -> Stroke {
        Rough(seed: Rough.seed(of: name), roughness: 0.85, bowing: 0.8).polyline([Point(5, 3.2), Point(12.6, 8), Point(5, 12.8)], closed: true)
    }

    /// The picture of a project (on 24 × 24): what the person drew, or one of the shapes, wobbling by its id.
    public static func project(_ p: Project) -> [Stroke] {
        if p.icon == "eigen", !p.drawing.isEmpty { return p.drawing.map(SVGPath.stroke) }
        return shape(IconData.icons[p.icon] ?? IconData.icons["stern"]!, seed: Rough.seed(of: p.id))
    }

    static func shape(_ shape: IconShape, seed: Int) -> [Stroke] {
        shape.paths.enumerated().flatMap { i, d -> [Stroke] in
            let pen = Rough(seed: (seed + i * 7919) % 2_147_483_646 + 1, roughness: 1.1, bowing: 1.1, offset: 0.85)
            let outline = pen.path(d)
            guard shape.fill.contains(i) else { return [outline] }
            return [pen.hachure(SVGPath.points(d, thin: (1 + 1.1) / 2), gap: 2.1, angle: -40), outline]
        }
    }

    /// A machine of the gym (on 48 × 48), one fine line; unknown: a weight plate.
    public static func machine(_ icon: String?, seed: String? = nil) -> Stroke {
        let key = icon.flatMap { IconData.machines[$0] == nil ? nil : $0 } ?? "scheibe"
        return Rough(seed: Rough.seed(of: seed ?? key), roughness: 0.35, bowing: 0.4, single: true).path(IconData.machines[key]!)
    }

    /// The hourglass before what waits on someone (on 22 × 22, in the middle of it).
    public static let waiting = Rough(seed: 11, roughness: 0.4).path(hourglass)
    /// The small "i" of a task with a note: its lines, and its dot (on 12 × 16).
    public static let note = SVGPath.stroke("M4.4 7.1c.8-.3 1.4-.4 1.9-.3l-.3 6.1M4.3 13.4c1.3-.2 2.6-.2 3.8 0")
    public static let noteDot = Point(6.3, 3.2)
    /// The paper clip of a task with a photo or a transfer (on 10 × 16).
    public static let clip = SVGPath.stroke("M6.6 4.4v7.2a1.7 1.7 0 0 1-3.4 0V3.3a2.6 2.6 0 0 1 5.2 0v8.6a3.6 3.6 0 0 1-7.2 0V5.2")
    /// The dumbbell of the training (on 24 × 24).
    public static let dumbbell: [Stroke] = [
        "M7.4 12.1c3-.2 6.1-.2 9.2 0",
        "M4.5 8.6c-.1 2.3-.1 4.6 0 6.9M7.3 6.7c-.2 3.6-.2 7.1 0 10.6M16.7 6.6c.2 3.6.2 7.2 0 10.8M19.5 8.5c.1 2.4.1 4.7 0 7",
        "M2.6 12c.6 0 1.2 0 1.9 0M19.5 12.1c.6 0 1.3 0 1.9-.1",
    ].map(SVGPath.stroke)

    /// The house of the household (on 24 × 24).
    public static let house: [Stroke] = [
        "M5.9 10.2c-.1 3.2 0 6.4.1 9.6 4 .2 8 .2 12 0 .1-3.2.2-6.4.1-9.6",
        "M3.4 11.4c2.9-2.6 5.7-5 8.6-7.3 2.9 2.3 5.8 4.7 8.6 7.3",
        "M15.6 6.6V4.3h2.2v4.3",
        "M10.2 19.7v-4.6c1.2-.3 2.4-.3 3.6 0v4.6",
        "M8.1 11.7h2.3v2.2H8.1z",
    ].map(SVGPath.stroke)
}
