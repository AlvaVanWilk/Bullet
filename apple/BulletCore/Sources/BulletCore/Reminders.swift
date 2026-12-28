// Reminders of deadlines, given by the device itself: the evening before, the day
// itself, or both. Which ones there are to be follows from the journal alone.

import Foundation

/// What a device reminds of (kept on the device, not in the journal: only this one rings).
public struct ReminderChoice: Codable, Equatable, Sendable {
    /// the evening before
    public var eve = false
    /// the day itself
    public var day = false
    /// "HH:MM"
    public var eveAt = "18:00"
    public var dayAt = "08:00"

    public init() {}
    public var any: Bool { eve || day }
}

public struct Reminder: Equatable, Identifiable, Sendable {
    public enum When: String, Sendable { case eve, day, pushed }
    public var id: String { "deadline-\(taskId)-\(when.rawValue)" }
    public var taskId: String
    public var text: String
    public var when: When
    public var at: Date
    /// whom the task waits on
    public var who: String?

    public var line: String {
        let what = switch when {
        case .eve: "Deadline morgen"
        case .day: "Deadline heute"
        case .pushed: "auf heute geschoben"
        }
        return who.map { "\(what) · wartet auf \($0)" } ?? what
    }
}

extension Snapshot {
    /// The reminders still to come, the next first (iOS keeps 64 of an app).
    public func reminders(_ choice: ReminderChoice, now: Date, in zone: TimeZone = .current, limit: Int = 60) -> [Reminder] {
        guard choice.any else { return [] }
        let moment = { (day: DayKey, at: String) -> Date? in
            let p = at.split(separator: ":").compactMap { Int($0) }
            return p.count == 2 ? Days.date(day, hour: p[0], minute: p[1], in: zone) : nil
        }
        var out: [Reminder] = []
        for t in tasks where !t.deleted && t.doneAt == nil && !isWaiting(t) {
            guard let deadline = t.deadline, !deadline.isEmpty else { continue }
            let add = { (when: Reminder.When, day: DayKey, at: String) in
                guard let date = moment(day, at), date > now else { return }
                out.append(Reminder(taskId: t.id, text: t.text, when: when, at: date, who: t.pending?.who))
            }
            if choice.eve { add(.eve, Days.add(deadline, -1), choice.eveAt) }
            if choice.day {
                if t.deferredOn != deadline { add(.day, deadline, choice.dayAt) }
                // pushed on to the next day: that is when it comes up again
                if let from = t.deferredOn, from >= deadline { add(.pushed, Days.add(from, 1), choice.dayAt) }
            }
        }
        return Array(out.stableSorted { a, b in a.at != b.at ? a.at < b.at : a.taskId < b.taskId }.prefix(limit))
    }
}
