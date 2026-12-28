// All records at one moment, read into values, in the order they came in.

import Foundation

public final class Snapshot {
    public internal(set) var tasks: [Task] = []
    public internal(set) var entries: [Entry] = []
    public internal(set) var categories: [Category] = []
    public internal(set) var projects: [Project] = []
    public internal(set) var specials: [Special] = []
    public internal(set) var chores: [Chore] = []
    public internal(set) var choreDays: [ChoreDay] = []
    public internal(set) var choreTicks: [ChoreTick] = []
    public internal(set) var exercises: [Exercise] = []
    public internal(set) var lifts: [Lift] = []
    /// keys of the appointments not to be shown (one, or all of a series)
    public internal(set) var hidden: Set<String> = []
    public internal(set) var settings = Settings()

    /// every task by its id, deleted ones too
    public private(set) lazy var tasksById: [String: Task] = Dictionary(tasks.map { ($0.id, $0) }, uniquingKeysWith: { _, b in b })
    /// the entries of each task that still stand
    public private(set) lazy var entriesByTask: [String: [Entry]] = Dictionary(grouping: entries.filter { !$0.deleted }, by: \.taskId)

    public init() {}

    public func task(_ id: String?) -> Task? {
        guard let id, let t = tasksById[id], !t.deleted else { return nil }
        return t
    }
    public func project(_ id: String?) -> Project? { id.flatMap { id in projects.first { $0.id == id && !$0.deleted } } }
    public func category(_ id: String?) -> Category? { id.flatMap { id in categories.first { $0.id == id && !$0.deleted } } }
    public func exercise(_ id: String?) -> Exercise? { id.flatMap { id in exercises.first { $0.id == id && !$0.deleted } } }
    public func chore(_ id: String?) -> Chore? { id.flatMap { id in chores.first { $0.id == id && !$0.deleted } } }
}

extension Array {
    /// Sorted, and what is equal keeps its order (as in JavaScript).
    func stableSorted(_ before: (Element, Element) -> Bool) -> [Element] {
        enumerated().sorted { a, b in
            if before(a.element, b.element) { return true }
            if before(b.element, a.element) { return false }
            return a.offset < b.offset
        }.map(\.element)
    }
}

/// As Math.round: halves go up, below zero too.
func jsRound(_ x: Double) -> Double {
    let down = x.rounded(.down)
    return x - down >= 0.5 ? down + 1 : down
}
