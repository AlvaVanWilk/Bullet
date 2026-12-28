// What is read from the words of a task, and the ids of records
// (src/lib/bang.ts, src/lib/ids.ts).

import Foundation

public enum Words {
    private static func isBang(_ c: Character) -> Bool { c == "!" || c == "！" }

    /// An exclamation mark written with a task (in front, at the end or on its own) means
    /// important, and is taken off the words. One inside a word stays.
    public static func readBang(_ text: String) -> (text: String, important: Bool) {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        var s = Substring(t)
        var found = false
        // in front
        if let first = s.first, isBang(first) {
            s = s.drop(while: isBang).drop(while: \.isWhitespace)
            found = true
        }
        // at the end
        if let last = s.last, isBang(last) {
            while let c = s.last, isBang(c) { s.removeLast() }
            while let c = s.last, c.isWhitespace { s.removeLast() }
            found = true
        }
        // on their own
        var out: [Character] = []
        let chars = Array(s)
        var i = 0
        while i < chars.count {
            if isBang(chars[i]), i == 0 || chars[i - 1].isWhitespace {
                var j = i
                while j < chars.count, isBang(chars[j]) { j += 1 }
                if j == chars.count || chars[j].isWhitespace {
                    i = j
                    found = true
                    continue
                }
            }
            out.append(chars[i])
            i += 1
        }
        guard found else { return (t, false) }
        // two or more spaces in a row become one
        var clean = ""
        var gap = ""
        for c in out {
            if c.isWhitespace { gap.append(c); continue }
            clean += gap.count >= 2 ? " " : gap
            gap = ""
            clean.append(c)
        }
        clean = clean.trimmingCharacters(in: .whitespacesAndNewlines)
        return clean.isEmpty ? (t, false) : (clean, true)
    }
}

public enum Ids {
    /// Only what Google Calendar allows in the id of an event (base32hex).
    private static let alphabet = Array("0123456789abcdefghijklmnopqrstuv")

    public static func new() -> String {
        String((0..<16).map { _ in alphabet[Int.random(in: 0..<32)] })
    }

    /// The same id for the same text on every device.
    public static func stable(_ prefix: String, _ text: String) -> String {
        var a: UInt32 = 2_166_136_261
        var b: UInt32 = 5381
        for c in text.utf16 {
            a = (a ^ UInt32(c)) &* 16_777_619
            b = (b &* 33) ^ UInt32(c)
        }
        return prefix + hex(a) + hex(b)
    }

    private static func hex(_ n: UInt32) -> String {
        let s = String(n, radix: 16)
        return String(repeating: "0", count: 8 - s.count) + s
    }

    /// One id per task and day: written into a day on two devices, it is one entry.
    public static func entry(_ taskId: String, _ day: DayKey) -> String { stable("e", "\(taskId)|\(day)") }
    public static func choreDay(_ day: DayKey) -> String { "choreday-\(day)" }
    public static func choreTick(_ day: DayKey, _ choreId: String) -> String { "choretick-\(day)-\(choreId)" }
}
