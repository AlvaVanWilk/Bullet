// The records of a device and what is done with them: the same steps as in
// src/store/store.ts, so that a box ticked on the wrist leaves the same traces
// as one ticked on the page. Only what the native apps offer is here.

import Foundation

public final class Store {
    /// The kinds of records the native apps work with. The others (ideas, decoration …)
    /// belong to the page alone and are not kept here.
    public static let kinds: Set<String> = [
        "task", "entry", "category", "project", "special", "settings",
        "chore", "choreday", "choretick", "exercise", "lift", "hide",
    ]
    /// The one smart task of the household (the same id on every device).
    public static let choreTaskId = "haushalt"

    public private(set) var records: [String: Record] = [:]
    /// ids in the order they came in
    private var order: [String] = []
    /// ids changed here and not yet taken by the server
    public private(set) var dirty: [String] = []
    public private(set) var lastSeq: Double = 0
    /// goes up with every change
    public private(set) var version = 0

    private let clock: () -> Double
    private let newId: () -> String
    private var lastTick: Double = 0
    private var cache: (version: Int, snapshot: Snapshot)?

    public init(clock: @escaping () -> Double = { (Date().timeIntervalSince1970 * 1000).rounded(.down) },
                newId: @escaping () -> String = Ids.new) {
        self.clock = clock
        self.newId = newId
    }

    /// The day it is now.
    public var today: DayKey { Days.key(Date(timeIntervalSince1970: clock() / 1000)) }

    /// The time, but never the same twice: keeps the order of quick changes.
    private func now() -> Double {
        lastTick = max(clock(), lastTick + 1)
        return lastTick
    }

    // --- reading -----------------------------------------------------------------------

    public func snapshot() -> Snapshot {
        if let cache, cache.version == version { return cache.snapshot }
        let snap = Snapshot()
        for id in order {
            guard let r = records[id] else { continue }
            switch r.type {
            case "task": snap.tasks.append(Task(r))
            case "entry": snap.entries.append(Entry(r))
            case "category": snap.categories.append(Category(r))
            case "project": snap.projects.append(Project(r))
            case "special": snap.specials.append(Special(r))
            case "settings": snap.settings = Settings(r)
            case "chore": snap.chores.append(Chore(r))
            case "choreday": snap.choreDays.append(ChoreDay(r))
            case "choretick": snap.choreTicks.append(ChoreTick(r))
            case "exercise": snap.exercises.append(Exercise(r))
            case "lift": snap.lifts.append(Lift(r))
            case "hide": if !r.deleted, let key = r.fields.string("key") { snap.hidden.insert(key) }
            default: break
            }
        }
        cache = (version, snap)
        return snap
    }

    public func task(_ id: String?) -> Task? { live(id, "task").map(Task.init) }

    private func live(_ id: String?, _ type: String) -> Record? {
        guard let id, let r = records[id], r.type == type, !r.deleted else { return nil }
        return r
    }

    private var all: [Record] { order.compactMap { records[$0] } }

    // --- writing -----------------------------------------------------------------------

    private func put(_ record: Record) {
        var next = record
        next.set("updatedAt", JSON(max(now(), (records[record.id]?.updatedAt ?? 0) + 1)))
        if records.updateValue(next, forKey: next.id) == nil { order.append(next.id) }
        if !dirty.contains(next.id) { dirty.append(next.id) }
        version += 1
    }

    /// The record again with some fields changed.
    private func put(_ record: Record, _ patch: [(String, JSON)]) {
        var next = record
        for (key, value) in patch { next.set(key, value) }
        put(next)
    }

    private func create(_ pairs: [(String, JSON)]) -> Record {
        let r = Record(Fields(pairs))!
        put(r)
        return r
    }

