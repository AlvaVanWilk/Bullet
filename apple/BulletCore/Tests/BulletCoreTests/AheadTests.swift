// What lies ahead: reminders of deadlines, appointments.

import Foundation
import Testing
@testable import BulletCore

private let berlin = TimeZone(identifier: "Europe/Berlin")!

private func record(_ text: String) -> Record { Record(try! JSON.parse(Data(text.utf8)))! }
private func task(_ id: String, _ more: String) -> Record {
    record(#"{"id":"\#(id)","type":"task","updatedAt":1,"text":"\#(id)","categoryId":null,"important":false,"createdAt":1,"doneAt":null,"doneDay":null,\#(more)}"#)
}

@Test func remindersComeFromTheJournal() {
    let store = Store()
    store.apply([
        task("steuer", #""deadline":"2026-12-30""#),
        task("post", #""deadline":"2026-12-28","deferredOn":"2026-12-28""#),
        task("erledigt", #""deadline":"2026-12-30""#),
        task("danach", #""deadline":"2026-12-30","after":["steuer"]"#),
        task("jana", #""deadline":"2026-12-31","pending":{"who":"Jana","since":1}"#),
        task("frei", #""deadline":null"#),
        task("alt", #""deadline":"2026-12-20""#),
    ])
    store.toggleDone("erledigt", on: "2026-12-27")
    let now = Days.date("2026-12-28", hour: 12, in: berlin)!
    var choice = ReminderChoice()
    #expect(store.snapshot().reminders(choice, now: now, in: berlin).isEmpty)
    choice.day = true
    #expect(store.snapshot().reminders(choice, now: now, in: berlin).map { "\($0.taskId) \($0.line)" } == [
        "post auf heute geschoben", "steuer Deadline heute", "jana Deadline heute · wartet auf Jana",
    ])
    choice.eve = true
    choice.eveAt = "17:30"
    let all = store.snapshot().reminders(choice, now: now, in: berlin)
    #expect(all.map(\.id) == ["deadline-post-pushed", "deadline-steuer-eve", "deadline-steuer-day", "deadline-jana-eve", "deadline-jana-day"])
    #expect(all[1].at == Days.date("2026-12-29", hour: 17, minute: 30, in: berlin))
    #expect(store.snapshot().reminders(choice, now: now, in: berlin, limit: 2).count == 2)
}

@Test func appointmentsAreReadAsOnThePage() throws {
    let store = Store()
    store.apply([
        record(#"{"id":"settings","type":"settings","updatedAt":1,"bulletCalendarId":"b@group","calendars":{"team":"aus","verein":"besonderes"}}"#),
        record(#"{"id":"h1","type":"hide","updatedAt":1,"key":"ich|series:chor","title":"Chor","when":"","createdAt":1}"#),
        record(#"{"id":"h2","type":"hide","updatedAt":1,"key":"ich|weg","title":"","when":"","createdAt":1,"deleted":true}"#),
    ])
    let snap = store.snapshot()
    let calendar = { (s: String) in try JSON.parse(Data(s.utf8)).fields! }
    #expect(Appointments.role(of: try calendar(#"{"id":"ich","primary":true}"#), snap.settings) == "termine")
    #expect(Appointments.role(of: try calendar(#"{"id":"team","selected":true}"#), snap.settings) == "aus")
    #expect(Appointments.role(of: try calendar(#"{"id":"verein"}"#), snap.settings) == "besonderes")
    #expect(Appointments.role(of: try calendar(#"{"id":"b@group","selected":true}"#), snap.settings) == "aus")
    #expect(Appointments.role(of: try calendar(#"{"id":"de#holiday@group"}"#), snap.settings) == "besonderes")
    #expect(Appointments.role(of: try calendar(#"{"id":"rest"}"#), snap.settings) == "aus")

    let read = { (s: String) in Appointments.appointment(try calendar(s), calendar: "ich", role: "termine") }
    let list = [
        try read(#"{"id":"arzt","summary":" Zahnarzt ","start":{"dateTime":"2026-12-28T15:15:00+01:00"},"end":{"dateTime":"2026-12-28T16:00:00+01:00"}}"#),
        try read(#"{"id":"chor_1","recurringEventId":"chor","summary":"Chor","start":{"dateTime":"2026-12-28T19:00:00+01:00"},"end":{"dateTime":"2026-12-28T21:00:00+01:00"}}"#),
        try read(#"{"id":"weg","start":{"dateTime":"2026-12-28T08:05:00+01:00"},"end":{"dateTime":"2026-12-28T09:00:00+01:00"}}"#),
        try read(#"{"id":"ferien","summary":"Ferien","start":{"date":"2026-12-24"},"end":{"date":"2026-12-29"}}"#),
        try read(#"{"id":"nein","summary":"Nein","start":{"date":"2026-12-28"},"end":{"date":"2026-12-29"},"attendees":[{"self":true,"responseStatus":"declined"}]}"#),
        try read(#"{"id":"abgesagt","status":"cancelled"}"#),
    ].compactMap { $0 }
    #expect(list.count == 4)
    let kept = Appointments(person: "a", from: "2026-12-28", until: "2026-12-30", fetchedAt: Date(), list: list)
    let day = kept.on("2026-12-28", hidden: snap.hidden)
    #expect(day.map(\.title) == ["Ferien", "(ohne Titel)", "Zahnarzt"])
    #expect(day.map { $0.time(on: "2026-12-28", in: berlin) } == [nil, "8:05", "15:15"])
    #expect(kept.on("2026-12-29").isEmpty)
    #expect(day[2].isPast(Days.date("2026-12-28", hour: 17, in: berlin)!))

    // kept on the device, for this person only
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("bullet-termine-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    kept.keep(in: folder)
    #expect(Appointments.kept(in: folder, for: "a") == kept)
    #expect(Appointments.kept(in: folder, for: "b") == nil)
    Appointments.forget(in: folder)
    #expect(Appointments.kept(in: folder, for: "a") == nil)
}
