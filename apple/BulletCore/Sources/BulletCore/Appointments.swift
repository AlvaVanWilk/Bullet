// The appointments of the next days from Google Calendar, as the page shows them
// (src/google/events.ts): asked for with a short-lived key the server hands out, from the
// calendars chosen in the settings. Kept on the device, to be there without a network too.

import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public struct Appointment: Codable, Equatable, Identifiable, Sendable {
    public var id: String
    public var title: String
    /// a day ("2026-12-28") for whole days, a moment ("2026-12-28T09:00:00+01:00") otherwise
    public var start: String
    public var end: String
    public var allDay: Bool
    /// a birthday, a holiday …
    public var special: Bool
    /// "<calendar>|series:<id>" of one that repeats
    public var series: String?

    public var from: Date? { allDay ? Days.date(start) : Self.moment(start) }
    public var to: Date? { allDay ? Days.date(end) : Self.moment(end) }

    static func moment(_ s: String) -> Date? {
        let f = ISO8601DateFormatter()
        if let d = f.date(from: s) { return d }
        f.formatOptions.insert(.withFractionalSeconds)
        return f.date(from: s)
    }

    /// Whether it falls on a day (whole-day ones end the day before their end).
    public func isOn(_ day: DayKey) -> Bool {
        if allDay { return start <= day && day < end }
        guard let from, let to, let dayStart = Days.date(day), let dayEnd = Days.date(Days.add(day, 1)) else { return false }
        return from < dayEnd && (to > dayStart || (from == to && from >= dayStart))
    }

    public func isPast(_ now: Date) -> Bool {
        guard let to else { return false }
        return to <= now
    }

    /// "9:30", or nothing for whole days and what began before the day.
    public func time(on day: DayKey, in zone: TimeZone = .current) -> String? {
        guard !allDay, let from, Days.key(from, in: zone) == day else { return nil }
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = zone
        let c = cal.dateComponents([.hour, .minute], from: from)
        return "\(c.hour!):\(c.minute! < 10 ? "0" : "")\(c.minute!)"
    }
}

/// The appointments fetched last, and for which days.
public struct Appointments: Codable, Equatable, Sendable {
    public var person: String
    public var from: DayKey
    /// the first day not asked for any more
    public var until: DayKey
    public var fetchedAt: Date
    public var list: [Appointment]

    /// Those of a day, without the ones hidden in Bullet.
    public func on(_ day: DayKey, hidden: Set<String> = []) -> [Appointment] {
        list.filter { $0.isOn(day) && !hidden.contains($0.id) && !hidden.contains($0.series ?? "") }.stableSorted { a, b in
            if a.allDay != b.allDay { return a.allDay }
            let (x, y) = (a.from ?? .distantPast, b.from ?? .distantPast)
            return x != y ? x < y : a.title < b.title
        }
    }

    // --- kept on the device ----------------------------------------------------------------

    private static func file(_ folder: URL) -> URL { folder.appendingPathComponent("termine.json") }

    /// What was fetched last for this person.
    public static func kept(in folder: URL, for person: String?) -> Appointments? {
        guard let data = try? Data(contentsOf: file(folder)), let a = try? JSONDecoder().decode(Appointments.self, from: data), a.person == person else { return nil }
        return a
    }

    public func keep(in folder: URL) {
        if let data = try? JSONEncoder().encode(self) { try? data.write(to: Self.file(folder), options: .atomic) }
    }

    public static func forget(in folder: URL) { try? FileManager.default.removeItem(at: file(folder)) }

    // --- from Google -----------------------------------------------------------------------

    /// What a calendar is for: "termine", "besonderes" or "aus" (as roleOf on the page).
    static func role(of calendar: Fields, _ settings: Settings) -> String {
        let id = calendar.string("id") ?? ""
        if id.isEmpty || id == settings.bulletCalendarId { return "aus" }
        if let chosen = settings.calendars[id] { return chosen }
        if id.contains("#contacts@") || id.contains("#holiday@") { return "besonderes" }
        return calendar.bool("primary") || calendar.bool("selected") ? "termine" : "aus"
    }

    static func appointment(_ event: Fields, calendar: String, role: String) -> Appointment? {
        guard event.string("status") != "cancelled", event.string("eventType") != "workingLocation",
              let id = event.string("id"), let from = event["start"]?.fields, let to = event["end"]?.fields,
              let start = from.string("date") ?? from.string("dateTime"), let end = to.string("date") ?? to.string("dateTime")
        else { return nil }
        let declined = event["attendees"]?.array?.contains { a in
            a.fields.map { $0.bool("self") && $0.string("responseStatus") == "declined" } ?? false
        }
        if declined == true { return nil }
        let title = (event.string("summary") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return Appointment(
            id: "\(calendar)|\(id)", title: title.isEmpty ? "(ohne Titel)" : title, start: start, end: end,
            allDay: from.string("date") != nil, special: role == "besonderes" || event.string("eventType") == "birthday",
            series: event.string("recurringEventId").map { "\(calendar)|series:\($0)" }
        )
    }

    /// Fetched anew for some days from a day on.
    public static func fetch(_ access: Access, _ settings: Settings, from day: DayKey, days: Int, through server: Server = Server()) async throws -> Appointments {
        let key = try await server.googleKey(access)
        let until = Days.add(day, days)
        let google = "https://www.googleapis.com/calendar/v3"
        let calendars = try await server.google(key, "\(google)/users/me/calendarList", ["minAccessRole": "reader", "maxResults": "250"])
        var list: [Appointment] = []
        let times = ISO8601DateFormatter()
        for calendar in calendars {
            let role = Self.role(of: calendar, settings)
            guard role != "aus", let id = calendar.string("id"), let from = Days.date(day), let to = Days.date(until) else { continue }
            let name = id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? id
            let events = try await server.google(key, "\(google)/calendars/\(name)/events", [
                "singleEvents": "true", "orderBy": "startTime", "maxResults": "250",
                "timeMin": times.string(from: from), "timeMax": times.string(from: to),
            ])
            list += events.compactMap { Self.appointment($0, calendar: id, role: role) }
        }
        return Appointments(person: access.person, from: day, until: until, fetchedAt: Date(), list: list)
    }
}
