// A record as it is kept and sent (see src/lib/model.ts): all its fields, also
// those this app does not know. The kinds the native apps work with are read
// into plain values below.

import Foundation

public struct Record: Equatable, Sendable {
    public private(set) var fields: Fields
    public let id: String
    public let type: String
    public private(set) var updatedAt: Double
    public private(set) var deleted: Bool

    public init?(_ fields: Fields) {
        guard let id = fields.string("id"), let type = fields.string("type"), let at = fields.number("updatedAt") else { return nil }
        self.fields = fields
        self.id = id
        self.type = type
        updatedAt = at
        deleted = fields.bool("deleted")
    }

    public init?(_ json: JSON) {
        guard let fields = json.fields else { return nil }
        self.init(fields)
    }

    /// A field changed (or taken out, with nil).
    mutating func set(_ key: String, _ value: JSON?) {
        fields[key] = value
        if key == "updatedAt" { updatedAt = value?.number ?? updatedAt }
        if key == "deleted" { deleted = value?.bool ?? false }
    }

    public var json: JSON { .object(fields) }

    /// Last writer wins, record by record; a tie is settled by the text, the same on every device.
    public func isNewer(than other: Record?) -> Bool {
        guard let other else { return true }
        if updatedAt != other.updatedAt { return updatedAt > other.updatedAt }
        return other.json.text.utf16.lexicographicallyPrecedes(json.text.utf16)
    }
}

// --- the kinds of records, as values -----------------------------------------------------

public struct Pending: Equatable, Sendable {
    public var who: String
    public var since: Double
}

public struct Task: Identifiable, Equatable, Sendable {
    public struct ByParent: Equatable, Sendable { public var at: Double; public var was: String }

    public let id: String
    public var text: String
    public var categoryId: String?
    public var important: Bool
    public var deadline: DayKey?
    public var createdAt: Double
    public var doneAt: Double?
    public var doneDay: DayKey?
    public var note: String?
    public var after: [String]
    public var deferredOn: DayKey?
    public var parked: Double?
    public var projectId: String?
    public var next: Bool
    public var areaId: String?
    public var parentId: String?
    public var pending: Pending?
    /// on whom it waited last (`since`: when that was written)
    public var waitedOn: Pending?
    public var byParent: ByParent?
    public var rank: Double?
    /// "haushalt" plans the chores of the day it is written into
    public var smart: String?
    /// carries a photo or a transfer (the paper clip)
    public var clip: Bool
    public var deleted: Bool

    public var isHousehold: Bool { smart == "haushalt" }

    init(_ r: Record) {
        let f = r.fields
        id = r.id
        text = f.string("text") ?? ""
        categoryId = f.string("categoryId")
        important = f.bool("important")
        deadline = f.string("deadline")
        createdAt = f.number("createdAt") ?? 0
        doneAt = f.number("doneAt")
        doneDay = f.string("doneDay")
        note = f.string("note").flatMap { $0.isEmpty ? nil : $0 }
        after = f["after"]?.array?.compactMap(\.string) ?? []
        deferredOn = f.string("deferredOn")
        // 0 counts as none, as everywhere in the web app
        parked = f.number("parked").flatMap { $0 == 0 ? nil : $0 }
        projectId = f.string("projectId").flatMap { $0.isEmpty ? nil : $0 }
        next = f.bool("next")
        areaId = f.string("areaId")
        parentId = f.string("parentId").flatMap { $0.isEmpty ? nil : $0 }
        pending = f["pending"]?.fields.map { Pending(who: $0.string("who") ?? "", since: $0.number("since") ?? 0) }
        waitedOn = f["waitedOn"]?.fields.map { Pending(who: $0.string("who") ?? "", since: $0.number("at") ?? 0) }
        byParent = f["byParent"]?.fields.map { ByParent(at: $0.number("at") ?? 0, was: $0.string("was") ?? "") }
        rank = f.number("rank")
        smart = f.string("smart")
        clip = !(f["photos"]?.array ?? []).isEmpty || f["pay"]?.fields != nil
        deleted = r.deleted
    }
}

public struct Entry: Identifiable, Equatable, Sendable {
    public let id: String
    public var taskId: String
    public var day: DayKey
    public var createdAt: Double
    /// written in afterwards as done: unticked, it leaves the day again
    public var retro: Bool
    /// ticked in the final spurt of this project
    public var rush: String?
    public var deleted: Bool

