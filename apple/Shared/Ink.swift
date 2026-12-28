// The small drawings of the page in SwiftUI: boxes, the pictures of projects and machines,
// frames (the lines come from BulletCore, drawn by hand with the same wobble as on the page).

import BulletCore
import SwiftUI

/// Lines drawn on a square of a given size, scaled to where they are shown.
struct Drawn: Shape {
    var stroke: BulletCore.Stroke
    var on: CGFloat

    func path(in rect: CGRect) -> Path {
        let k = min(rect.width, rect.height) / on
        return Path(stroke).applying(CGAffineTransform(translationX: rect.minX, y: rect.minY).scaledBy(x: k, y: k))
    }
}

extension Path {
    init(_ stroke: BulletCore.Stroke) {
        self.init()
        for step in stroke {
            switch step {
            case .move(let x, let y): move(to: CGPoint(x: x, y: y))
            case .line(let x, let y): addLine(to: CGPoint(x: x, y: y))
            case .curve(let ax, let ay, let bx, let by, let x, let y):
                addCurve(to: CGPoint(x: x, y: y), control1: CGPoint(x: ax, y: ay), control2: CGPoint(x: bx, y: by))
            }
        }
    }
}

extension Shape {
    /// Drawn with the fineliner.
    func pen(_ color: Color, _ width: CGFloat) -> some View {
        stroke(color, style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))
    }
}

/// The box before a task.
struct BoxMark: View {
    @Environment(\.inks) private var inks
    var name: String
    var state: BoxState
    var isImportant = false
    var size: CGFloat = 22

    private static let drawn = Kept<BoxDrawing>()

    var body: some View {
        let d = Self.drawn[name] { BoxDrawing(name) }
        let k = size / BoxDrawing.size
        let isFull = state == .done || state == .doneBefore
        ZStack {
            if isImportant { RoundedRectangle(cornerRadius: 1.5 * k).fill(inks.red.opacity(0.14)).frame(width: 13 * k, height: 13 * k) }
            Drawn(stroke: d.frame, on: BoxDrawing.size).pen(isImportant ? inks.red : inks.ink, 1.4 * k)
            // (scribbled full from one end to the other when it is ticked)
            Drawn(stroke: d.fill, on: BoxDrawing.size).trim(to: isFull ? 1 : 0).pen(inks.ink, 1.7 * k).opacity(isFull ? 1 : 0)
            switch state {
            case .migrated: Drawn(stroke: d.arrow, on: BoxDrawing.size).pen(inks.ink, 1.6 * k)
            case .dropped: Drawn(stroke: d.dash, on: BoxDrawing.size).pen(inks.ink, 1.6 * k)
            case .pending: Drawn(stroke: d.glass, on: BoxDrawing.size).pen(inks.ink, 1.6 * k)
            case .open, .done, .doneBefore: EmptyView()
            }
        }
        .frame(width: size, height: size)
    }
}

/// The picture of a project.
struct ProjectMark: View {
    @Environment(\.inks) private var inks
    var project: Project
    var size: CGFloat = 22

    private static let drawn = Kept<[BulletCore.Stroke]>()

    var body: some View {
        let strokes = Self.drawn["\(project.id) \(project.icon) \(project.drawing.hashValue)"] { Drawings.project(project) }
        let color = inks.isColoured ? Color(Look.ink(of: project)) : inks.ink
        ZStack {
            ForEach(strokes.indices, id: \.self) { Drawn(stroke: strokes[$0], on: 24).pen(color, max(1, 1.5 * size / 28)).opacity(0.92) }
        }
        .frame(width: size, height: size)
        .accessibilityLabel(project.name)
    }
}

/// The house of the household: black, grey when something was left, green when all is done.
struct HouseMark: View {
    @Environment(\.inks) private var inks
    var state: BoxState = .open
    var isClean = false
    var size: CGFloat = 24

    var body: some View {
        let isDone = state == .done || isClean
        let color = isDone ? inks.green : state == .dropped ? inks.faint : inks.ink
        ZStack {
            ForEach(Drawings.house.indices, id: \.self) { Drawn(stroke: Drawings.house[$0], on: 24).pen(color, 1.45 * size / 24) }
        }
        .frame(width: size, height: size)
        .accessibilityLabel(isDone ? "Haushalt: alles erledigt" : "Haushalt")
    }
}

