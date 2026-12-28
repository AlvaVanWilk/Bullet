// Journals thrown together by dice (tests/apple/worlds.ts), with what the web app
// makes of them: every step has to leave the same records, letter by letter, and the
// pages have to read the same.

import Foundation
import Testing
@testable import BulletCore

private func fixture() throws -> Fields {
    let path = ProcessInfo.processInfo.environment["APPLE_FIXTURES_OUT"].map { URL(fileURLWithPath: $0) }
        ?? Bundle.module.url(forResource: "rules", withExtension: "json", subdirectory: "Fixtures")!
    return try JSON.parse(Data(contentsOf: path)).fields!
}

private func strings(_ json: JSON?) -> [String] { json?.array?.compactMap(\.string) ?? [] }

@Test func smallRules() throws {
    let small = try fixture()["small"]!.fields!
    for d in small["days"]!.array!.map({ $0.fields! }) {
        let day = d.string("day")!
        let n = Int(d.number("n")!)
        #expect(Days.add(day, n) == d.string("add"))
        #expect(Days.between(day, d.string("add")!) == n)
        #expect(Days.monday(of: day) == d.string("monday"))
        #expect(Days.isoWeek(day) == Int(d.number("week")!), "week of \(day)")
        #expect(Days.weekdayShort(day) == d.string("wd"))
    }
    for b in small["bangs"]!.array!.map({ $0.fields! }) {
        let written = b.string("written")!
        let read = Words.readBang(written)
        #expect(read.important == b.bool("important"), "\(written)")
        #expect(read.text == b.string("text"), "\(written)")
    }
    for i in small["stable"]!.array!.map({ $0.fields! }) {
        #expect(Ids.stable("e", i.string("text")!) == i.string("id"))
    }
}

@Test func worlds() throws {
    for w in try fixture()["worlds"]!.array!.map({ $0.fields! }) {
        let seed = Int(w.number("seed")!)
        let today = w.string("today")!
        var clock = w.number("clock")!
        var made = 0
        let store = Store(clock: { clock }, newId: {
            made += 1
            return "neu" + String(repeating: "0", count: 4 - String(made).count) + String(made)
        })
        store.apply(w["records"]!.array!.map { Record($0)! })
        for (i, step) in w["steps"]!.array!.map({ $0.fields! }).enumerated() {
            clock = step.number("at")!
            let before = store.records
            let op = step.string("op")!
            perform(op, step["args"]!.array!, store)
            let changed = store.records.values.filter { before[$0.id] != $0 }.map(\.json.text).sorted()
            #expect(changed == strings(step["changed"]).sorted(), "world \(seed), step \(i + 1): \(op) \(step["args"]!.text)")
        }
        let views = w["views"]!.fields!
        #expect(store.dirty.sorted() == strings(views["dirty"]), "world \(seed)")
        compare(store.snapshot(), views, today: today, now: views.number("at")!, "world \(seed)")

        // saved and read again, nothing is lost
        let again = Store()
        #expect(try again.restore(store.saved(owner: "abc")) == "abc")
        #expect(again.records == store.records && again.dirty == store.dirty)
        #expect(again.saved(owner: "abc") == store.saved(owner: "abc"))
    }
}

private func perform(_ op: String, _ args: [JSON], _ s: Store) {
    let a = args.map(\.string)
    switch op {
    case "toggle": s.toggleDone(a[0]!, on: a[1]!)
    case "done": s.done(a[0]!, on: a[1]!)
    case "setDone": s.setDone(a[0]!, args[1].bool!, today: a[2]!)
    case "add": s.addTask(a[0]!)
    case "addOn": s.addTask(a[0]!, on: a[1]!)
    case "write": s.write(a[0]!, into: a[1]!)
    case "defer": s.setDeferred(a[0]!, args[1].bool!, today: a[2]!)
    case "pending": s.setPending(a[0]!, a[1])
    case "settle":
        let choices = args[1].array!.map { ($0.fields!.string("id")!, Store.Settling(rawValue: $0.fields!.string("choice")!)!) }
        s.settleSubtasks(of: a[0]!, choices, who: a[2]!)
    case "rush": s.addRushTask(a[0]!, a[1]!)
    case "chore": s.tickChore(a[0]!, on: a[1]!, args[2].bool!)
    case "set": s.addSet(a[0], exerciseId: a[1]!, on: a[2]!, weight: args[3].number!, reps: args[4].number!)
    case "unset": s.removeSet(a[0]!, at: Int(args[1].number!))
    case "remote": s.apply(args.map { Record($0)! })
    default: Issue.record("unknown step \(op)")
    }
}