    init(_ r: Record) {
        id = r.id
        taskId = r.fields.string("taskId") ?? ""
        day = r.fields.string("day") ?? ""
        createdAt = r.fields.number("createdAt") ?? 0
        retro = r.fields.bool("retro")
        rush = r.fields.string("rush")
        deleted = r.deleted
    }
}

public struct Category: Identifiable, Equatable, Sendable {
    public let id: String
    public var name: String
    public var color: String
    public var createdAt: Double
    public var deleted: Bool

    init(_ r: Record) {
        id = r.id
        name = r.fields.string("name") ?? ""
        color = r.fields.string("color") ?? ""
        createdAt = r.fields.number("createdAt") ?? 0
        deleted = r.deleted
    }
}

public struct Project: Identifiable, Equatable, Sendable {
    public struct Rush: Equatable, Sendable { public var until: DayKey; public var since: Double }

    public let id: String
    public var name: String
    public var icon: String
    public var color: String
    /// an icon the person drew: its strokes as SVG paths on 24 × 24
    public var drawing: [String]
    public var createdAt: Double
    public var doneAt: Double?
    public var categoryId: String?
    /// a final spurt ("Endspurt") till a day
    public var rush: Rush?
    public var deleted: Bool

    init(_ r: Record) {
        let f = r.fields
        id = r.id
        name = f.string("name") ?? ""
        icon = f.string("icon") ?? ""
        color = f.string("color") ?? ""
        drawing = f["drawing"]?.array?.compactMap(\.string) ?? []
        createdAt = f.number("createdAt") ?? 0
        doneAt = f.number("doneAt")
        categoryId = f.string("categoryId")
        rush = f["rush"]?.fields.map { Rush(until: $0.string("until") ?? "", since: $0.number("since") ?? 0) }
        deleted = r.deleted
    }
}

/// Something special on a day (a birthday …), maybe every year.
public struct Special: Identifiable, Equatable, Sendable {
    public let id: String
    public var text: String
    public var date: DayKey
    public var yearly: Bool
    public var createdAt: Double
    public var deleted: Bool

    init(_ r: Record) {
        id = r.id
        text = r.fields.string("text") ?? ""
        date = r.fields.string("date") ?? ""
        yearly = r.fields.bool("yearly")
        createdAt = r.fields.number("createdAt") ?? 0
        deleted = r.deleted
    }
}

public struct Chore: Identifiable, Equatable, Sendable {
    public let id: String
    public var name: String
    public var every: Double
    public var unit: String
    public var min: Double
    public var max: Double
    public var lastDone: DayKey?
    public var lastShare: Double?
    public var important: Bool
    public var createdAt: Double
    public var deleted: Bool

    init(_ r: Record) {
        let f = r.fields
        id = r.id
        name = f.string("name") ?? ""
        every = f.number("every") ?? 1
        unit = f.string("unit") ?? "wochen"
        min = f.number("min") ?? 15
        max = f.number("max") ?? 15
        lastDone = f.string("lastDone").flatMap { $0.isEmpty ? nil : $0 }
        lastShare = f.number("lastShare")
        important = f.bool("important")
        createdAt = f.number("createdAt") ?? 0
        deleted = r.deleted
    }
}

/// One chore on a day: planned (or done besides), for so many minutes, done or not.
public struct ChoreItem: Equatable, Sendable {
    public struct Before: Equatable, Sendable { public var lastDone: DayKey?; public var lastShare: Double }

    public var choreId: String
    public var minutes: Double
    public var done: Bool
    /// what the chore said before it was ticked (unticked, it is put back)
    public var before: Before?

    init(choreId: String, minutes: Double, done: Bool, before: Before? = nil) {
        self.choreId = choreId
        self.minutes = minutes
        self.done = done
        self.before = before
    }

    init(_ f: Fields) {
        choreId = f.string("choreId") ?? ""
        minutes = f.number("minutes") ?? 0
        done = f.bool("done")
        before = Self.before(f["before"])
    }

    static func before(_ json: JSON?) -> Before? {
        json?.fields.map { Before(lastDone: $0.string("lastDone"), lastShare: $0.number("lastShare") ?? 1) }
    }
}

public struct ChoreDay: Equatable, Sendable {
    public var id: String
    public var day: DayKey
    public var budget: Double?
    public var items: [ChoreItem]
    public var extra: [ChoreItem]
    public var skipped: [String]
    public var due: Double?
    /// (only in the view of a day) whether the smart task planned it
    public var planned = true
    public var deleted = false

