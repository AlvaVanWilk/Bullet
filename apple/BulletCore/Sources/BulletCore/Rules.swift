// What stands where: the rules of src/lib/logic.ts, as far as the native apps
// show it (a day, its boxes, the open lines of the master list).

import Foundation

/// open        empty box (today)
/// done        filled box, done on this day
/// doneBefore  the task was done on an earlier day
/// migrated    ">" in the box: the task went on to a later day
/// dropped     a line through the box: left undone, not carried on
/// pending     an hourglass in the box: it lies with someone else for now
public enum BoxState: String, Sendable { case open, done, doneBefore, migrated, dropped, pending }

public struct DayItem: Identifiable, Equatable, Sendable {
    public enum Kind: String, Sendable { case deadline, entry }
    public var id: String
    public var task: Task
    public var kind: Kind
    public var state: BoxState
    public var entry: Entry?
    /// a part that was not written into the day itself: it stands there only with its task
    public var isLoose = false
}

/// A task of a day and what stands under it, each with a box of its own.
public struct DayRow: Identifiable, Equatable, Sendable {
    public var item: DayItem
    public var subs: [DayItem]
    public var id: String { item.id }
}

func byCreated(_ a: Task, _ b: Task) -> Bool { a.createdAt != b.createdAt ? a.createdAt < b.createdAt : a.id < b.id }

/// The open lines of the master list: a task, or the next step of a project (with its project).
public struct ListLine: Identifiable, Equatable, Sendable {
    public var task: Task
    public var project: Project?
    public var id: String { task.id }
}

private let dayMs = 86_400_000.0

extension Snapshot {
    // --- a day ------------------------------------------------------------------------

    /// An open task waits while one of the tasks it comes after is still open.
    public func isWaiting(_ t: Task) -> Bool {
        guard t.doneAt == nil, !t.after.isEmpty else { return false }
        return t.after.contains { id in
            guard let m = tasksById[id] else { return false }
            return !m.deleted && m.doneAt == nil && m.id != t.id
        }
    }

    /// A deadline shows on its day and every following day until it is done.
    func deadlineShows(_ t: Task, on day: DayKey, today: DayKey) -> Bool {
        guard !t.deleted, let deadline = t.deadline, !deadline.isEmpty else { return false }
        if day < deadline || day > today { return false }
        if let done = t.doneDay, day > done { return false }
        return true
    }

    private func deadlineState(_ t: Task, _ day: DayKey, _ today: DayKey) -> BoxState {
        if t.doneDay == day { return .done }
        if day < today || t.deferredOn == day { return .migrated }
        return t.pending != nil ? .pending : .open
    }

    private func entryState(_ t: Task, _ entry: Entry, _ today: DayKey, laterEntry: Bool) -> BoxState {
        if let done = t.doneDay {
            if done == entry.day { return .done }
            return done < entry.day ? .doneBefore : .migrated
        }
        if entry.day >= today { return t.pending != nil ? .pending : .open }
        if laterEntry { return .migrated }
        return t.pending != nil ? .pending : .dropped
    }

    /// Deadlines first, then the tasks written into the day.
    public func dayItems(_ day: DayKey, today: DayKey) -> [DayItem] {
        let deadlines = tasks
            .filter { deadlineShows($0, on: day, today: today) && !isWaiting($0) }
            .stableSorted { a, b in a.deadline! != b.deadline! ? a.deadline! < b.deadline! : byCreated(a, b) }
            .map { DayItem(id: "d-\($0.id)", task: $0, kind: .deadline, state: deadlineState($0, day, today)) }
        let shown = Set(deadlines.map(\.task.id))
        let inOrder: (Entry, Entry) -> Bool = { a, b in a.createdAt != b.createdAt ? a.createdAt < b.createdAt : a.id < b.id }
        // one line per task (two entries of the same task in a day: from two devices, before entries had one id)
        var seen = Set<String>()
        let written = entries
            .filter { !$0.deleted && $0.day == day }
            .stableSorted { a, b in a.retro != b.retro ? !a.retro : inOrder(a, b) }
            .filter { seen.insert($0.taskId).inserted }
            .stableSorted(inOrder)
        let items = written.compactMap { entry -> DayItem? in
            guard let task = tasksById[entry.taskId], !task.deleted, !shown.contains(task.id) else { return nil }
            let later = (entriesByTask[task.id] ?? []).contains { $0.day > day }
            // the smart task of the household: done when its chores of the day are
            let state: BoxState = task.isHousehold
                ? (Chores.planDone(choreDay(day)) ? .done : day < today ? .dropped : .open)
                : entryState(task, entry, today, laterEntry: later)
            return DayItem(id: "e-\(entry.id)", task: task, kind: .entry, state: state, entry: entry)
        }
        return deadlines + items
    }