    /// A new task at the end of the master list; an "!" written with it makes it important.
    @discardableResult
    public func addTask(_ text: String, projectId: String? = nil) -> Task? {
        let read = Words.readBang(text)
        guard !read.text.isEmpty else { return nil }
        // written into a project: it takes the project's category (deleted meanwhile: it stands in the list)
        let project = live(projectId, "project")
        let category = project?.fields.string("categoryId")
        var fields: [(String, JSON)] = [
            ("id", .string(newId())), ("type", .string("task")), ("updatedAt", JSON(0)), ("text", .string(read.text)),
            ("categoryId", JSON(category)), ("important", .bool(read.important)), ("deadline", .null),
            ("createdAt", JSON(now())), ("doneAt", .null), ("doneDay", .null),
        ]
        if let project { fields.append(("projectId", .string(project.id))) }
        return Task(create(fields))
    }

    /// Written straight into a day: a new task of the master list, standing in that day.
    @discardableResult
    public func addTask(_ text: String, on day: DayKey) -> Task? {
        guard let task = addTask(text) else { return nil }
        write(task.id, into: day)
        return task
    }

    /// A task of the list written into a day (nothing happens if it stands there).
    public func write(_ taskId: String, into day: DayKey) {
        guard let r = live(taskId, "task") else { return }
        // written into the day it was pushed away from: it is open there again
        if r.fields.string("deferredOn") == day { put(r, [("deferredOn", .null)]) }
        if stands(taskId, in: day) { return }
        putEntry(taskId, day, retro: false)
        // the smart task of the household plans its chores for the day it is written into
        if r.fields.string("smart") == "haushalt" { planChoreDay(day) }
    }

    private func stands(_ taskId: String, in day: DayKey) -> Bool {
        all.contains { $0.type == "entry" && !$0.deleted && $0.fields.string("taskId") == taskId && $0.fields.string("day") == day }
    }

    private func putEntry(_ taskId: String, _ day: DayKey, retro: Bool, rush: String? = nil) {
        var fields: [(String, JSON)] = [
            ("id", .string(Ids.entry(taskId, day))), ("type", .string("entry")), ("updatedAt", JSON(0)),
            ("taskId", .string(taskId)), ("day", .string(day)), ("createdAt", JSON(now())),
        ]
        if retro { fields.append(("retro", .bool(true))) }
        if let rush { fields.append(("rush", .string(rush))) }
        _ = create(fields)
    }

    /// Tick or untick a task on a day. Ticking the box of the day it is done on undoes it.
    public func toggleDone(_ taskId: String, on day: DayKey) {
        guard let r = live(taskId, "task") else { return }
        // the smart task of the household is never done itself: its box ticks its chores of the day
        if r.fields.string("smart") == "haushalt" {
            let cd = snapshot().choreDay(day)
            tickAllChores(on: day, !(cd.map { !$0.items.isEmpty && $0.items.allSatisfy(\.done) } ?? false))
            return
        }
        if r.fields.string("doneDay") == day {
            reopen(r)
            return
        }
        let doneAt = r.fields.number("doneAt")
        // done: it lies with nobody any more
        put(r, [("doneDay", .string(day)), ("doneAt", JSON(doneAt ?? now())), ("pending", .null), ("byParent", .null)])
        if doneAt == nil { passOnStep(taskId) }
    }

    /// Done (today), or open again.
    public func setDone(_ taskId: String, _ done: Bool, today: DayKey? = nil) {
        guard let r = live(taskId, "task"), (r.fields.number("doneAt") != nil) != done else { return }
        if done { toggleDone(taskId, on: today ?? self.today) } else { reopen(r) }
    }

    /// Done on a day: written into that day if it is not there yet, and ticked. Unticked
    /// there, it leaves the day again.
    public func done(_ taskId: String, on day: DayKey) {
        guard let r = live(taskId, "task"), r.fields.number("doneAt") == nil else { return }
        if !stands(taskId, in: day) {
            // ticked in a final spurt: in the day such ones are folded into one line
            let project = live(r.fields.string("projectId"), "project").map(Project.init)
            putEntry(taskId, day, retro: true, rush: project?.rush == nil ? nil : project?.id)
        }
        toggleDone(taskId, on: day)
    }

