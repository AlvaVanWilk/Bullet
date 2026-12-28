// Days are "YYYY-MM-DD" keys, weeks run from Monday to Sunday (src/lib/dates.ts).
// Reckoned with whole days, never with clock times: no trouble when the clocks change.

import Foundation

public typealias DayKey = String

public enum Days {
    public static let weekdays = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"]
    public static let weekdaysShort = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]

    /// The day a moment falls on, where the person is.
    public static func key(_ date: Date, in zone: TimeZone = .current) -> DayKey {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = zone
        let c = cal.dateComponents([.year, .month, .day], from: date)
        return key(year: c.year ?? 1970, month: c.month ?? 1, day: c.day ?? 1)
    }

    static func key(year: Int, month: Int, day: Int) -> DayKey {
        let y = String(year), m = String(month), d = String(day)
        return String(repeating: "0", count: max(0, 4 - y.count)) + y + (m.count < 2 ? "-0" : "-") + m + (d.count < 2 ? "-0" : "-") + d
    }

    public static func parts(_ key: DayKey) -> (year: Int, month: Int, day: Int) {
        let p = key.split(separator: "-").map { Int($0) ?? 1 }
        return p.count == 3 ? (p[0], p[1], p[2]) : (1970, 1, 1)
    }

    /// Days since 1970-01-01 (Howard Hinnant's days_from_civil).
    public static func number(_ key: DayKey) -> Int {
        let (y0, m, d) = parts(key)
        let y = m <= 2 ? y0 - 1 : y0
        let era = (y >= 0 ? y : y - 399) / 400
        let yoe = y - era * 400
        let doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
        return era * 146_097 + doe - 719_468
    }

    static func key(number n: Int) -> DayKey {
        let z = n + 719_468
        let era = (z >= 0 ? z : z - 146_096) / 146_097
        let doe = z - era * 146_097
        let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
        let mp = (5 * doy + 2) / 153
        let d = doy - (153 * mp + 2) / 5 + 1
        let m = mp + (mp < 10 ? 3 : -9)
        return key(year: yoe + era * 400 + (m <= 2 ? 1 : 0), month: m, day: d)
    }

    public static func add(_ key: DayKey, _ n: Int) -> DayKey { self.key(number: number(key) + n) }

    /// How many days from one day to another.
    public static func between(_ a: DayKey, _ b: DayKey) -> Int { number(b) - number(a) }

    /// 0 = Monday … 6 = Sunday (1970-01-01 was a Thursday)
    public static func weekday(_ key: DayKey) -> Int { ((number(key) + 3) % 7 + 7) % 7 }

    public static func monday(of key: DayKey) -> DayKey { add(key, -weekday(key)) }

    /// ISO 8601 week number: the week belongs to the year its Thursday is in.
    public static func isoWeek(_ key: DayKey) -> Int {
        let thursday = add(monday(of: key), 3)
        let first = self.key(year: parts(thursday).year, month: 1, day: 1)
        return between(first, thursday) / 7 + 1
    }

    public static func weekdayName(_ key: DayKey) -> String { weekdays[weekday(key)] }
    public static func weekdayShort(_ key: DayKey) -> String { weekdaysShort[weekday(key)] }
    public static func dayNumber(_ key: DayKey) -> String { String(parts(key).day) }
    /// "Mi 23.12."
    public static func short(_ key: DayKey) -> String {
        let p = parts(key)
        return "\(weekdayShort(key)) \(p.day).\(p.month)."
    }

    /// A moment on a day, where the person is.
    public static func date(_ key: DayKey, hour: Int = 0, minute: Int = 0, in zone: TimeZone = .current) -> Date? {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = zone
        let p = parts(key)
        return cal.date(from: DateComponents(year: p.year, month: p.month, day: p.day, hour: hour, minute: minute))
    }
}
