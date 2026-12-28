// A final spurt ("Endspurt", src/lib/rush.ts): the tasks of a small project one
// after the other, the one to do now first.

import Foundation

public struct RushQueue: Equatable, Sendable {
    /// to do, in order: the parts of a task (still open) right before it
    public var queue: [Task]
    /// the tasks the queue is made of (no parts), in order
    public var tops: [Task]
    /// lying with someone else: not in the queue
    public var waiting: [Task]
}

extension Snapshot {
    /// The final spurts going on.
    public var rushProjects: [Project] {
        projects.filter { !$0.deleted && $0.doneAt == nil && $0.rush != nil }
            .stableSorted { a, b in a.rush!.since != b.rush!.since ? a.rush!.since < b.rush!.since : a.createdAt < b.createdAt }
    }

    public func rushQueue(_ projectId: String) -> RushQueue {
        let open = tasks.filter { $0.projectId == projectId && !$0.deleted && $0.smart == nil && $0.doneAt == nil && $0.parked == nil && !isWaiting($0) }
        let todo = open.filter { $0.pending == nil }
        // the part of a task lying with someone else can still be done: it stands for itself
        let tops = todo.filter { t in
            guard let id = t.parentId, let p = tasksById[id] else { return true }
            return p.deleted || p.doneAt != nil || p.pending != nil || p.projectId != projectId
        }.stableSorted(Self.inQueue)
        let queue = tops.flatMap { t in todo.filter { $0.parentId == t.id }.stableSorted(byCreated) + [t] }
        return RushQueue(queue: queue, tops: tops, waiting: open.filter { $0.pending != nil })
    }

    /// By the place given by hand (from 1 on); without one, an important task comes before all of
    /// these, any other after them. At the same place important first, then by deadline, then as written.
    private static func inQueue(_ a: Task, _ b: Task) -> Bool {
        let place: (Task) -> Double = { $0.rank ?? ($0.important ? 0.5 : .infinity) }
        if place(a) != place(b) { return place(a) < place(b) }
        if a.important != b.important { return a.important }
        if a.deadline != b.deadline {
            guard let da = a.deadline else { return false }
            guard let db = b.deadline else { return true }
            return da < db
        }
        return byCreated(a, b)
    }

    /// The rows of a day, with those ticked in a final spurt taken out and put together per
    /// project (a single one stays a row). What was written into the day by hand stays there,
    /// except on the day its project was finished: then all of it goes into the line.
    public func foldRushDone(_ day: DayKey, _ rows: [DayRow]) -> (rows: [DayRow], groups: [RushGroup]) {
        let live = Dictionary(projects.filter { !$0.deleted }.map { ($0.id, $0) }, uniquingKeysWith: { _, b in b })
        let written = Dictionary(entries.filter { !$0.deleted && $0.day == day }.map { ($0.taskId, $0) }, uniquingKeysWith: { _, b in b })
        /// the project under whose line a row is folded
        let project: (DayRow) -> Project? = { row in
            // never fold away something still to do
            guard row.item.state == .done, row.subs.allSatisfy({ $0.state == .done }) else { return nil }
            let task = row.item.task
            if let own = live[task.projectId ?? ""], let at = own.doneAt, Days.key(Date(timeIntervalSince1970: at / 1000)) == day { return own }
            // (a deadline shown by itself has its entry, too, when it was ticked in the spurt)
            guard let entry = row.item.entry ?? written[task.id], entry.retro else { return nil }
            return live[entry.rush ?? task.projectId ?? ""]
        }
        var groups: [RushGroup] = []
        var others: [(row: DayRow, project: String?)] = []
        for row in rows {
            let p = project(row)
            others.append((row, p?.id))
            guard let p else { continue }
            if let i = groups.firstIndex(where: { $0.project.id == p.id }) { groups[i].rows.append(row) } else { groups.append(RushGroup(project: p, rows: [row])) }
        }
        groups.removeAll { $0.count < 2 }
        let folded = Set(groups.map(\.id))
        return (others.filter { $0.project.map { !folded.contains($0) } ?? true }.map(\.row), groups)
    }

    /// Days left of the spurt, today included (1 = the last day; 0 or less: over).
    public static func rushDaysLeft(_ p: Project, _ today: DayKey) -> Int {
        guard let until = p.rush?.until else { return 0 }
        return Days.between(today, until) + 1
    }
}

/// What was ticked in the final spurt of a project on a day: one line of that day.
public struct RushGroup: Identifiable, Equatable, Sendable {
    public var project: Project
    public var rows: [DayRow]
    /// how many tasks, their parts included
    public var count: Int { rows.reduce(0) { $0 + 1 + $1.subs.count } }
    public var id: String { project.id }
}

enum Rush {
    /// The place for a task written into the spurt now: with "!" the very front, otherwise none (the end).
    static func rankForNew(_ tops: [Task], important: Bool) -> Double? {
        important ? min(1, tops.map { $0.rank ?? 1 }.min() ?? 1) - 1 : nil
    }
}