    /// Whether a task stands under another one: a part of it, in the same project (or both in
    /// none), its task still there.
    public func isSubtask(_ t: Task) -> Bool {
        guard let parent = task(t.parentId) else { return false }
        return parent.id != t.id && parent.projectId == t.projectId
    }

    /// The rows of a day as they are seen: parts of a task stand under it, also those not
    /// written into the day themselves (done on it, or still open today).
    public func dayRows(_ day: DayKey, today: DayKey) -> [DayRow] {
        let items = dayItems(day, today: today)
        let inDay = Dictionary(items.map { ($0.task.id, $0.task) }, uniquingKeysWith: { _, b in b })
        let under: (DayItem) -> Bool = { i in
            guard self.isSubtask(i.task), let parent = inDay[i.task.parentId!] else { return false }
            return !self.isSubtask(parent)
        }
        return items.filter { !under($0) }.map { item in
            let placed = items.filter { $0.task.parentId == item.task.id && under($0) }
                .stableSorted { byCreated($0.task, $1.task) }
            let loose = item.task.isHousehold ? [] : tasks
                .filter { !$0.deleted && $0.parentId == item.task.id && isSubtask($0) && inDay[$0.id] == nil }
                .filter { $0.doneDay == day || (day == today && $0.doneAt == nil) }
                .stableSorted(byCreated)
                .map { t in
                    DayItem(id: "s-\(t.id)", task: t, kind: .entry, state: t.doneDay == day ? .done : t.pending != nil ? .pending : .open, isLoose: true)
                }
            // both in the order they were written down
            return DayRow(item: item, subs: (placed + loose).stableSorted { byCreated($0.task, $1.task) })
        }
    }

    /// Whether everything that stood open in a day is done (and something was): "geschafft".
    /// While a final spurt still has something to do, what was ticked in it does not finish the
    /// day by itself. A household with nothing in its plan keeps nothing open.
    public func dayFinished(_ rows: [DayRow]) -> Bool {
        let idle: (DayItem) -> Bool = { i in
            guard i.task.isHousehold, i.state == .open, let entry = i.entry else { return false }
            return self.choreDay(entry.day)?.items.isEmpty ?? true
        }
        // (a part without an entry of its own came into the day with its task)
        let boxes = rows.filter { !idle($0.item) }.flatMap { r in
            [(r.item.state, r.item.entry)] + r.subs.map { ($0.state, $0.isLoose ? r.item.entry : $0.entry) }
        }
        let done = boxes.filter { $0.0 == .done }
        if done.isEmpty || boxes.contains(where: { $0.0 == .open }) { return false }
        return done.contains { $0.1?.retro != true } || !rushProjects.contains { !rushQueue($0.id).queue.isEmpty }
    }

    /// Whom things were given to before, the latest first (to pick again): also when nothing
    /// lies with them any more.
    public var pendingNames: [String] {
        var latest: [String: Pending] = [:]
        var order: [String] = []
        for p in tasks.flatMap({ $0.deleted ? [] : [$0.waitedOn, $0.pending] }) {
            guard let p else { continue }
            let who = p.who.trimmingCharacters(in: .whitespacesAndNewlines), key = who.lowercased()
            guard !key.isEmpty, (latest[key]?.since ?? -1) < p.since else { continue }
            if latest[key] == nil { order.append(key) }
            latest[key] = Pending(who: who, since: p.since)
        }
        return order.compactMap { latest[$0] }.stableSorted { $0.since > $1.since }.prefix(12).map(\.who)
    }

    /// Whether the task stands open in today's page (a deadline pushed to tomorrow does not).
    public func isOpenToday(_ t: Task, _ today: DayKey) -> Bool {
        if t.deleted || t.doneDay != nil { return false }
        if deadlineShows(t, on: today, today: today) { return t.deferredOn != today }
        return (entriesByTask[t.id] ?? []).contains { $0.day == today }
    }

    /// The parts of a task not done yet.
    public func openSubtasks(_ parentId: String) -> [Task] {
        tasks.filter { !$0.deleted && $0.parentId == parentId && $0.doneAt == nil && isSubtask($0) }.stableSorted(byCreated)
    }