    /// Open again; a next step open again is the next step again.
    private func reopen(_ r: Record) {
        let doneDay = r.fields.string("doneDay")
        // what was done or given away together with it is taken back
        if let at = r.fields.number("doneAt") {
            for c in all where c.type == "task" && !c.deleted && c.fields.string("parentId") == r.id {
                guard let by = c.fields["byParent"]?.fields, by.number("at") == at else { continue }
                put(c, by.string("was") == "done"
                    ? [("doneAt", .null), ("doneDay", .null), ("byParent", .null)]
                    : [("pending", .null), ("byParent", .null)])
            }
        }
        // written in afterwards only as done: it leaves that day again
        for e in all where e.type == "entry" && !e.deleted && e.fields.bool("retro") {
            if e.fields.string("taskId") == r.id, e.fields.string("day") == doneDay { put(e, [("deleted", .bool(true))]) }
        }
        if r.fields.bool("next") { unmarkOtherSteps(r) }
        put(r, [("doneAt", .null), ("doneDay", .null)])
    }

    private func unmarkOtherSteps(_ r: Record) {
        for x in all where x.type == "task" && !x.deleted && x.id != r.id && x.fields.bool("next") && x.fields.number("doneAt") == nil {
            if x.fields.string("projectId") == r.fields.string("projectId") { put(x, [("next", .bool(false))]) }
        }
    }

    /// A task done frees what came after it. One that came after a next step of its project
    /// becomes the next step, if the project has none open; the oldest of them.
    private func passOnStep(_ doneId: String) {
        let snap = snapshot()
        let live = snap.tasks.filter { !$0.deleted }
        let afterStep: (Task) -> Bool = { t in
            t.after.contains { id in
                guard let mother = snap.task(id) else { return false }
                return mother.next && mother.doneAt != nil && mother.projectId == t.projectId
            }
        }
        let freed = live.filter { $0.projectId != nil && $0.doneAt == nil && $0.after.contains(doneId) && !snap.isWaiting($0) && afterStep($0) }
            .stableSorted { $0.createdAt < $1.createdAt }
        var given = Set<String>()
        for t in freed {
            let project = t.projectId!
            if given.contains(project) || live.contains(where: { $0.projectId == project && $0.next && $0.doneAt == nil }) { continue }
            given.insert(project)
            if let r = records[t.id] { put(r, [("next", .bool(true))]) }
        }
    }

    /// A deadline of today pushed on to tomorrow (">" in today's box), or back; the deadline itself stays.
    public func setDeferred(_ taskId: String, _ on: Bool, today: DayKey? = nil) {
        guard let r = live(taskId, "task") else { return }
        put(r, [("deferredOn", on ? .string(today ?? self.today) : .null)])
    }

    /// Lies with someone else for now ("wartet auf …"), or not any more (nil).
    public func setPending(_ taskId: String, _ who: String?) {
        guard let r = live(taskId, "task"), r.fields.number("doneAt") == nil else { return }
        let name = who?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let pending: JSON
        if name.isEmpty {
            pending = .null
        } else if let had = r.fields["pending"], had.fields?.string("who") == name {
            pending = had
        } else {
            pending = .object(Fields([("who", .string(name)), ("since", JSON(now()))]))
        }
        // (the name is offered again, also when nothing lies with them any more)
        let named: [(String, JSON)] = name.isEmpty ? [] : [("waitedOn", .object(Fields([("who", .string(name)), ("at", JSON(now()))])))]
        put(r, [("pending", pending), ("byParent", .null)] + named)
    }

    public enum Settling: String, Sendable { case done, pending, open }

    /// A task was done while some of its parts were open: each is done too, waits on
    /// someone, or stays open. Opened again, the task takes back what happened here.
    public func settleSubtasks(of parentId: String, _ choices: [(id: String, choice: Settling)], who: String = "") {
        guard let parent = live(parentId, "task"), let at = parent.fields.number("doneAt") else { return }
        let by: (String) -> [(String, JSON)] = { was in [("byParent", .object(Fields([("at", JSON(at)), ("was", .string(was))])))] }
        for (id, choice) in choices {
            switch choice {
            case .done:
                toggleDone(id, on: parent.fields.string("doneDay") ?? today)
                if let t = live(id, "task") { put(t, by("done")) }
            case .pending:
                // one waiting already keeps whom it waits on
                if who.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || live(id, "task")?.fields["pending"]?.fields != nil { continue }
                setPending(id, who)
                if let t = live(id, "task") { put(t, by("pending")) }
            case .open:
                if let t = live(id, "task"), t.fields["pending"]?.fields != nil { put(t, [("pending", .null), ("byParent", .null)]) }
            }
        }
    }

