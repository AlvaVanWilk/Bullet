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

    /// Ranked ones first; the others important first, then by deadline, then as written.
    private static func inQueue(_ a: Task, _ b: Task) -> Bool {
        if let ra = a.rank, let rb = b.rank, ra != rb { return ra < rb }
        if (a.rank == nil) != (b.rank == nil) { return a.rank != nil }
        if a.important != b.important { return a.important }
        if a.deadline != b.deadline {
            guard let da = a.deadline else { return false }
            guard let db = b.deadline else { return true }
            return da < db
        }
        return byCreated(a, b)
    }

    /// Days left of the spurt, today included (1 = the last day; 0 or less: over).
    public static func rushDaysLeft(_ p: Project, _ today: DayKey) -> Int {
        guard let until = p.rush?.until else { return 0 }
        return Days.between(today, until) + 1
    }
}

enum Rush {
    /// The place of a task written into the spurt now: with "!" to the front, otherwise at the end.
    static func rankForNew(_ tops: [Task], important: Bool) -> Double? {
        let ranks = tops.compactMap(\.rank)
        if important { return (ranks.min() ?? 1) - 1 }
        return ranks.max().map { $0 + 1 }
    }
}
