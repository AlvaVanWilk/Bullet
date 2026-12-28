// Lines drawn by hand, exactly as the page draws them: rough.js 4.6 (MIT, Preet Shihn)
// with the parts Bullet uses, number for number. The same seed gives the same wobble, so a
// box on the wrist is the very box of the page (checked against rough.js in the tests).

import Foundation

public enum PathStep: Equatable, Sendable {
    case move(Double, Double)
    case line(Double, Double)
    case curve(Double, Double, Double, Double, Double, Double)
}

/// One line, or several, drawn with the same pen.
public typealias Stroke = [PathStep]

public struct Point: Equatable, Sendable {
    public var x: Double, y: Double
    public init(_ x: Double, _ y: Double) { self.x = x; self.y = y }
}

/// Numbers by chance, but the same ones for the same seed (Math.imul and all).
private struct Dice {
    private var seed: Int32
    init(_ seed: Int) { self.seed = Int32(truncatingIfNeeded: seed) }
    mutating func next() -> Double {
        seed = 48271 &* seed
        return Double(seed & 0x7fff_ffff) / 2_147_483_648
    }
}

/// One thing being drawn; its lines take their wobble from the same seed, one after the other.
public final class Rough {
    private let roughness: Double, bowing: Double, offset: Double, single: Bool
    private var dice: Dice

    /// `offset`: how far a line may stray; `single`: drawn once, not twice over.
    public init(seed: Int, roughness: Double = 1, bowing: Double = 1, offset: Double = 2, single: Bool = false) {
        dice = Dice(seed)
        self.roughness = roughness
        self.bowing = bowing
        self.offset = offset
        self.single = single
    }

    /// The seed of a name (FNV, as `seedOf` of the page).
    public static func seed(of text: String) -> Int {
        var h = Int32(bitPattern: 2_166_136_261)
        for unit in text.utf16 { h = (h ^ Int32(unit)) &* 16_777_619 }
        return Int(h.magnitude) % 2_147_483_646 + 1
    }

    // --- lines ---------------------------------------------------------------------------

    public func line(_ a: Point, _ b: Point) -> Stroke { twice(a, b, single) }

    public func polyline(_ points: [Point], closed: Bool = false) -> Stroke {
        guard points.count > 2 else { return points.count == 2 ? line(points[0], points[1]) : [] }
        var out: Stroke = []
        for i in 0..<(points.count - 1) { out += twice(points[i], points[i + 1], single) }
        if closed { out += twice(points[points.count - 1], points[0], single) }
        return out
    }

    public func rectangle(_ x: Double, _ y: Double, _ w: Double, _ h: Double) -> Stroke { polyline(Self.corners(x, y, w, h), closed: true) }

    public static func corners(_ x: Double, _ y: Double, _ w: Double, _ h: Double) -> [Point] {
        [Point(x, y), Point(x + w, y), Point(x + w, y + h), Point(x, y + h)]
    }

    /// An SVG path.
    public func path(_ d: String) -> Stroke {
        var out: Stroke = []
        var first = Point(0, 0), current = Point(0, 0)
        for step in SVGPath.simple(d) {
            switch step {
            case .move(let p): first = p; current = p
            case .line(let p): out += twice(current, p, single); current = p
            case .curve(let a, let b, let p): out += bezier(current, a, b, p); current = p
            case .close: out += twice(current, first, single); current = first
            }
        }
        return out
    }

    private func by(_ x: Double, _ gain: Double = 1) -> Double { roughness * gain * (dice.next() * (x - -x) + -x) }

    private func twice(_ a: Point, _ b: Point, _ single: Bool) -> Stroke {
        let first = once(a, b, overlay: false)
        return single ? first : first + once(a, b, overlay: true)
    }

    private func once(_ a: Point, _ b: Point, overlay: Bool) -> Stroke {
        let squared = (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)
        let length = squared.squareRoot()
        let gain = length < 200 ? 1 : length > 500 ? 0.4 : -0.0016668 * length + 1.233334
        var far = offset
        if far * far * 100 > squared { far = length / 10 }
        let reach = overlay ? far / 2 : far
        let bend = 0.2 + dice.next() * 0.2
        let dx = by(bowing * offset * (b.y - a.y) / 200, gain)
        let dy = by(bowing * offset * (a.x - b.x) / 200, gain)
        let stray = { self.by(reach, gain) }
        let start = PathStep.move(a.x + stray(), a.y + stray())
        return [start, .curve(
            dx + a.x + (b.x - a.x) * bend + stray(), dy + a.y + (b.y - a.y) * bend + stray(),
            dx + a.x + 2 * (b.x - a.x) * bend + stray(), dy + a.y + 2 * (b.y - a.y) * bend + stray(),
            b.x + stray(), b.y + stray()
        )]
    }