    /// A task written into a spurt: at the end of its queue, with "!" at the front.
    @discardableResult
    public func addRushTask(_ projectId: String, _ text: String) -> Task? {
        guard let task = addTask(text, projectId: projectId) else { return nil }
        let tops = snapshot().rushQueue(projectId).tops.filter { $0.id != task.id }
        if let rank = Rush.rankForNew(tops, important: task.important), let r = records[task.id] { put(r, [("rank", JSON(rank))]) }
        return self.task(task.id)
    }

    // --- the household -----------------------------------------------------------------

    /// Plans the chores of a day anew: what is done stays, the rest is chosen again.
    private func planChoreDay(_ day: DayKey) {
        let snap = snapshot()
        let id = Ids.choreDay(day)
        let stored = live(id, "choreday")
        let cd = stored.map(ChoreDay.init)
        let skipped = cd?.skipped ?? []
        let view = snap.choreDay(day)
        // (what was done besides is not planned once more)
        let items = Chores.plan(snap.chores, day, budget: Chores.budget(snap.settings, day, cd),
                                keep: (view?.items ?? []).filter(\.done), skipped: skipped + (view?.extra ?? []).map(\.choreId))
        let due = Chores.due(snap.chores, day).filter { !skipped.contains($0.id) }.count
        let base = stored ?? Record(Fields([
            ("id", .string(id)), ("type", .string("choreday")), ("updatedAt", JSON(0)), ("day", .string(day)),
            ("items", .array([])), ("extra", .array([])), ("skipped", .array([])),
        ]))!
        // only what is planned and for how long: whether it is done is in the ticks
        put(base, [
            ("due", JSON(due)),
            ("items", .array(items.map { .object(Fields([("choreId", .string($0.choreId)), ("minutes", JSON($0.minutes)), ("done", .bool(false))])) })),
            ("extra", .array([])),
        ])
    }

    /// A chore ticked (or unticked) on a day: in its plan, or done besides. Each tick is a record of its own.
    public func tickChore(_ choreId: String, on day: DayKey, _ done: Bool) {
        let view = snapshot().choreDay(day)
        let item = view?.items.first { $0.choreId == choreId } ?? view?.extra.first { $0.choreId == choreId }
        guard let r = live(choreId, "chore") else { return }
        let chore = Chore(r)
        let before: (ChoreItem.Before?) -> JSON = { b in
            b.map { .object(Fields([("lastDone", JSON($0.lastDone)), ("lastShare", JSON($0.lastShare))])) } ?? .null
        }
        let tick: (Double, ChoreItem.Before?) -> Void = { minutes, was in
            _ = self.create([
                ("id", .string(Ids.choreTick(day, choreId))), ("type", .string("choretick")), ("updatedAt", JSON(0)), ("day", .string(day)),
                ("choreId", .string(choreId)), ("done", .bool(done)), ("minutes", JSON(minutes)), ("before", before(was)),
            ])
        }
        if done {
            if item?.done == true { return }
            let minutes = item?.minutes ?? max(chore.min, chore.max)
            tick(minutes, .init(lastDone: chore.lastDone, lastShare: chore.lastShare ?? 1))
            // a day before the one it was last done on does not set it back
            if chore.lastDone == nil || chore.lastDone! <= day {
                put(r, [("lastDone", .string(day)), ("lastShare", JSON(Chores.share(chore, minutes)))])
            }
        } else {
            guard let item, item.done else { return }
            if let was = item.before, chore.lastDone == day {
                put(r, [("lastDone", JSON(was.lastDone)), ("lastShare", JSON(was.lastShare))])
            }
            tick(item.minutes, nil)
        }
    }

    /// All chores of the day's plan ticked (or unticked).
    public func tickAllChores(on day: DayKey, _ done: Bool) {
        for i in snapshot().choreDay(day)?.items ?? [] where i.done != done { tickChore(i.choreId, on: day, done) }
    }

