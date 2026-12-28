// Training (src/lib/training.ts): which machine is rested, and what to aim for
// this time (double progression, 8–12 repetitions, 3 sets).

import Foundation

public struct Rest: Equatable, Sendable {
    public enum State: String, Sendable { case rest, due, free, new }
    public var state: State
    public var daysLeft: Int
    public var since: Int?
}

public struct Aim: Equatable, Sendable {
    /// the weight to try (nil: none yet, choose one)
    public var weight: Double?
    public var reps: Double
    public var sets: Int
}

public enum Training {
    private static let restDays: [String: Int] = [
        "beine": 3, "po": 3, "ruecken": 3, "brust": 3, "schultern": 2, "arme": 2, "bauch": 1, "ganz": 3, "ausdauer": 1,
    ]
    static let repLow = 8.0, repHigh = 12.0, setGoal = 3
    private static let endurance: Set<String> = ["laufband", "fahrrad", "crosstrainer", "matte"]
    private static let legs: Set<String> = ["beinpresse", "kniebeuge", "adduktor"]

    /// Whether two machines work the same muscles (one for the whole body shares with all but endurance).
    static func shares(_ a: Exercise, _ b: Exercise) -> Bool {
        if a.id == b.id { return true }
        let ma = Set(a.muscles), mb = Set(b.muscles)
        if ma.isEmpty || mb.isEmpty { return false }
        if (ma.contains("ganz") && mb.contains { $0 != "ausdauer" }) || (mb.contains("ganz") && ma.contains { $0 != "ausdauer" }) { return true }
        return !ma.isDisjoint(with: mb)
    }

    static func restNeed(_ e: Exercise) -> Int {
        max(1, e.muscles.isEmpty ? 2 : e.muscles.map { restDays[$0] ?? 2 }.max() ?? 2)
    }

    /// Minutes, levels: no weights to work up.
    public static func isEndurance(_ e: Exercise) -> Bool {
        e.isLevel || endurance.contains(e.icon ?? "") || e.muscles.contains("ausdauer")
    }

    /// How much more weight a step up is: about 5 %, in steps of 2.5 kg (legs 5 kg); 1 for levels.
    public static func step(_ e: Exercise, _ weight: Double) -> Double {
        if e.isLevel { return 1 }
        let unit = legs.contains(e.icon ?? "") ? 5.0 : 2.5
        return max(unit, jsRound(abs(weight) * 0.05 / unit) * unit)
    }

    /// A number as written in Germany: 22,5.
    public static func num(_ n: Double) -> String {
        let r = jsRound(n * 100) / 100
        let s = r == r.rounded() ? String(Int(r)) : String(describing: r)
        return s.replacingOccurrences(of: ".", with: ",").replacingOccurrences(of: "-", with: "−")
    }
}

extension Snapshot {
    /// The machines, in the order they were written down.
    public var liveExercises: [Exercise] {
        exercises.filter { !$0.deleted }.stableSorted { a, b in a.createdAt != b.createdAt ? a.createdAt < b.createdAt : a.id < b.id }
    }

    /// The times on a machine, oldest first.
    public func lifts(of exerciseId: String) -> [Lift] {
        lifts.filter { !$0.deleted && $0.exerciseId == exerciseId }
            .stableSorted { a, b in a.day != b.day ? a.day < b.day : a.createdAt < b.createdAt }
    }

    /// (`without`: a time that does not count, the one being written.)
    public func rest(of e: Exercise, today: DayKey, without: String? = nil) -> Rest {
        let need = Training.restNeed(e)
        let all = Dictionary(liveExercises.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        var lastShared: DayKey?
        var lastOwn: DayKey?
        for l in lifts where !l.deleted && l.id != without && l.day <= today {
            guard let other = all[l.exerciseId] else { continue }
            if other.id == e.id, l.day > lastOwn ?? "" { lastOwn = l.day }
            if Training.shares(e, other), l.day > lastShared ?? "" { lastShared = l.day }
        }
        let since = lastOwn.map { Days.between($0, today) }
        if let lastShared {
            let past = Days.between(lastShared, today)
            if past < need { return Rest(state: .rest, daysLeft: need - past, since: since) }
        }
        guard let since else { return Rest(state: .new, daysLeft: 0, since: nil) }
        return Rest(state: since >= need + 2 ? .due : .free, daysLeft: 0, since: since)
    }

    /// What to aim for: one change at a time (a set more, a repetition more, then a little more weight).
    /// With `before`, as it was before that day (today's own sets do not move the aim).
    public func aim(for e: Exercise, before day: DayKey? = nil) -> Aim {
        let all = lifts(of: e.id).filter { day == nil || $0.day < day! }
        guard let last = all.last else { return Aim(weight: nil, reps: 10, sets: 2) }
        let rows = last.rows.isEmpty ? Array(repeating: Lift.Row(w: last.weight, r: last.reps), count: max(0, Int(last.sets ?? 1))) : last.rows
        let sets = max(1, min(3, rows.count))
        if Training.isEndurance(e) { return Aim(weight: last.weight, reps: last.reps, sets: sets) }
        let top = last.weight
        let atTop = rows.filter { $0.w == top }
        if atTop.allSatisfy({ $0.r >= Training.repHigh }) {
            let w = jsRound((top + Training.step(e, top)) * 100) / 100
            return Aim(weight: top < 0 ? min(0, w) : w, reps: Training.repLow, sets: sets)
        }
        let least = atTop.map(\.r).min() ?? Training.repLow
        if sets < Training.setGoal {
            return Aim(weight: top, reps: max(Training.repLow, min(Training.repHigh, least)), sets: sets + 1)
        }
        return Aim(weight: top, reps: min(Training.repHigh, max(Training.repLow, least + 1)), sets: sets)
    }
}
