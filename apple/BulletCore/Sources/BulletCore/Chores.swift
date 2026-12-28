// The household (src/lib/chores.ts): chores with a rhythm and a length, and what
// is planned for a day.

import Foundation

public enum Chores {
    /// The rhythm of a chore in days (a month counts 30).
    static func interval(_ c: Chore) -> Double {
        max(1, jsRound(c.every)) * (c.unit == "monate" ? 30 : c.unit == "wochen" ? 7 : 1)
    }

    /// How due a chore is on a day: 1 when its rhythm has just run, more the longer it is overdue.
    static func urgency(_ c: Chore, _ day: DayKey) -> Double {
        guard let last = c.lastDone else { return 100 }
        let span = max(1, jsRound(interval(c) * min(1, max(0.1, c.lastShare ?? 1))))
        return Double(Days.between(last, day)) / span
    }

    /// Which due chore comes first: twice as much for one that is worse to leave undone ("!").
    static func priority(_ c: Chore, _ day: DayKey) -> Double { urgency(c, day) * (c.important ? 2 : 1) }

    static func budget(_ settings: Settings, _ day: DayKey, _ cd: ChoreDay?) -> Double {
        if let own = cd?.budget { return own }
        let i = Days.weekday(day)
        return i < settings.choreMinutes.count ? settings.choreMinutes[i] : 30
    }

    static func due(_ chores: [Chore], _ day: DayKey) -> [Chore] {
        chores.filter { !$0.deleted && urgency($0, day) >= 1 && $0.lastDone != day }
            .stableSorted { a, b in
                let pa = priority(a, day), pb = priority(b, day)
                if pa != pb { return pa > pb }
                return a.createdAt != b.createdAt ? a.createdAt < b.createdAt : a.id < b.id
            }
    }

    /// The plan of a day (see planChores in the web app): every due chore that still fits, as
    /// short as it may be, then the time left in steps of five minutes to who needs it most.
    static func plan(_ chores: [Chore], _ day: DayKey, budget: Double, keep: [ChoreItem], skipped: [String]) -> [ChoreItem] {
        var plan = keep
        var left = budget - keep.reduce(0) { $0 + $1.minutes }
        let taken = Set(keep.map(\.choreId) + skipped)
        var chosen: [(at: Int, full: Double, weight: Double)] = []
        for c in due(chores, day) {
            if taken.contains(c.id) || c.min > left { continue }
            plan.append(ChoreItem(choreId: c.id, minutes: c.min, done: false))
            chosen.append((plan.count - 1, max(c.min, c.max), priority(c, day)))
            left -= c.min
        }
        while true {
            var best: (at: Int, full: Double, weight: Double)?
            var bestScore = 0.0
            for x in chosen {
                let step = min(5, x.full - plan[x.at].minutes)
                if step <= 0 || step > left { continue }
                let score = x.weight * (1 - plan[x.at].minutes / x.full)
                if score > bestScore { best = x; bestScore = score }
            }
            guard let best else { break }
            let step = min(5, best.full - plan[best.at].minutes)
            plan[best.at].minutes += step
            left -= step
        }
        return plan
    }

    /// Done this day for so many minutes: its share of the full length.
    static func share(_ c: Chore, _ minutes: Double) -> Double {
        let full = max(c.min, c.max)
        return full > 0 ? min(1, minutes / full) : 1
    }

    /// Everything in the plan ticked, or nothing was due when it was planned. (Due but none
    /// fitting the time, or all of it left out, is not done: it is only nothing for today.)
    public static func planDone(_ cd: ChoreDay?) -> Bool {
        guard let cd, cd.planned else { return false }
        return cd.items.isEmpty ? allClean(cd) : cd.items.allSatisfy(\.done)
    }

    /// Planned, nothing in the plan, and nothing was due: "alles sauber!".
    public static func allClean(_ cd: ChoreDay?) -> Bool {
        guard let cd, cd.planned else { return false }
        return cd.items.isEmpty && (cd.due ?? 0) == 0 && cd.skipped.isEmpty
    }

    /// Planned, but nothing in the plan: why, in a few words (nil: all clean, or something is in it).
    static func emptyPlan(_ cd: ChoreDay?, budget: Double) -> String? {
        guard let cd, cd.planned, cd.items.isEmpty, !allClean(cd) else { return nil }
        return (cd.due ?? 0) > 0 ? "Heute passt nichts in die Zeit (\(JSON(budget).text) Minuten)." : "Für heute ist nichts eingeplant."
    }
}

extension Snapshot {
    /// A day of the household as it is seen: its plan with what of it is ticked, and what was
    /// done besides. Nil while nothing was planned or ticked.
    public func choreDay(_ day: DayKey) -> ChoreDay? {
        // a chore deleted meanwhile leaves the plan, unless it was done
        let gone = Set(chores.filter(\.deleted).map(\.id))
        let stored = choreDays.first { !$0.deleted && $0.day == day }
        var ticks: [String: ChoreTick] = [:]
        var order: [String] = []
        for t in choreTicks where !t.deleted && t.day == day {
            if ticks.updateValue(t, forKey: t.choreId) == nil { order.append(t.choreId) }
        }
        if stored == nil && ticks.isEmpty { return nil }
        var cd = stored ?? ChoreDay(day: day, planned: false)
        let had = cd.extra
        cd.items = cd.items.map { i in
            var i = i
            let tick = ticks[i.choreId]
            i.done = tick?.done ?? i.done
            i.before = tick?.before ?? i.before
            return i
        }.filter { $0.done || !gone.contains($0.choreId) }
        let planned = Set(cd.items.map(\.choreId))
        cd.extra = had.filter { !planned.contains($0.choreId) && ticks[$0.choreId] == nil && $0.done }
            + order.compactMap { ticks[$0] }.filter { !planned.contains($0.choreId) && $0.done }
                .map { ChoreItem(choreId: $0.choreId, minutes: $0.minutes, done: true, before: $0.before) }
        cd.planned = stored != nil
        return cd
    }
}