    // --- training ----------------------------------------------------------------------

    /// One set more of today's time on a machine (the first one starts the time). The time sums
    /// its sets up: the heaviest weight, the most repetitions at it, how many sets.
    @discardableResult
    public func addSet(_ liftId: String?, exerciseId: String, on day: DayKey, weight w: Double, reps r: Double) -> Lift? {
        guard live(exerciseId, "exercise") != nil, w.isFinite, r > 0 else { return nil }
        let base = live(liftId, "lift")
        let rows = (base.map(Lift.init)?.rows ?? []) + [Lift.Row(w: jsRound(w * 100) / 100, r: jsRound(r))]
        let start = base ?? Record(Fields([
            ("id", .string(newId())), ("type", .string("lift")), ("updatedAt", JSON(0)), ("exerciseId", .string(exerciseId)),
            ("day", .string(day)), ("createdAt", JSON(now())),
        ]))!
        put(start, Self.summed(rows))
        return records[start.id].map(Lift.init)
    }

    /// A set taken back from a time (the last one gone: the time is gone).
    public func removeSet(_ liftId: String, at index: Int) {
        guard let r = live(liftId, "lift"), r.fields["rows"]?.array != nil else { return }
        let rows = Lift(r).rows.enumerated().filter { $0.offset != index }.map(\.element)
        put(r, rows.isEmpty ? [("deleted", .bool(true))] : Self.summed(rows))
    }

    private static func summed(_ rows: [Lift.Row]) -> [(String, JSON)] {
        let top = rows.map(\.w).max() ?? 0
        return [
            ("weight", JSON(top)), ("reps", JSON(rows.filter { $0.w == top }.map(\.r).max() ?? 0)), ("sets", JSON(rows.count)),
            ("rows", .array(rows.map { .object(Fields([("w", JSON($0.w)), ("r", JSON($0.r))])) })),
        ]
    }

    // --- sync and storage --------------------------------------------------------------

    /// Records from elsewhere; the newer version of each wins. True if anything changed.
    @discardableResult
    public func apply(_ incoming: [Record]) -> Bool {
        var any = false
        for r in incoming where Self.kinds.contains(r.type) && r.isNewer(than: records[r.id]) {
            if records.updateValue(r, forKey: r.id) == nil { order.append(r.id) }
            dirty.removeAll { $0 == r.id }
            any = true
        }
        if any { version += 1 }
        return any
    }

    public var pendingChanges: [Record] { dirty.compactMap { records[$0] } }

    /// After a sync: forget the changes the server took, unless they changed again meanwhile.
    public func acknowledge(_ sent: [Record], seq: Double) {
        for r in sent where records[r.id]?.updatedAt == r.updatedAt { dirty.removeAll { $0 == r.id } }
        lastSeq = seq
    }

    /// Everything of this device forgotten (signed out, or someone else signed in).
    public func clear() {
        records = [:]
        order = []
        dirty = []
        lastSeq = 0
        version += 1
    }

    public func saved(owner: String?) -> Data {
        JSON.object(Fields([
            ("kinds", .array(Self.kinds.sorted().map { .string($0) })),
            ("owner", JSON(owner)),
            ("lastSeq", JSON(lastSeq)),
            ("dirty", .array(dirty.map { .string($0) })),
            ("records", .array(all.map(\.json))),
        ])).data
    }

    /// What was saved, put back; says whose it is.
    public func restore(_ data: Data) throws -> String? {
        guard let f = try JSON.parse(data).fields else { throw JSONError.broken(at: 0) }
        clear()
        for r in f["records"]?.array?.compactMap(Record.init) ?? [] {
            if records.updateValue(r, forKey: r.id) == nil { order.append(r.id) }
        }
        dirty = f["dirty"]?.array?.compactMap(\.string).filter { records[$0] != nil } ?? []
        // a version of the app that keeps more kinds of records fetches everything once more
        let kinds = Set(f["kinds"]?.array?.compactMap(\.string) ?? [])
        lastSeq = Self.kinds.isSubset(of: kinds) ? f.number("lastSeq") ?? 0 : 0
        return f.string("owner")
    }
}
