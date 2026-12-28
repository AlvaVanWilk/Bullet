// Several devices of one person, each with its own file, working at random and
// partly without a network: in the end all of them show the same.

import Foundation
import Testing
@testable import BulletCore

/// The server's part (exchangeRecords in public/lib/bullet.php).
private actor FakeServer: Exchanging {
    private var seq = 0.0
    private var records: [String: (seq: Double, record: Record)] = [:]
    private(set) var calls = 0
    var down = false
    func set(down: Bool) { self.down = down }

    func exchange(_ access: Access, since: Double, changes: [Record]) async throws -> Exchange {
        calls += 1
        if down { throw SyncError.unreachable }
        #expect(changes.count <= 400)
        for r in changes where r.isNewer(than: records[r.id]?.record) {
            seq += 1
            records[r.id] = (seq, r)
        }
        return Exchange(seq: seq, changes: records.values.filter { $0.seq > since }.sorted { $0.seq < $1.seq }.map(\.record))
    }
}

private func folder(_ name: String) -> URL {
    FileManager.default.temporaryDirectory.appendingPathComponent("bullet-\(name)-\(UUID().uuidString)")
}

private let someone = Access(address: URL(string: "http://localhost/")!, session: String(repeating: "a", count: 24) + "." + String(repeating: "1", count: 64))!
private let other = Access(address: URL(string: "http://localhost/")!, session: String(repeating: "b", count: 24) + "." + String(repeating: "2", count: 64))!

private struct Dice: RandomNumberGenerator {
    var state: UInt64
    mutating func next() -> UInt64 {
        state = state &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
        return state ^ (state >> 31)
    }
}