    init(day: DayKey, planned: Bool) {
        id = Ids.choreDay(day)
        self.day = day
        items = []
        extra = []
        skipped = []
        self.planned = planned
    }

    init(_ r: Record) {
        let f = r.fields
        id = r.id
        day = f.string("day") ?? ""
        budget = f.number("budget")
        items = f["items"]?.array?.compactMap { $0.fields.map(ChoreItem.init) } ?? []
        extra = f["extra"]?.array?.compactMap { $0.fields.map(ChoreItem.init) } ?? []
        skipped = f["skipped"]?.array?.compactMap(\.string) ?? []
        due = f.number("due")
        deleted = r.deleted
    }
}

public struct ChoreTick: Equatable, Sendable {
    public let id: String
    public var day: DayKey
    public var choreId: String
    public var done: Bool
    public var minutes: Double
    public var before: ChoreItem.Before?
    public var deleted: Bool

    init(_ r: Record) {
        let f = r.fields
        id = r.id
        day = f.string("day") ?? ""
        choreId = f.string("choreId") ?? ""
        done = f.bool("done")
        minutes = f.number("minutes") ?? 0
        before = ChoreItem.before(f["before"])
        deleted = r.deleted
    }
}

/// A machine or an exercise of the training.
public struct Exercise: Identifiable, Equatable, Sendable {
    public let id: String
    public var name: String
    /// "stufe": the weight is a level of the machine, not kilos
    public var unit: String?
    public var note: String?
    public var muscles: [String]
    public var icon: String?
    public var createdAt: Double
    public var deleted: Bool

    public var isLevel: Bool { unit == "stufe" }

    init(_ r: Record) {
        let f = r.fields
        id = r.id
        name = f.string("name") ?? ""
        unit = f.string("unit")
        note = f.string("note").flatMap { $0.isEmpty ? nil : $0 }
        muscles = f["muscles"]?.array?.compactMap(\.string) ?? []
        icon = f.string("icon")
        createdAt = f.number("createdAt") ?? 0
        deleted = r.deleted
    }
}

/// One time on a machine, with its sets.
public struct Lift: Identifiable, Equatable, Sendable {
    public struct Row: Equatable, Sendable {
        public var w: Double
        public var r: Double
        public init(w: Double, r: Double) { self.w = w; self.r = r }
    }

    public let id: String
    public var exerciseId: String
    public var day: DayKey
    public var weight: Double
    public var reps: Double
    public var sets: Double?
    public var rows: [Row]
    public var createdAt: Double
    public var deleted: Bool

    init(_ r: Record) {
        let f = r.fields
        id = r.id
        exerciseId = f.string("exerciseId") ?? ""
        day = f.string("day") ?? ""
        weight = f.number("weight") ?? 0
        reps = f.number("reps") ?? 0
        sets = f.number("sets")
        rows = f["rows"]?.array?.compactMap { $0.fields.map { Row(w: $0.number("w") ?? 0, r: $0.number("r") ?? 0) } } ?? []
        createdAt = f.number("createdAt") ?? 0
        deleted = r.deleted
    }
}

/// What the native apps need of the settings; the rest stays in the record untouched.
public struct Settings: Equatable, Sendable {
    public var font = "patrick"
    /// "zahl": 6 DIENSTAG, "tag": DIENSTAG 6
    public var dayFormat = "zahl"
    public var cover = "nachtblau"
    public var sounds = true
    public var hideDoneAfterDays: Double = 7
    public var listClearedAt: Double = 0
    public var choreMinutes: [Double] = [30, 30, 30, 30, 30, 30, 30]
    /// what each Google calendar is for ("termine", "besonderes", "aus"), where chosen
    public var calendars: [String: String] = [:]
    /// the calendar the page writes the deadlines into
    public var bulletCalendarId: String?

    public init() {}

    init(_ r: Record) {
        let f = r.fields
        font = f.string("font") ?? font
        dayFormat = f.string("dayFormat") ?? dayFormat
        cover = f.string("cover") ?? cover
        sounds = f["sounds"]?.bool ?? sounds
        hideDoneAfterDays = f.number("hideDoneAfterDays") ?? hideDoneAfterDays
        listClearedAt = f.number("listClearedAt") ?? listClearedAt
        choreMinutes = f["choreMinutes"]?.array?.compactMap(\.number) ?? choreMinutes
        for (id, role) in f["calendars"]?.fields?.all.map({ ($0.key, $0.value) }) ?? [] { calendars[id] = role.string }
        bulletCalendarId = f.string("bulletCalendarId")
    }
}
