// A day as the small screens show it (the widgets, the Watch): line by line what stands on
// the page (src/ui/WeekView.tsx), and the final spurts under it.

import Foundation

public struct DayLine: Identifiable, Equatable, Sendable {
    public enum What: Equatable, Sendable {
        /// a task with its box, or a part of the one above it
        case task(DayItem, part: Bool)
        /// the smart task: its house instead of a box, and what there is to say when nothing stands under it
        case household(DayItem, clean: Bool, note: String?)
        /// a chore under it, or one done besides
        case chore(ChoreItem, Chore, besides: Bool)
        /// what was ticked in a final spurt, all in one
        case folded(RushGroup)
    }

    public var id: String
    public var what: What
    /// its picture stands before the box (not under a task: there it stands before that)
    public var project: Project?
    /// its colour is a blot after the words
    public var category: Category?
    /// parts folded away under it, because there is little room (see `fitting`)
    public var folded = 0

    /// A box still to tick.
    public var isOpen: Bool {
        switch what {
        case .task(let item, _): item.state == .open
        case .chore(let item, _, _): !item.done
        case .household, .folded: false
        }
    }

    /// Nothing to do here any more (or for now): the first to go where there is little room.
    var isOver: Bool {
        switch what {
        case .task(let item, _): item.state != .open && item.state != .pending
        case .chore(let item, _, _): item.done
        case .household(let item, let clean, _): item.state == .done || clean
        case .folded: true
        }
    }

    public var text: String {
        switch what {
        case .task(let item, _), .household(let item, _, _): item.task.text
        case .chore(_, let chore, _): chore.name
        case .folded(let group): "\(group.project.name) · \(group.count) erledigt"
        }
    }

    public var isIndented: Bool {
        switch what {
        case .task(_, let part): part
        case .chore(_, _, let besides): !besides
        case .household, .folded: false
        }
    }
}

/// A final spurt under today: the one to do now, the two after it, and how many more.
public struct RushBox: Identifiable, Equatable, Sendable {
    public var project: Project
    /// the next ones (at most three), the first is "jetzt"
    public var next: [Task]
    public var more: Int
    public var waiting: [Task]
    /// "bis Mi 23.12. · noch 4 Tage"
    public var until: String
    /// its time has run out
    public var isOver: Bool
    public var id: String { project.id }
}

public struct DayPage: Equatable, Sendable {
    public var day: DayKey
    public var lines: [DayLine]
    /// everything done that stood open in the day: "geschafft ✓"
    public var isFinished: Bool
    /// what is special on the day
    public var specials: [String]
    /// (only today)
    public var rushes: [RushBox]

    /// How many boxes are still to tick.
    public var open: Int { lines.count { $0.isOpen } }

    /// The lines there is room for: what is over goes first, then the parts are folded away
    /// under their task, then the last ones go; and how many open ones are not seen.
    public func fitting(_ room: Int) -> (lines: [DayLine], more: Int) {
        guard lines.count > room else { return (lines, 0) }
        var left = lines
        let hasParts = { (i: Int) in i + 1 < left.count && left[i + 1].isIndented }
        while left.count > room, let i = left.indices.first(where: { left[$0].isOver && (left[$0].isIndented || !hasParts($0)) }) { left.remove(at: i) }
        while left.count > room, let end = left.lastIndex(where: \.isIndented), let head = left[..<end].lastIndex(where: { !$0.isIndented }) {
            left[head].folded = end - head
            left.removeSubrange(head + 1...end)
        }
        // the last line says how many more there are
        let shown = left.count > room ? Array(left.prefix(max(0, room - 1))) : left
        return (shown, left.dropFirst(shown.count).reduce(0) { $0 + ($1.isOpen ? 1 : 0) + $1.folded })
    }
}

extension Snapshot {
    public func page(of day: DayKey, today: DayKey) -> DayPage {
        let all = dayRows(day, today: today)
        let (rows, groups) = foldRushDone(day, all)
        let cd = choreDay(day)
        var lines: [DayLine] = []
        for row in rows {
            if row.item.task.isHousehold {
                lines += household(row.item, cd, day)
                continue
            }
            let task = row.item.task
            lines.append(DayLine(id: row.item.id, what: .task(row.item, part: false), project: project(task.projectId), category: category(task.categoryId)))
            lines += row.subs.map { DayLine(id: $0.id, what: .task($0, part: true)) }
        }
        lines += groups.map { DayLine(id: "rush-\($0.id)", what: .folded($0), project: $0.project) }
        for i in cd?.extra ?? [] {
            if let c = known(i) { lines.append(DayLine(id: "extra-\(i.choreId)", what: .chore(i, c, besides: true))) }
        }
        return DayPage(
            day: day, lines: lines, isFinished: dayFinished(all), specials: specials(on: day).map(\.text),
            rushes: day == today ? rushProjects.map { rushBox($0, today) } : []
        )
    }

    /// (also one deleted meanwhile, if it was done on the day)
    private func known(_ i: ChoreItem) -> Chore? { chores.first { $0.id == i.choreId } }

    private func household(_ item: DayItem, _ cd: ChoreDay?, _ day: DayKey) -> [DayLine] {
        let clean = Chores.allClean(cd)
        let note = clean ? "alles sauber!" : Chores.emptyPlan(cd, budget: Chores.budget(settings, day, cd))
        return [DayLine(id: item.id, what: .household(item, clean: clean, note: note))] + (cd?.items ?? []).compactMap { i in
            known(i).map { DayLine(id: "chore-\(i.choreId)", what: .chore(i, $0, besides: false)) }
        }
    }

    public func rushBox(_ p: Project, _ today: DayKey) -> RushBox {
        let q = rushQueue(p.id)
        let left = Self.rushDaysLeft(p, today)
        let until = p.rush.map { Days.short($0.until) } ?? ""
        return RushBox(
            project: p, next: Array(q.queue.prefix(3)), more: max(0, q.queue.count - 3), waiting: q.waiting,
            until: left > 1 ? "bis \(until) · noch \(left) Tage" : left == 1 ? "bis heute · letzter Tag" : "Die Zeit bis \(until) ist um.",
            isOver: left < 1
        )
    }
}