    /// What is special on a day; yearly ones repeat (29 February falls on the 28th otherwise).
    public func specials(on day: DayKey) -> [Special] {
        let d = Days.parts(day)
        let leap = Days.parts(Days.add(Days.key(year: d.year, month: 2, day: 28), 1)).month == 2
        return specials.filter { sp in
            if sp.deleted { return false }
            if sp.date == day { return true }
            if !sp.yearly || sp.date > day { return false }
            let o = Days.parts(sp.date)
            guard o.month == d.month else { return false }
            return o.day == d.day || (o.month == 2 && o.day == 29 && !leap && d.day == 28)
        }.stableSorted { a, b in a.createdAt != b.createdAt ? a.createdAt < b.createdAt : a.id < b.id }
    }

    // --- the master list ---------------------------------------------------------------

    /// A task stays in the lists until some days after it was done, or until swept.
    func isVisibleInLists(doneAt: Double?, deleted: Bool, now: Double) -> Bool {
        if deleted { return false }
        guard let doneAt else { return true }
        if doneAt <= settings.listClearedAt { return false }
        return now - doneAt < settings.hideDoneAfterDays * dayMs
    }

    /// The task a freed task stands under: of those it came after, the one done last.
    private func anchor(of t: Task) -> String? {
        var best: Task?
        for id in t.after {
            guard let m = tasksById[id], !m.deleted, let done = m.doneAt, m.id != t.id else { continue }
            if best == nil || done > best!.doneAt! || (done == best!.doneAt! && m.id > best!.id) { best = m }
        }
        return best?.id
    }

    private func listRows(now: Double, _ include: (Task) -> Bool) -> [Task] {
        var below: [String: [Task]] = [:]
        var anchors: [String: String] = [:]
        var free: [Task] = []
        for t in tasks where !t.deleted {
            // in the beach chair: off the lists for now
            if !include(t) || isWaiting(t) || (t.parked != nil && t.doneAt == nil) { continue }
            free.append(t)
            if let a = anchor(of: t) {
                anchors[t.id] = a
                below[a, default: []].append(t)
            }
        }
        // what it came after is not in this list: it takes its own place
        let ids = Set(free.map(\.id))
        for (id, a) in anchors where !ids.contains(a) { anchors[id] = nil }
        var rows: [Task] = []
        var seen = Set<String>()
        func visit(_ t: Task) {
            guard seen.insert(t.id).inserted else { return }
            if isVisibleInLists(doneAt: t.doneAt, deleted: t.deleted, now: now) { rows.append(t) }
            for next in (below[t.id] ?? []).stableSorted(byCreated) { visit(next) }
        }
        free.filter { anchors[$0.id] == nil }.stableSorted(byCreated).forEach(visit)
        free.stableSorted(byCreated).forEach(visit)
        return rows
    }

    /// What is open in the master list, in its order: the household, the next step of each
    /// project, then the tasks.
    public func openLines(now: Double) -> [ListLine] {
        let live = projects.filter { !$0.deleted }.stableSorted { a, b in a.createdAt != b.createdAt ? a.createdAt < b.createdAt : a.id < b.id }
        let ids = Set(live.map(\.id))
        let rows = listRows(now: now) { t in
            if let p = t.projectId, ids.contains(p) { return false }
            // a part whose task is still open stands under it, not on a line of its own
            return !(isSubtask(t) && tasksById[t.parentId!]!.doneAt == nil)
        }.filter { $0.doneAt == nil }
        let steps = live.filter { $0.doneAt == nil }.compactMap { p -> ListLine? in
            tasks.filter { !$0.deleted && $0.projectId == p.id && $0.next && $0.doneAt == nil && $0.parked == nil && !isWaiting($0) }
                .stableSorted(byCreated).first.map { ListLine(task: $0, project: p) }
        }
        return rows.filter { $0.smart != nil }.map { ListLine(task: $0) } + steps + rows.filter { $0.smart == nil }.map { ListLine(task: $0) }
    }

    // --- deadlines to be reminded of ---------------------------------------------------

    /// Open deadlines from a day on, the next first (one waiting for another task only once it is its turn).
    public func deadlinesAhead(from day: DayKey) -> [Task] {
        tasks.filter { !$0.deleted && $0.doneAt == nil && ($0.deadline ?? "") >= day && !isWaiting($0) }
            .stableSorted { a, b in a.deadline! != b.deadline! ? a.deadline! < b.deadline! : byCreated(a, b) }
    }
}
