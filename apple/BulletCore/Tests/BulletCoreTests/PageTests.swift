// The lines of a day as the widgets and the Watch show them.

import Foundation
import Testing
@testable import BulletCore

private func journal(_ records: String...) -> Store {
    let store = Store(clock: { 1_798_455_600_000 })
    store.apply(records.map { Record(try! JSON.parse(Data($0.utf8)))! })
    return store
}

private let today = "2026-12-28"

private func task(_ id: String, _ rest: String = "") -> String {
    #"{"id":"\#(id)","type":"task","updatedAt":1,"text":"\#(id)","createdAt":\#(id.count)\#(rest)}"#
}

private func entry(_ id: String, _ rest: String = "") -> String {
    #"{"id":"e\#(id)","type":"entry","updatedAt":1,"taskId":"\#(id)","day":"2026-12-28","createdAt":\#(id.count)\#(rest)}"#
}

@Test func aDayLineByLine() {
    let store = journal(
        task("a"), entry("a"),
        task("bb", #","doneAt":5,"doneDay":"2026-12-28""#), entry("bb"),
        task("ccc", #","pending":{"who":"Lena","since":1}"#), entry("ccc"),
        task("dddd", #","parentId":"a""#),
        task("haushalt", #","smart":"haushalt""#), entry("haushalt"),
        #"{"id":"choreday-2026-12-28","type":"choreday","updatedAt":1,"day":"2026-12-28","due":2,"items":[{"choreId":"c1","minutes":15,"done":false}],"extra":[]}"#,
        #"{"id":"c1","type":"chore","updatedAt":1,"name":"Bad","every":1,"unit":"wochen","min":15,"max":15,"createdAt":1}"#,
        #"{"id":"s1","type":"special","updatedAt":1,"text":"Hilde","date":"1950-12-28","yearly":true,"createdAt":1}"#
    )
    let page = store.snapshot().page(of: today, today: today)
    #expect(page.lines.map(\.text) == ["a", "dddd", "bb", "ccc", "haushalt", "Bad"])
    #expect(page.lines.map(\.isIndented) == [false, true, false, false, false, true])
    #expect(page.open == 3)
    #expect(!page.isFinished)
    #expect(page.specials == ["Hilde"])

    // little room: what is done goes first, then the parts are folded away, then the last ones go
    let fits: (Int) -> [String] = { page.fitting($0).lines.map { $0.folded > 0 ? "\($0.text) +\($0.folded)" : $0.text } }
    #expect(fits(6).count == 6)
    #expect(fits(5) == ["a", "dddd", "ccc", "haushalt", "Bad"])
    #expect(fits(4) == ["a", "dddd", "ccc", "haushalt +1"])
    #expect(fits(3) == ["a +1", "ccc", "haushalt +1"])
    #expect(fits(2) == ["a +1"])
    #expect([5, 4, 3, 2, 0].map { page.fitting($0).more } == [0, 0, 0, 1, 3])
}

@Test func theHouseholdSaysWhatThereIs() {
    let day: (String) -> [DayLine] = { rest in
        journal(task("haushalt", #","smart":"haushalt""#), entry("haushalt"),
                #"{"id":"choreday-2026-12-28","type":"choreday","updatedAt":1,"day":"2026-12-28","items":[],"extra":[]\#(rest)}"#)
            .snapshot().page(of: today, today: today).lines
    }
    let note: ([DayLine]) -> String? = { lines in
        if case .household(_, _, let note) = lines[0].what { return note }
        return nil
    }
    #expect(note(day("")) == "alles sauber!")
    #expect(note(day(#","due":2"#)) == "Heute passt nichts in die Zeit (30 Minuten).")
    #expect(note(day(#","skipped":["c9"]"#)) == "Für heute ist nichts eingeplant.")
}

@Test func aSpurtShowsTheNextThree() {
    let store = journal(
        ##"{"id":"p","type":"project","updatedAt":1,"name":"Weihnachten","icon":"tannenbaum","color":"#7a2f3a","createdAt":1,"rush":{"until":"2026-12-30","since":1}}"##,
        task("a", #","projectId":"p""#), task("bb", #","projectId":"p""#), task("ccc", #","projectId":"p","important":true"#),
        task("dddd", #","projectId":"p""#), task("eeeee", #","projectId":"p","pending":{"who":"Jo","since":1}"#)
    )
    let box = store.snapshot().page(of: today, today: today).rushes[0]
    #expect(box.next.map(\.id) == ["ccc", "a", "bb"])
    #expect(box.more == 1 && box.waiting.map(\.id) == ["eeeee"] && !box.isOver)
    #expect(box.until == "bis Mi 30.12. · noch 3 Tage")

    // ticked there: one line for all of it
    for id in ["ccc", "a"] { store.done(id, on: today) }
    let page = store.snapshot().page(of: today, today: today)
    #expect(page.lines.map(\.text) == ["Weihnachten · 2 erledigt"])
    #expect(!page.isFinished)
}

@Test func coloursAndHandwriting() {
    var s = Settings()
    #expect(Look.cover(s) == Tint("#2c3a52") && Look.cover(s).isDark)
    s.cover = "leinen"
    #expect(!Look.cover(s).isDark)
    s.cover = "#102030"
    #expect(Look.cover(s) == Tint("#102030"))
    s.font = "gaegu"
    #expect(Look.font(s).name == "Gaegu-Regular")
    s.font = "gibt es nicht"
    #expect(Look.font(s).key == "patrick")
    #expect(Tint("rot") == nil)
}

@Test func whatWasDictated() {
    #expect(Words.spoken("Milch kaufen.") == "Milch kaufen")
    #expect(Words.spoken("  Wichtig: Steuer   abgeben ") == "! Steuer abgeben")
    #expect(Words.spoken("wichtig Oma anrufen.") == "! Oma anrufen")
    #expect(Words.spoken("Wichtiges sortieren") == "Wichtiges sortieren")
    #expect(Words.spoken("und so weiter...") == "und so weiter...")
    #expect(Words.spoken("wichtig") == "")
    #expect(Words.spoken(" ") == "")
}

@Test func someoneInTheWords() {
    #expect(Words.someone(in: "Frage an Claude wegen der Uhr") == "Claude")
    #expect(Words.someone(in: "Bücher von Müller-Lüdenscheidt zurück") == "Müller-Lüdenscheidt")
    #expect(Words.someone(in: "Brot für Oma") == "Oma")
    #expect(Words.someone(in: "Farbe anrühren von hand") == nil)
}
