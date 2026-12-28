// The drawings against rough.js itself (tests/apple/drawings.ts): the same lines, and
// not just similar ones.

import Foundation
import Testing
@testable import BulletCore

private func numbers(_ d: String) -> [Double] {
    d.split { !"0123456789.-e".contains($0) }.compactMap { Double($0) }
}

private func numbers(_ s: Stroke) -> [Double] {
    s.flatMap { step -> [Double] in
        switch step {
        case .move(let x, let y), .line(let x, let y): [x, y]
        case .curve(let a, let b, let c, let d, let x, let y): [a, b, c, d, x, y]
        }
    }
}

private func same(_ strokes: [Stroke], _ json: JSON?, _ what: String) {
    let wanted = json!.array!.map { $0.string! }
    #expect(strokes.count == wanted.count, "\(what)")
    for (s, d) in zip(strokes, wanted) {
        let a = numbers(s), b = numbers(d)
        #expect(a.count == b.count && zip(a, b).allSatisfy { abs($0 - $1) < 0.00001 }, "\(what)")
    }
}

@Test func drawings() throws {
    let url = Bundle.module.url(forResource: "drawings", withExtension: "json", subdirectory: "Fixtures")!
    let all = try JSON.parse(Data(contentsOf: url)).fields!
    let list = { (key: String) in all[key]!.array!.map { $0.fields! } }
    for s in list("seeds") { #expect(Rough.seed(of: s.string("name")!) == Int(s.number("seed")!)) }
    for b in list("boxes") {
        let name = b.string("name")!
        let box = BoxDrawing(name)
        same([box.frame], b["frame"], "frame of \(name)")
        same([box.fill], b["fill"], "fill of \(name)")
        same([box.arrow], b["arrow"], "arrow of \(name)")
        same([box.dash], b["dash"], "dash of \(name)")
        same([box.glass], b["glass"], "hourglass of \(name)")
    }
    for f in list("folds") { same([Drawings.fold(f.string("name")!)], f["d"], "fold \(f.string("name")!)") }
    for f in list("frames") {
        let w = f.number("w")!, h = f.number("h")!
        same([Drawings.frame(f.string("name")!, width: w, height: h)], f["d"], "box \(w) × \(h)")
    }
    for i in list("icons") {
        let icon = i.string("icon")!
        same(Drawings.shape(IconData.icons[icon]!, seed: Rough.seed(of: i.string("id")!)), i["d"], icon)
    }
    for m in list("machines") { same([Drawings.machine(m.string("icon")!)], m["d"], m.string("icon")!) }
}

@Test func readsPaths() {
    #expect(SVGPath.simple("M1 2l3 4zM5,6H7v-2") == [
        .move(Point(1, 2)), .line(Point(4, 6)), .close, .move(Point(5, 6)), .line(Point(7, 6)), .line(Point(7, 4)),
    ])
    // what cannot be read is nothing, not half of something
    #expect(SVGPath.simple("M1 2 L3").isEmpty)
    #expect(SVGPath.simple("M1 2 X3 4").isEmpty)
    #expect(SVGPath.simple("").isEmpty)
}
