// Reading SVG paths ("M3 9L6.5 5 …"): the drawings of the page, and what a person drew
// as the picture of a project.

import Foundation

public enum SVGPath {
    public enum Step: Equatable, Sendable { case move(Point), line(Point), curve(Point, Point, Point), close }

    private static let count: [Character: Int] = ["A": 7, "C": 6, "H": 1, "L": 2, "M": 2, "Q": 4, "S": 4, "T": 2, "V": 1, "Z": 0]

    /// The path as moves, straight lines and curves, all in absolute places. Empty if it cannot be read.
    public static func simple(_ d: String) -> [Step] {
        guard let steps = read(d) else { return [] }
        var out: [Step] = []
        var at = Point(0, 0), first = Point(0, 0), handle = Point(0, 0)
        var last: Character = " "
        for (key, v) in steps {
            let upper = Character(key.uppercased())
            let base = key.isLowercase ? at : Point(0, 0)
            let p = { (i: Int) in Point(base.x + v[i], base.y + v[i + 1]) }
            switch upper {
            case "M": at = p(0); first = at; out.append(.move(at))
            case "L": at = p(0); out.append(.line(at))
            case "H": at.x = base.x + v[0]; out.append(.line(at))
            case "V": at.y = base.y + v[0]; out.append(.line(at))
            case "C": handle = p(2); let to = p(4); out.append(.curve(p(0), handle, to)); at = to
            case "S":
                let a = last == "C" || last == "S" ? Point(2 * at.x - handle.x, 2 * at.y - handle.y) : at
                handle = p(0); let to = p(2)
                out.append(.curve(a, handle, to)); at = to
            case "Q", "T":
                let to: Point
                if upper == "Q" { handle = p(0); to = p(2) } else {
                    to = p(0)
                    handle = last == "Q" || last == "T" ? Point(2 * at.x - handle.x, 2 * at.y - handle.y) : at
                }
                let near = { (q: Point) in Point(q.x + 2 * (handle.x - q.x) / 3, q.y + 2 * (handle.y - q.y) / 3) }
                out.append(.curve(near(at), near(to), to)); at = to
            case "A":
                let to = p(5)
                if v[0] == 0 || v[1] == 0 { out.append(.curve(at, to, to)) }
                else if at != to { out += arc(at, to, abs(v[0]), abs(v[1]), v[2], large: v[3] != 0, sweep: v[4] != 0) }
                at = to
            default: at = first; out.append(.close)
            }
            last = upper
        }
        return out
    }

    /// The path as it is, not wobbled (what the person drew is shown as they drew it).
    public static func stroke(_ d: String) -> Stroke {
        var first = Point(0, 0)
        return simple(d).map { step in
            switch step {
            case .move(let p): first = p; return .move(p.x, p.y)
            case .line(let p): return .line(p.x, p.y)
            case .curve(let a, let b, let p): return .curve(a.x, a.y, b.x, b.y, p.x, p.y)
            case .close: return .line(first.x, first.y)
            }
        }
    }

    private static func read(_ d: String) -> [(Character, [Double])]? {
        var out: [(Character, [Double])] = []
        var rest = Array(d.utf8)[...]
        var mode: Character?
        func skip() { while let c = rest.first, c == 0x20 || c == 0x2c || (9...13).contains(c) { rest = rest.dropFirst() } }
        func number() -> Double? {
            skip()
            var end = rest.startIndex
            func digits() { while end < rest.endIndex, (48...57).contains(rest[end]) { end += 1 } }
            if end < rest.endIndex, rest[end] == 0x2d || rest[end] == 0x2b { end += 1 }
            digits()
            if end < rest.endIndex, rest[end] == 0x2e { end += 1; digits() }
            if end < rest.endIndex, rest[end] == 0x65 || rest[end] == 0x45 {
                end += 1
                if end < rest.endIndex, rest[end] == 0x2d || rest[end] == 0x2b { end += 1 }
                digits()
            }
            guard let x = Double(String(decoding: rest[rest.startIndex..<end], as: UTF8.self)) else { return nil }
            rest = rest[end...]
            return x
        }
        while true {
            skip()
            guard let c = rest.first else { return out }
            let letter = Character(UnicodeScalar(c))
            if letter.isLetter {
                guard count[Character(letter.uppercased())] != nil else { return nil }
                mode = letter
                rest = rest.dropFirst()
            }
            guard let key = mode, let n = count[Character(key.uppercased())] else { return nil }
            if n == 0 && !letter.isLetter { return nil }
            var v: [Double] = []
            for _ in 0..<n { guard let x = number() else { return nil }; v.append(x) }
            out.append((key, v))
            // more pairs after a move are lines
            if key == "M" { mode = "L" } else if key == "m" { mode = "l" }
        }
    }