private func row(_ r: DayRow) -> JSON {
    .object(Fields([
        ("id", .string(r.item.task.id)), ("kind", .string(r.item.kind.rawValue)), ("state", .string(r.item.state.rawValue)),
        ("subs", .array(r.subs.map { .string("\($0.task.id) \($0.state.rawValue)") })),
    ]))
}

private func compare(_ snap: Snapshot, _ views: Fields, today: DayKey, now: Double, _ what: Comment) {
    for (day, want) in views["days"]!.fields!.all.map({ ($0.key, $0.value.fields!) }) {
        let all = snap.dayRows(day, today: today)
        let (rows, groups) = snap.foldRushDone(day, all)
        #expect(rows.map { row($0).text } == want["rows"]!.array!.map(\.text), "\(what), \(day)")
        let folded = groups.map { g in
            JSON.object(Fields([("id", .string(g.id)), ("count", JSON(g.count)), ("rows", .array(g.rows.map(row)))])).text
        }
        #expect(folded == want["folded"]!.array!.map(\.text), "\(what), \(day)")
        #expect(snap.dayFinished(all) == want.bool("finished"), "\(what), \(day)")
        #expect(snap.specials(on: day).map(\.id) == strings(want["specials"]), "\(what), \(day)")
        let cd = snap.choreDay(day)
        let chores = want["chores"]?.fields
        #expect((cd == nil) == (chores == nil), "\(what), \(day)")
        if let cd, let chores {
            #expect(cd.items.map { "\($0.choreId) \(JSON($0.minutes).text) \($0.done)" } == strings(chores["items"]), "\(what), \(day)")
            #expect(cd.extra.map { "\($0.choreId) \(JSON($0.minutes).text)" } == strings(chores["extra"]), "\(what), \(day)")
            #expect(Chores.planDone(cd) == chores.bool("done"), "\(what), \(day)")
            #expect(Chores.allClean(cd) == chores.bool("clean"), "\(what), \(day)")
        }
    }
    #expect(snap.openLines(now: now).map { line in line.task.id + (line.project.map { " " + $0.id } ?? "") } == strings(views["open"]), "\(what)")
    #expect(snap.tasks.filter { snap.isOpenToday($0, today) }.map(\.id).sorted() == strings(views["openToday"]), "\(what)")
    #expect(snap.tasks.filter { snap.isWaiting($0) }.map(\.id).sorted() == strings(views["waiting"]), "\(what)")
    let parts = views["parts"]!.fields!
    for t in snap.tasks { #expect(snap.openSubtasks(t.id).map(\.id) == strings(parts[t.id]), "\(what)") }
    let rush = views["rush"]!.array!.map { $0.fields! }
    #expect(snap.rushProjects.map(\.id) == rush.map { $0.string("id")! }, "\(what)")
    for (p, want) in zip(snap.rushProjects, rush) {
        let q = snap.rushQueue(p.id)
        #expect(q.queue.map(\.id) == strings(want["queue"]), "\(what)")
        #expect(q.tops.map(\.id) == strings(want["tops"]), "\(what)")
        #expect(q.waiting.map(\.id) == strings(want["waiting"]), "\(what)")
        #expect(Snapshot.rushDaysLeft(p, today) == Int(want.number("left")!), "\(what)")
    }
    let training = views["training"]!.array!.map { $0.fields! }
    #expect(snap.liveExercises.map(\.id) == training.map { $0.string("id")! }, "\(what)")
    for (e, want) in zip(snap.liveExercises, training) {
        let rest: (String?) -> String = { without in
            let r = snap.rest(of: e, today: today, without: without)
            return JSON.array([.string(r.state.rawValue), JSON(r.daysLeft), r.since.map { JSON($0) } ?? .null]).text
        }
        let aim: (DayKey?) -> String = { before in
            let a = snap.aim(for: e, before: before)
            return JSON.array([a.weight.map { JSON($0) } ?? .null, JSON(a.reps), JSON(a.sets)]).text
        }
        #expect(rest(nil) == want["rest"]!.text, "\(what)")
        #expect(rest(snap.lifts(of: e.id).last { $0.day == today }?.id) == want["restBefore"]!.text, "\(what)")
        #expect(aim(nil) == want["aim"]!.text, "\(what)")
        #expect(aim(today) == want["aimBefore"]!.text, "\(what)")
        #expect([Training.step(e, 40), Training.step(e, 100)] == want["step"]!.array!.map { $0.number! }, "\(what)")
    }
    #expect(snap.pendingNames == strings(views["names"]), "\(what)")
    #expect(snap.deadlinesAhead(from: today).map(\.id) == strings(views["deadlines"]), "\(what)")
}