@Test func devicesEndUpAlike() async throws {
    for seed in 1...12 as ClosedRange<UInt64> {
        var dice = Dice(state: seed)
        let server = FakeServer()
        let devices = (0..<4).map { Journal(folder: folder("geraet\($0)")) }
        let day = "2026-12-28"
        for _ in 0..<60 {
            let d = devices.randomElement(using: &dice)!
            let n = Int.random(in: 0..<10, using: &dice)
            let tasks = d.snapshot().tasks.filter { !$0.deleted }
            let pick = tasks.isEmpty ? nil : tasks[Int.random(in: 0..<tasks.count, using: &dice)].id
            d.change { s in
                switch n {
                case 0, 1: s.addTask("Aufgabe \(Int.random(in: 0..<100, using: &dice))", on: day)
                case 2: s.addTask("! Liste")
                case 3, 4, 5: if let pick { s.toggleDone(pick, on: day) }
                case 6: if let pick { s.write(pick, into: day) }
                case 7: if let pick { s.setPending(pick, "Jo") }
                default: break
                }
            }
            // now and then a device has a network
            if n >= 7 { try await d.sync(someone, through: server) }
        }
        for _ in 0..<2 { for d in devices { try await d.sync(someone, through: server) } }
        let shown = devices.map { d in d.snapshot().dayRows(day, today: day).map { "\($0.item.task.text) \($0.item.state.rawValue)" } }
        #expect(!shown[0].isEmpty)
        for other in shown { #expect(other == shown[0], "seed \(seed)") }
        let all = devices.map { d in d.change { s in s.records.mapValues(\.json.text) } }
        for a in all { #expect(a == all[0], "seed \(seed)") }
        for d in devices { #expect(d.unsent == 0) }
    }
}

@Test func manyChangesGoInSeveralRounds() async throws {
    let server = FakeServer()
    let d = Journal(folder: folder("viele"))
    try await d.sync(someone, through: server)
    d.change { s in for i in 0..<950 { s.addTask("Nr. \(i)") } }
    try await d.sync(someone, through: server)
    #expect(await server.calls == 1 + 3)
    #expect(d.unsent == 0)
    let e = Journal(folder: folder("neu"))
    #expect(try await e.sync(someone, through: server))
    #expect(e.snapshot().tasks.count == 950)
    // nothing new: nothing changes
    #expect(try await !e.sync(someone, through: server))
}

@Test func withoutNetworkNothingIsLost() async throws {
    let server = FakeServer()
    let where_ = folder("offline")
    let d = Journal(folder: where_)
    try await d.sync(someone, through: server)
    d.change { $0.addTask("Milch") }
    await server.set(down: true)
    await #expect(throws: SyncError.unreachable) { try await d.sync(someone, through: server) }
    // the app is closed and opened again
    let again = Journal(folder: where_)
    #expect(again.unsent == 1)
    await server.set(down: false)
    try await again.sync(someone, through: server)
    #expect(again.unsent == 0)
}

@Test func whatWasWrittenBeforeSigningInDoesNotGoToSomeoneElse() async throws {
    let server = FakeServer()
    let d = Journal(folder: folder("wechsel"))
    try await d.sync(someone, through: server)
    d.change { $0.addTask("geheim") }
    // someone else signs in on this device
    try await d.sync(other, through: server)
    #expect(d.person == other.person)
    #expect(d.snapshot().tasks.isEmpty)
    #expect(!d.take([], from: someone.person))
    d.forget()
    #expect(d.person == nil)
}

@Test func appAndWidgetShareOneFile() async throws {
    let where_ = folder("gemeinsam")
    let app = Journal(folder: where_)
    let widget = Journal(folder: where_)
    app.change { $0.addTask("Milch", on: "2026-12-28") }
    let id = widget.snapshot().tasks[0].id
    widget.change { $0.toggleDone(id, on: "2026-12-28") }
    #expect(app.snapshot().task(id)?.doneDay == "2026-12-28")
    // both at once
    await withTaskGroup(of: Void.self) { group in
        for i in 0..<40 {
            let j = i % 2 == 0 ? app : widget
            group.addTask { j.change { _ = $0.addTask("Nr. \(i)") } }
        }
    }
    #expect(app.snapshot().tasks.count == 41)
    #expect(widget.snapshot().tasks.count == 41)
}

@Test func aDamagedFileBeginsAnew() throws {
    let where_ = folder("kaputt")
    let d = Journal(folder: where_)
    d.change { $0.addTask("Milch") }
    try Data("{\"records\":[".utf8).write(to: where_.appendingPathComponent("bullet.json"))
    #expect(d.snapshot().tasks.isEmpty)
    d.change { $0.addTask("Brot") }
    #expect(Journal(folder: where_).snapshot().tasks.map(\.text) == ["Brot"])
}

@Test func onlyRealSessionsAreTaken() {
    let url = URL(string: "https://example.org/bullet/")!
    #expect(Access(address: url, session: "x") == nil)
    #expect(Access(address: url, session: someone.session + "\r\nX: y") == nil)
    #expect(Access(address: url, session: someone.session.uppercased()) == nil)
    #expect(Access(address: url, session: someone.session)?.person == String(repeating: "a", count: 24))
}

// --- against the real server (started by tests/apple/contract.mjs) -----------------------

private let env = ProcessInfo.processInfo.environment

@Test(.enabled(if: env["BULLET_ADDRESS"] != nil)) func realServer() async throws {
    let access = Access(address: URL(string: env["BULLET_ADDRESS"]!)!, session: env["BULLET_SESSION"]!)!
    let phone = Journal(folder: folder("iphone")), watch = Journal(folder: folder("watch"))
    #expect(try await Server().isSignedIn(access))

    // what the page wrote comes down as it was written
    #expect(try await phone.sync(access))
    let snap = phone.snapshot()
    #expect(snap.tasks.map(\.text).contains("Grüße „an alle“ 🙂"))
    let page = snap.tasks.first { $0.text == "Von der Seite" }!
    #expect(phone.change { $0.records[page.id]!.json.text } == env["BULLET_RECORD"])

    // ticked and written on the wrist, seen on the phone
    try await watch.sync(access)
    let day = "2026-12-28"
    watch.change { s in
        s.done(page.id, on: day)
        s.addTask("Von der Uhr !", on: day)
    }
    #expect(try await watch.sync(access) == false)
    #expect(try await phone.sync(access))
    #expect(phone.snapshot().dayRows(day, today: day).map { "\($0.item.task.text) \($0.item.state.rawValue)" } == ["Von der Seite done", "Von der Uhr open"])

    // a session that never was
    let wrong = Access(address: access.address, session: access.person + "." + String(repeating: "0", count: 64))!
    await #expect(throws: SyncError.signedOut) { try await phone.sync(wrong) }
    #expect(try await !Server().isSignedIn(wrong))
    // no server there
    let nowhere = Access(address: URL(string: "http://127.0.0.1:9/")!, session: access.session)!
    await #expect(throws: SyncError.unreachable) { try await phone.sync(nowhere) }
    #expect(phone.unsent == 0 && phone.snapshot().tasks.count == watch.snapshot().tasks.count)
}