/// A machine of the gym.
struct MachineMark: View {
    @Environment(\.inks) private var inks
    var exercise: Exercise
    var size: CGFloat = 34

    private static let drawn = Kept<BulletCore.Stroke>()

    var body: some View {
        Drawn(stroke: Self.drawn["\(exercise.icon ?? "") \(exercise.id)"] { Drawings.machine(exercise.icon, seed: exercise.id) }, on: 48)
            .pen(inks.ink, max(1, 1.4 * size / 48))
            .frame(width: size, height: size)
    }
}

/// A box around something, drawn with the fineliner.
struct HandFrame: View {
    @Environment(\.inks) private var inks
    var name: String
    var color: Color?
    var width: CGFloat = 1.3

    var body: some View {
        GeometryReader { g in
            Path(Drawings.frame(name, width: g.size.width, height: g.size.height)).pen(color ?? inks.ink, width)
        }
    }
}

/// Something is folded away here: the small triangle, and how much.
struct FoldMark: View {
    @Environment(\.inks) private var inks
    @Environment(\.hand) private var hand
    var name: String
    var count: Int?
    var isOpen = false
    /// of the writing beside it
    var size: CGFloat = 16

    private static let drawn = Kept<BulletCore.Stroke>()

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: size * 0.12) {
            Drawn(stroke: Self.drawn[name] { Drawings.fold(name) }, on: 16).pen(inks.soft, max(0.9, 1.3 * size / 21))
                .frame(width: size * 0.76, height: size * 0.76)
                .rotationEffect(.degrees(isOpen ? 90 : 0))
                .alignmentGuide(.firstTextBaseline) { $0.height * 0.86 }
            if let count { Text(String(count)).font(hand(size * 0.8)).foregroundStyle(inks.soft) }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(count.map { "\($0) darunter" } ?? (isOpen ? "aufgeklappt" : "zugeklappt"))
    }
}

/// Lying with someone else: an hourglass instead of the dot.
struct WaitingMark: View {
    @Environment(\.inks) private var inks
    var size: CGFloat = 18

    var body: some View { Drawn(stroke: Drawings.waiting, on: BoxDrawing.size).pen(inks.faint, max(0.9, 1.3 * size / 21)).frame(width: size, height: size) }
}

/// The small "i" of a task with a note.
struct NoteMark: View {
    @Environment(\.inks) private var inks
    var size: CGFloat = 12

    var body: some View {
        let k = size / 16
        ZStack(alignment: .topLeading) {
            Path(Drawings.note).applying(CGAffineTransform(scaleX: k, y: k)).pen(inks.faint, 1.4 * k)
            Circle().fill(inks.faint).frame(width: 2.5 * k, height: 2.5 * k)
                .offset(x: (Drawings.noteDot.x - 1.25) * k, y: (Drawings.noteDot.y - 1.25) * k)
        }
        .frame(width: 12 * k, height: 16 * k, alignment: .topLeading)
        .accessibilityLabel("mit Notiz")
    }
}

/// The paper clip of a task with a photo or a transfer.
struct ClipMark: View {
    @Environment(\.inks) private var inks
    var size: CGFloat = 12

    var body: some View {
        let k = size / 16
        Path(Drawings.clip).applying(CGAffineTransform(scaleX: k, y: k)).pen(inks.soft, 1.3 * k)
            .frame(width: 10 * k, height: 16 * k, alignment: .topLeading)
            .accessibilityLabel("mit Foto oder Überweisung")
    }
}

/// What was drawn once is kept: it is the same every time.
private final class Kept<Value> {
    private final class Held { let value: Value; init(_ value: Value) { self.value = value } }
    private let cache = NSCache<NSString, Held>()

    subscript(name: String, make: () -> Value) -> Value {
        if let had = cache.object(forKey: name as NSString) { return had.value }
        let value = make()
        cache.setObject(Held(value), forKey: name as NSString)
        return value
    }
}