    private func bezier(_ from: Point, _ a: Point, _ b: Point, _ to: Point) -> Stroke {
        var out: Stroke = []
        let near = offset == 0 ? 1 : offset
        for (i, r) in [near, near + 0.3].enumerated() where i == 0 || !single {
            out.append(i == 0 ? .move(from.x, from.y) : .move(from.x + by(near), from.y + by(near)))
            let end = Point(to.x + by(r), to.y + by(r))
            out.append(.curve(a.x + by(r), a.y + by(r), b.x + by(r), b.y + by(r), end.x, end.y))
        }
        return out
    }

    // --- filled with lines -----------------------------------------------------------------

    /// Filled with single strokes side by side.
    public func hachure(_ shapes: [[Point]], gap: Double, angle: Double) -> Stroke {
        scan(shapes, gap: gap, angle: angle).flatMap { twice($0.0, $0.1, false) }
    }

    /// Filled by going to and fro.
    public func zigzag(_ shapes: [[Point]], gap: Double, angle: Double) -> Stroke {
        let gap = max(gap, 0.1), turn = Double.pi / 180 * angle
        let dx = gap * 0.5 * cos(turn), dy = gap * 0.5 * sin(turn)
        return scan(shapes, gap: gap, angle: angle).filter { $0.0 != $0.1 }.flatMap { p, q in
            twice(Point(p.x - dx, p.y + dy), q, false) + twice(Point(p.x + dx, p.y - dy), q, false)
        }
    }

    private func scan(_ shapes: [[Point]], gap: Double, angle: Double) -> [(Point, Point)] {
        let gap = jsRound(max(gap, 0.1))
        var step = 1.0
        if roughness >= 1, dice.next() > 0.7 { step = gap }
        let turn = angle + 90
        return Self.lines(shapes.map { $0.map { Self.rotate($0, turn) } }, gap: gap, step: step == 0 ? 1 : step)
            .map { (Self.rotate($0.0, -turn), Self.rotate($0.1, -turn)) }
    }

    private static func rotate(_ p: Point, _ degrees: Double) -> Point {
        let a = Double.pi / 180 * degrees
        return Point(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a))
    }

    /// Level lines through shapes (hachure-fill): from edge to edge.
    private static func lines(_ shapes: [[Point]], gap: Double, step: Double) -> [(Point, Point)] {
        struct Edge { var top: Double, bottom: Double, x: Double, slope: Double }
        var edges: [Edge] = []
        for shape in shapes where !shape.isEmpty {
            let ring = shape.first == shape.last ? shape : shape + [shape[0]]
            guard ring.count > 2 else { continue }
            for (p, q) in zip(ring, ring.dropFirst()) where p.y != q.y {
                let top = min(p.y, q.y)
                edges.append(Edge(top: top, bottom: max(p.y, q.y), x: top == p.y ? p.x : q.x, slope: (q.x - p.x) / (q.y - p.y)))
            }
        }
        edges = edges.stableSorted { a, b in
            a.top != b.top ? a.top < b.top : a.x != b.x ? a.x < b.x : a.bottom < b.bottom
        }
        guard var y = edges.first?.top else { return [] }
        var out: [(Point, Point)] = []
        var active: [Edge] = []
        var turn = 0.0
        while !active.isEmpty || !edges.isEmpty {
            while let next = edges.first, next.top <= y { active.append(edges.removeFirst()) }
            active = active.filter { $0.bottom > y }.stableSorted { $0.x < $1.x }
            if step != 1 || turn.truncatingRemainder(dividingBy: gap) == 0 {
                for i in stride(from: 0, to: active.count - 1, by: 2) {
                    out.append((Point(jsRound(active[i].x), y), Point(jsRound(active[i + 1].x), y)))
                }
            }
            y += step
            for i in active.indices { active[i].x += step * active[i].slope }
            turn += 1
        }
        return out
    }
}