    /// An arc as curves (path-data-parser, like the page).
    private static func arc(_ from: Point, _ to: Point, _ rx: Double, _ ry: Double, _ degrees: Double, large: Bool, sweep: Bool) -> [Step] {
        let turn = Double.pi * degrees / 180
        let rotate = { (p: Point, a: Double) in Point(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)) }
        let a = rotate(from, -turn), b = rotate(to, -turn)
        var rx = rx, ry = ry
        let x = (a.x - b.x) / 2, y = (a.y - b.y) / 2
        let h = (x * x) / (rx * rx) + (y * y) / (ry * ry)
        if h > 1 { rx *= h.squareRoot(); ry *= h.squareRoot() }
        let xx = rx * rx, yy = ry * ry
        let k = (large == sweep ? -1 : 1) * abs((xx * yy - xx * y * y - yy * x * x) / (xx * y * y + yy * x * x)).squareRoot()
        let c = Point(k * rx * y / ry + (a.x + b.x) / 2, k * -ry * x / rx + (a.y + b.y) / 2)
        let angle = { (p: Point) -> Double in
            var f = asin(min(1, max(-1, ((p.y - c.y) / ry * 1e9).rounded() / 1e9)))
            if p.x < c.x { f = .pi - f }
            return f < 0 ? f + 2 * .pi : f
        }
        var start = angle(a)
        var end = angle(b)
        if sweep && start > end { start -= 2 * .pi }
        if !sweep && end > start { end -= 2 * .pi }

        var out: [Step] = []
        var p = a
        while true {
            let last = abs(end - start) <= .pi * 120 / 180
            let stop = last ? end : start + (sweep && end > start ? 1 : -1) * .pi * 120 / 180
            let q = last ? b : Point(c.x + rx * cos(stop), c.y + ry * sin(stop))
            let t = 4 / 3 * tan((stop - start) / 4)
            out.append(.curve(
                rotate(Point(p.x - rx * t * sin(start), p.y + ry * t * cos(start)), turn),
                rotate(Point(q.x + rx * t * sin(stop), q.y - ry * t * cos(stop)), turn),
                rotate(q, turn)
            ))
            if last { return out }
            start = stop
            p = q
        }
    }

    // --- as points, to fill it ---------------------------------------------------------------

    /// The outline as points, the curves split up fine, then thinned out (points-on-path).
    public static func points(_ d: String, tolerance: Double = 1, thin: Double) -> [[Point]] {
        var sets: [[Point]] = []
        var points: [Point] = []
        var curve: [Point] = []
        var start = Point(0, 0)
        func endCurve() {
            if curve.count >= 4 {
                var fresh: [Point] = []
                for i in stride(from: 0, to: curve.count - 1, by: 3) { split(Array(curve[i...(i + 3)]), tolerance, &fresh) }
                points += fresh
            }
            curve = []
        }
        func endSet() {
            endCurve()
            if !points.isEmpty { sets.append(points); points = [] }
        }
        for step in simple(d) {
            switch step {
            case .move(let p): endSet(); start = p; points.append(p)
            case .line(let p): endCurve(); points.append(p)
            case .curve(let a, let b, let p):
                if curve.isEmpty { curve.append(points.last ?? start) }
                curve += [a, b, p]
            case .close: endCurve(); points.append(start)
            }
        }
        endSet()
        return sets.map { thinned($0, thin) }
    }

    private static func between(_ a: Point, _ b: Point, _ t: Double) -> Point { Point(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t) }
    private static func squared(_ a: Point, _ b: Point) -> Double { (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y) }

    private static func split(_ p: [Point], _ tolerance: Double, _ out: inout [Point]) {
        let bent = { (i: Int, j: Int, k: Int) -> (Double, Double) in
            let x = 3 * p[i].x - 2 * p[j].x - p[k].x, y = 3 * p[i].y - 2 * p[j].y - p[k].y
            return (x * x, y * y)
        }
        let u = bent(1, 0, 3), v = bent(2, 3, 0)
        if max(u.0, v.0) + max(u.1, v.1) < tolerance {
            if let last = out.last { if squared(last, p[0]) > 1 { out.append(p[0]) } } else { out.append(p[0]) }
            out.append(p[3])
            return
        }
        let q1 = between(p[0], p[1], 0.5), q2 = between(p[1], p[2], 0.5), q3 = between(p[2], p[3], 0.5)
        let r1 = between(q1, q2, 0.5), r2 = between(q2, q3, 0.5), middle = between(r1, r2, 0.5)
        split([p[0], q1, r1, middle], tolerance, &out)
        split([middle, r2, q3, p[3]], tolerance, &out)
    }

    private static func thinned(_ points: [Point], _ far: Double) -> [Point] {
        var out: [Point] = []
        func go(_ start: Int, _ end: Int) {
            let s = points[start], e = points[end - 1]
            var most = 0.0, at = 1
            if end - 1 > start + 1 {
                for i in (start + 1)..<(end - 1) {
                    let d = toSegment(points[i], s, e)
                    if d > most { most = d; at = i }
                }
            }
            if most.squareRoot() > far {
                go(start, at + 1)
                go(at, end)
            } else {
                if out.isEmpty { out.append(s) }
                out.append(e)
            }
        }
        go(0, points.count)
        return out
    }

    private static func toSegment(_ p: Point, _ v: Point, _ w: Point) -> Double {
        let l = squared(v, w)
        if l == 0 { return squared(p, v) }
        let t = max(0, min(1, ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l))
        return squared(p, between(v, w, t))
    }
}
