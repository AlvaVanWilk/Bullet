// What shows where. Pure functions over a snapshot of the records, so the
// rules can be tested without any interface.

import { addDays, compareDays, dayKey, daySearchText, parseDay, weekDays, weekdayIndex as weekdayOf, type DayKey } from './dates';
import { choreDayView, planDone } from './chores';
import type { Area, Award, CalEvent, Category, Chore, ChoreDay, ChoreTick, Thought, Thread, Deco, Entry, Hide, Project, Review, Exercise, Lift, Gift, Settings, Special, Task, TaskLink } from './model';

export interface Snapshot {
  tasks: Task[];
  categories: Category[];
  projects: Project[];
  areas: Area[];
  entries: Entry[];
  specials: Special[];
  hides: Hide[];
  decos: Deco[];
  awards: Award[];
  chores: Chore[];
  choreDays: ChoreDay[];
  choreTicks: ChoreTick[];
  thoughts: Thought[];
  threads: Thread[];
  reviews: Review[];
  exercises: Exercise[];
  lifts: Lift[];
  gifts: Gift[];
  settings: Settings;
}

const DAY_MS = 86400000;

/**
 * open        empty box (today)
 * done        filled box, done on this day
 * doneBefore  the task was done on an earlier day
 * migrated    ">" in the box: the task went on to a later day
 * dropped     a line through the box: left undone, not carried on
 * pending     an hourglass in the box: it lies with someone else for now
 */
export type BoxState = 'open' | 'done' | 'doneBefore' | 'migrated' | 'dropped' | 'pending';

export interface DayItem {
  key: string;
  task: Task;
  kind: 'deadline' | 'entry';
  state: BoxState;
  entry?: Entry;
}

/** A task (or a project) stays in the lists until some days after it was done, or until swept. */
export function isVisibleInLists(item: { deleted?: boolean; doneAt?: number | null }, settings: Settings, now: number): boolean {
  if (item.deleted) return false;
  if (item.doneAt == null) return true;
  if (item.doneAt <= (settings.listClearedAt ?? 0)) return false;
  return now - item.doneAt < settings.hideDoneAfterDays * DAY_MS;
}

const byCreated = (a: { createdAt: number; id: string }, b: { createdAt: number; id: string }) =>
  a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1);

// What the rules look up again and again is worked out once for each list of tasks (a change
// makes a new one): asked for every row of a page, it would take longer than the page itself.
const liveIndex = new WeakMap<Task[], Map<string, Task>>();
const partIndex = new WeakMap<Task[], Map<string, Task[]>>();

/** The tasks still there, by their id. */
export function liveTasks(s: Snapshot): Map<string, Task> {
  let map = liveIndex.get(s.tasks);
  if (!map) liveIndex.set(s.tasks, map = new Map(s.tasks.filter((t) => !t.deleted).map((t) => [t.id, t])));
  return map;
}

/** The tasks written under another one (see isSubtask for whether they stand there). */
function partsOf(s: Snapshot, parentId: string): Task[] {
  let map = partIndex.get(s.tasks);
  if (!map) {
    map = new Map();
    for (const t of s.tasks) {
      if (t.deleted || !t.parentId) continue;
      const list = map.get(t.parentId);
      if (list) list.push(t);
      else map.set(t.parentId, [t]);
    }
    partIndex.set(s.tasks, map);
  }
  return map.get(parentId) ?? [];
}

export interface ListRow {
  task: Task;
  /** The done task it waited for and now stands under (null: in its own place). */
  anchor: string | null;
}

/** Projects not deleted, in the order they were written. */
export function liveProjects(s: Snapshot): Project[] {
  return s.projects.filter((p) => !p.deleted).sort(byCreated);
}

/** Whether a task stands only inside its project (not in the master list itself). */
function inProject(liveProjectIds: Set<string>) {
  return (t: Task) => !!t.projectId && liveProjectIds.has(t.projectId);
}

/**
 * The master list in its order: by when the tasks were written, and a task
 * that waited for others right below the one of them done last. Tasks still
 * waiting are not in the list (they hang under their "mothers", see followUps),
 * nor are tasks of a project (the project stands there instead, see masterEntries).
 */
export function masterRows(s: Snapshot, now: number): ListRow[] {
  const ofProject = inProject(new Set(liveProjects(s).map((p) => p.id)));
  const under = underOpenParent(s);
  return listRows(s, now, (t) => !ofProject(t) && !under(t));
}

/** A subtask whose task is still open stands under it (folded in the lists), not on a line of its own. */
function underOpenParent(s: Snapshot): (t: Task) => boolean {
  const byId = liveTasks(s);
  const sub = isSubtask(s);
  return (t) => sub(t) && byId.get(t.parentId!)!.doneAt == null;
}

/** All tasks in the order of the master list, those of projects too (for categories and suggestions). */
export function allRows(s: Snapshot, now: number): ListRow[] {
  return listRows(s, now, () => true);
}

/** The tasks of a project, in the order of the master list. */
export function projectRows(s: Snapshot, projectId: string, now: number): ListRow[] {
  return listRows(s, now, (t) => t.projectId === projectId);
}

/** The areas of a project, in the order of their boxes. */
export function projectAreas(s: Snapshot, projectId: string): Area[] {
  return s.areas.filter((a) => !a.deleted && a.projectId === projectId).sort((a, b) => a.order - b.order || byCreated(a, b));
}

/** How long a task done stays on the page of its project: struck through, then it goes. */
export const PAGE_LEAVE_MS = 1800;

/** Whether a task is on the page of its project: open, or done a moment ago (on its way out). */
export function onProjectPage(t: Task, now: number): boolean {
  return !t.deleted && (t.doneAt == null || now - t.doneAt < PAGE_LEAVE_MS);
}

/**
 * The tasks of one area on the page of a project; with null those in none
 * (also those whose area is gone): they stand below the boxes. What is done
 * leaves the page (the archive keeps it).
 */
export function areaRows(s: Snapshot, projectId: string, areaId: string | null, now: number): ListRow[] {
  const areas = new Set(projectAreas(s, projectId).map((a) => a.id));
  const areaOf = (t: Task) => (t.areaId && areas.has(t.areaId) ? t.areaId : null);
  const under = shownUnderParent(s, now);
  return listRows(s, now, (t) => t.projectId === projectId && areaOf(t) === areaId && !under(t))
    .filter((r) => onProjectPage(r.task, now));
}

/** On the page, a subtask stands under its task while that is there; after that on its own. */
function shownUnderParent(s: Snapshot, now: number): (t: Task) => boolean {
  const byId = liveTasks(s);
  const sub = isSubtask(s);
  return (t) => sub(t) && onProjectPage(byId.get(t.parentId!)!, now);
}

/** The subtasks of a task on the page of its project (those open, and those done a moment ago). */
export function pageSubtasks(s: Snapshot, parentId: string, now: number): Task[] {
  return subtaskRows(s, parentId, now).map((r) => r.task).filter((t) => onProjectPage(t, now));
}

// --- subtasks: parts of a task, within a project --------------------------------------

/**
 * Whether a task stands under another one: a part of it, in the same project
 * (or, outside projects, both in none), its task still there.
 */
export function isSubtask(s: Snapshot): (t: Task) => boolean {
  const byId = liveTasks(s);
  return (t) => {
    const parent = t.parentId ? byId.get(t.parentId) : undefined;
    return !!parent && parent.id !== t.id && (parent.projectId ?? null) === (t.projectId ?? null);
  };
}

/**
 * Whether a task can become a part of another: in the same project (or both in
 * none), one level only (the other is no part itself, and this one has no parts).
 */
export function canBeSubtask(task: Task, parent: Task, tasks: Task[]): boolean {
  const live = (id: string | null | undefined) => !!id && tasks.some((t) => t.id === id && !t.deleted);
  if (parent.id === task.id || live(parent.parentId) || task.parentId === parent.id) return false;
  if ((parent.projectId ?? null) !== (task.projectId ?? null)) return false;
  return !tasks.some((t) => !t.deleted && t.parentId === task.id);
}

/** The subtasks of a task in the order of the lists. */
export function subtaskRows(s: Snapshot, parentId: string, now: number): ListRow[] {
  const sub = isSubtask(s);
  return listRows(s, now, (t) => t.parentId === parentId && sub(t));
}

/**
 * Under a task in a day, without being written in themselves: its subtasks done
 * on that day, or (today) still open. A day keeps what was done on it, however
 * long ago, swept off the lists or not.
 */
export function daySubtasks(s: Snapshot, parentId: string, day: DayKey, today: DayKey, inDay: Set<string>): Task[] {
  const sub = isSubtask(s);
  return partsOf(s, parentId)
    .filter((t) => sub(t) && !inDay.has(t.id))
    .filter((t) => t.doneDay === day || (day === today && t.doneAt == null))
    .sort(byCreated);
}

/** Its subtasks not done yet (waiting follow-ups too). */
export function openSubtasks(s: Snapshot, parentId: string): Task[] {
  const sub = isSubtask(s);
  return partsOf(s, parentId).filter((t) => t.doneAt == null && sub(t)).sort(byCreated);
}

// --- lying with someone else ("wartet auf …") -------------------------------------------

/** What waits, grouped by whom (the one waited on longest first), for the tab "Wartet". */
export function pendingGroups(s: Snapshot): { who: string; tasks: Task[] }[] {
  const groups = new Map<string, { who: string; tasks: Task[] }>();
  for (const t of s.tasks) {
    if (t.deleted || t.doneAt != null || !t.pending) continue;
    const key = t.pending.who.trim().toLowerCase();
    const g = groups.get(key) ?? { who: t.pending.who.trim(), tasks: [] };
    g.tasks.push(t);
    groups.set(key, g);
  }
  const since = (t: Task) => t.pending!.since;
  return [...groups.values()]
    .map((g) => ({ ...g, tasks: g.tasks.sort((a, b) => since(a) - since(b)) }))
    .sort((a, b) => since(a.tasks[0]) - since(b.tasks[0]));
}

/** Whom things were given to before, the latest first (to pick again): also when nothing waits on them now. */
export function pendingNames(s: Snapshot): string[] {
  const latest = new Map<string, { who: string; at: number }>();
  const named = (who: string, at: number) => {
    const key = who.trim().toLowerCase();
    if (key && (latest.get(key)?.at ?? -1) < at) latest.set(key, { who: who.trim(), at });
  };
  for (const t of s.tasks) {
    if (t.deleted) continue;
    if (t.waitedOn) named(t.waitedOn.who, t.waitedOn.at);
    if (t.pending) named(t.pending.who, t.pending.since);
  }
  return [...latest.values()].sort((a, b) => b.at - a.at).slice(0, 12).map((x) => x.who);
}

function listRows(s: Snapshot, now: number, include: (t: Task) => boolean): ListRow[] {
  const byId = liveTasks(s);
  const live = [...byId.values()];
  const below = new Map<string, Task[]>();
  const anchors = new Map<string, string | null>();
  const free: Task[] = [];
  for (const t of live) {
    // in the beach chair: off the lists for now
    if (!include(t) || isWaiting(t, byId) || (t.parked && t.doneAt == null)) continue;
    const anchor = anchorOf(t, byId);
    anchors.set(t.id, anchor);
    free.push(t);
    if (anchor) {
      const list = below.get(anchor);
      if (list) list.push(t);
      else below.set(anchor, [t]);
    }
  }
  // what it came after is not in this list (a part of a task, another project's task): it takes
  // its own place, by when it was written, instead of trailing at the very end
  const freeIds = new Set(free.map((t) => t.id));
  for (const [id, anchor] of anchors) if (anchor && !freeIds.has(anchor)) anchors.set(id, null);
  const rows: ListRow[] = [];
  const seen = new Set<string>();
  const visit = (t: Task) => {
    if (seen.has(t.id)) return;
    seen.add(t.id);
    // a task gone from the list (done long ago, swept) still holds the place of what came after it
    if (isVisibleInLists(t, s.settings, now)) rows.push({ task: t, anchor: anchors.get(t.id) ?? null });
    for (const next of (below.get(t.id) ?? []).sort(byCreated)) visit(next);
  };
  free.filter((t) => !anchors.get(t.id)).sort(byCreated).forEach(visit);
  // whatever a loop of "after" left out still gets its place
  free.sort(byCreated).forEach(visit);
  return rows;
}

export function masterTasks(s: Snapshot, now: number): Task[] {
  return masterRows(s, now).map((r) => r.task);
}

/**
 * A line of the master list. A project: its next steps (one done lately and not
 * yet seen struck through, then the open one), and whether one is open; without
 * one the project itself stands there. A step: one done and seen struck through,
 * gone down from its project to the tasks.
 */
export type MasterEntry =
  | { kind: 'task'; row: ListRow }
  | { kind: 'project'; project: Project; rows: ListRow[]; next: Task | null; empty: boolean }
  | { kind: 'step'; row: ListRow; project: Project };

/**
 * The master list: the projects on top, in the order they were made, each with
 * its next step; below them the steps done that were seen struck through before
 * `seenAt` (in the order done); then the tasks, in their place by when they were
 * written. Nothing changes its place otherwise. A project with nothing open has
 * no line (once its last step done is seen struck); finished, it stands struck.
 */
export function masterEntries(s: Snapshot, now: number, seenAt = 0): MasterEntry[] {
  const byId = liveTasks(s);
  const settled = (r: ListRow) => r.task.doneAt != null && r.task.doneAt <= seenAt;
  const projects = liveProjects(s)
    .filter((p) => isVisibleInLists(p, s.settings, now))
    .map((p) => {
      const rows = p.doneAt == null ? nextStepRows(s, p.id, now, byId) : [];
      const open = rows.find((r) => r.task.doneAt == null);
      return { project: p, rows, next: open?.task ?? null, empty: p.doneAt == null && isEmptyProject(s, p.id) };
    });
  const steps: MasterEntry[] = projects
    .flatMap(({ project, rows }) => rows.filter(settled).map((row) => ({ kind: 'step' as const, row, project })))
    .sort((a, b) => a.row.task.doneAt! - b.row.task.doneAt!);
  const rows = masterRows(s, now);
  return [
    // a smart task (the household) stands on top of everything
    ...rows.filter((r) => r.task.smart).map((row) => ({ kind: 'task' as const, row })),
    ...projects
      .map(({ project, rows, next, empty }) => ({ kind: 'project' as const, project, rows: rows.filter((r) => !settled(r)), next, empty }))
      // a project stands in the list only with a next step set (or struck, finished)
      .filter((e) => e.project.doneAt != null || e.rows.length > 0),
    ...steps,
    ...rows.filter((r) => !r.task.smart).map((row) => ({ kind: 'task' as const, row })),
  ];
}

/** A project still open with nothing left to do in it (or nothing written in yet). */
export function isEmptyProject(s: Snapshot, projectId: string): boolean {
  return !s.tasks.some((t) => !t.deleted && t.projectId === projectId && t.doneAt == null);
}

/** The next step of a project: its open task marked as such (not one still waiting). */
export function nextStep(s: Snapshot, projectId: string): Task | null {
  const byId = liveTasks(s);
  return s.tasks.filter((t) => !t.deleted && t.projectId === projectId && t.next && t.doneAt == null && !t.parked && !isWaiting(t, byId))
    .sort(byCreated)[0] ?? null;
}

/** The next steps of a project for the master list: those done lately (struck, in the order done), then the open one. */
function nextStepRows(s: Snapshot, projectId: string, now: number, byId: Map<string, Task>): ListRow[] {
  const marked = s.tasks.filter((t) => !t.deleted && t.projectId === projectId && t.next && !isWaiting(t, byId)
    && isVisibleInLists(t, s.settings, now));
  const done = marked.filter((t) => t.doneAt != null).sort((a, b) => a.doneAt! - b.doneAt!);
  // (one in the beach chair is off the list like any other task there)
  const open = marked.filter((t) => t.doneAt == null && !t.parked).sort(byCreated).slice(0, 1);
  const doneIds = new Set(done.map((t) => t.id));
  return [
    ...done.map((t) => ({ task: t, anchor: null })),
    // one that came after a step done lately appears under it once that is struck through
    ...open.map((t) => {
      const anchor = anchorOf(t, byId);
      return { task: t, anchor: anchor && doneIds.has(anchor) ? anchor : null };
    }),
  ];
}

/** A category page shows its tasks, those of projects too. */
export function categoryTasks(s: Snapshot, categoryId: string, now: number): Task[] {
  return allRows(s, now).map((r) => r.task).filter((t) => t.categoryId === categoryId);
}

/** The projects that belong to a category, in the order they were made (finished ones for a while, struck). */
export function categoryProjects(s: Snapshot, categoryId: string, now: number): Project[] {
  return liveProjects(s).filter((p) => p.categoryId === categoryId && isVisibleInLists(p, s.settings, now));
}

/**
 * The tasks on the page of a category, each on a line of its own: not those of
 * its projects (the project stands there instead), and a subtask under its task.
 */
export function categoryRows(s: Snapshot, categoryId: string, now: number): Task[] {
  const own = new Set(liveProjects(s).filter((p) => p.categoryId === categoryId).map((p) => p.id));
  const byId = liveTasks(s);
  const sub = isSubtask(s);
  const under = (t: Task) => sub(t) && isVisibleInLists(byId.get(t.parentId!)!, s.settings, now) && byId.get(t.parentId!)!.categoryId === categoryId;
  return categoryTasks(s, categoryId, now).filter((t) => !(t.projectId && own.has(t.projectId)) && !under(t));
}

/** What the line of a project in the master list shows: "!" for an important open task, the dot for one open today. */
export function projectMarks(s: Snapshot, projectId: string, today: DayKey, index: Map<string, Entry[]>): { important: boolean; today: boolean } {
  const byId = liveTasks(s);
  const open = s.tasks.filter((t) => !t.deleted && t.projectId === projectId && t.doneAt == null && !isWaiting(t, byId));
  return { important: open.some((t) => t.important), today: open.some((t) => isOpenToday(t, today, index)) };
}

/** How far a project is: its tasks done and all of them (without those taking a break in the beach chair). */
export function projectProgress(s: Snapshot, projectId: string): { done: number; total: number } {
  const tasks = s.tasks.filter((t) => !t.deleted && t.projectId === projectId && (t.doneAt != null || !t.parked));
  return { done: tasks.filter((t) => t.doneAt != null).length, total: tasks.length };
}

export function liveCategories(s: Snapshot): Category[] {
  return s.categories.filter((c) => !c.deleted).sort(byCreated);
}

/** A deadline shows on its day and every following day until it is done. */
export function deadlineShowsOn(task: Task, day: DayKey, today: DayKey): boolean {
  if (task.deleted || !task.deadline) return false;
  if (compareDays(day, task.deadline) < 0) return false;
  if (compareDays(day, today) > 0) return false;
  if (task.doneDay && compareDays(day, task.doneDay) > 0) return false;
  return true;
}

function deadlineState(task: Task, day: DayKey, today: DayKey): BoxState {
  if (task.doneDay === day) return 'done';
  if (compareDays(day, today) < 0 || task.deferredOn === day) return 'migrated';
  return task.pending ? 'pending' : 'open';
}

function entryState(task: Task, entry: Entry, today: DayKey, laterEntryExists: boolean): BoxState {
  if (task.doneDay) {
    const c = compareDays(task.doneDay, entry.day);
    if (c === 0) return 'done';
    return c < 0 ? 'doneBefore' : 'migrated';
  }
  if (compareDays(entry.day, today) >= 0) return task.pending ? 'pending' : 'open';
  if (laterEntryExists) return 'migrated';
  // not left undone: it lies with someone else
  return task.pending ? 'pending' : 'dropped';
}

/**
 * How often an open task was carried on: the past days it stood in and was not done there
 * (left, or taken on to a later day). A deadline that wanders by itself does not count.
 */
export function carriedCount(task: Task, entries: Entry[] | undefined, today: DayKey): number {
  if (task.doneAt != null || !entries) return 0;
  const days = new Set(entries.filter((e) => !e.deleted && !e.retro && compareDays(e.day, today) < 0 && e.day !== task.doneDay).map((e) => e.day));
  return days.size;
}

/** From how many carries on the post-it asks about it (again after "passt so", five later). */
export const CARRY_HINT = 5;
export const carryHintDue = (task: Task, carried: number) =>
  !task.smart && !task.pending && task.doneAt == null && carried >= Math.max(CARRY_HINT, (task.carryOk ?? 0) + CARRY_HINT);

export function entriesByTask(entries: Entry[]): Map<string, Entry[]> {
  const map = new Map<string, Entry[]>();
  for (const e of entries) {
    if (e.deleted) continue;
    const list = map.get(e.taskId);
    if (list) list.push(e);
    else map.set(e.taskId, [e]);
  }
  return map;
}

/** Deadlines first (in red), then the tasks written into the day. */
export function dayItems(s: Snapshot, day: DayKey, today: DayKey, index = entriesByTask(s.entries)): DayItem[] {
  const tasksById = liveTasks(s);
  // a task still waiting for another shows up only once it is its turn
  const deadlines: DayItem[] = s.tasks
    .filter((t) => deadlineShowsOn(t, day, today) && !isWaiting(t, tasksById))
    .sort((a, b) => compareDays(a.deadline!, b.deadline!) || byCreated(a, b))
    .map((task) => ({ key: `d-${task.id}`, task, kind: 'deadline', state: deadlineState(task, day, today) }));
  const shownAsDeadline = new Set(deadlines.map((d) => d.task.id));

  // one line per task (two entries of the same task in a day: from two devices, before entries had one id)
  const seen = new Set<string>();
  const entries: DayItem[] = s.entries
    .filter((e) => !e.deleted && e.day === day)
    .sort((a, b) => Number(!!a.retro) - Number(!!b.retro) || byCreated(a, b))
    .filter((e) => !seen.has(e.taskId) && !!seen.add(e.taskId))
    .sort(byCreated)
    .flatMap((entry) => {
      const task = tasksById.get(entry.taskId);
      if (!task || task.deleted || shownAsDeadline.has(task.id)) return [];
      const later = (index.get(task.id) ?? []).some((e) => compareDays(e.day, day) > 0);
      // the smart task of the household: done when its chores of the day are
      const state: BoxState = task.smart === 'haushalt'
        ? (planDone(choreDayView(s, day)) ? 'done' : compareDays(day, today) < 0 ? 'dropped' : 'open')
        : entryState(task, entry, today, later);
      return [{ key: `e-${entry.id}`, task, kind: 'entry' as const, state, entry }];
    });
  return [...deadlines, ...entries];
}

/**
 * A day's items as its rows: a subtask whose task stands in the day too goes
 * under it, where its subtasks stand (in their order), not on a line of its own.
 */
export function nestDayItems(s: Snapshot, items: DayItem[]): { item: DayItem; subs: DayItem[] }[] {
  const sub = isSubtask(s);
  const inDay = new Map(items.map((i) => [i.task.id, i.task]));
  // one level only: a task that is itself a subtask keeps nothing under it
  const under = (i: DayItem) => {
    const parent = sub(i.task) ? inDay.get(i.task.parentId!) : undefined;
    return !!parent && !sub(parent);
  };
  return items
    .filter((i) => !under(i))
    .map((item) => ({
      item,
      subs: items.filter((i) => i.task.parentId === item.task.id && under(i)).sort((a, b) => byCreated(a.task, b.task)),
    }));
}

/** A part of a task under it in a day: written into the day itself (then its item), or standing there only with its task. */
export interface DayPart { task: Task; state: BoxState; item: DayItem | null }
export interface DayRow { item: DayItem; parts: DayPart[] }

/** A day as it stands on the page: its items as rows, each with its parts under it, in the order they were written. */
export function dayRows(s: Snapshot, day: DayKey, today: DayKey, items = dayItems(s, day, today)): DayRow[] {
  const inDay = new Set(items.map((i) => i.task.id));
  const stateOf = (t: Task): BoxState => (t.doneDay === day ? 'done' : t.pending ? 'pending' : 'open');
  return nestDayItems(s, items).map(({ item, subs }) => {
    const loose = item.task.smart ? [] : daySubtasks(s, item.task.id, day, today, inDay);
    return {
      item,
      parts: [
        ...subs.map((i) => ({ task: i.task, state: i.state, item: i })),
        ...loose.map((t) => ({ task: t, state: stateOf(t), item: null })),
      ].sort((a, b) => byCreated(a.task, b.task)),
    };
  });
}

/** Whether the task stands open in today's page: the small dot in the master list (a deadline pushed to tomorrow does not). */
export function isOpenToday(task: Task, today: DayKey, index: Map<string, Entry[]>): boolean {
  if (task.deleted || task.doneDay) return false;
  if (deadlineShowsOn(task, today, today)) return task.deferredOn !== today;
  return (index.get(task.id) ?? []).some((e) => e.day === today);
}

// --- for today: what might fit, and what waits too long on someone ---------------------------

/** A task given away is asked about after so many days, and again a week after that. */
export const NUDGE_AFTER_DAYS = 10;
export const NUDGE_AGAIN_DAYS = 7;

/** Whether a task given away has waited so long that it is time to ask (one in the beach chair has its break). */
export function waitsTooLong(t: Task, now: number): boolean {
  if (t.deleted || t.doneAt != null || !t.pending || t.parked) return false;
  const from = t.pending.nudgedAt ?? t.pending.since;
  return now - from >= (t.pending.nudgedAt ? NUDGE_AGAIN_DAYS : NUDGE_AFTER_DAYS) * DAY_MS;
}

/** The tasks given away that wait too long, the longest first. */
export function waitingTooLong(s: Snapshot, now: number): Task[] {
  return s.tasks.filter((t) => waitsTooLong(t, now)).sort((a, b) => a.pending!.since - b.pending!.since);
}

export interface Suggestion { task: Task; why: string }

/**
 * Whether a task stands open in today: by itself (see isOpenToday), or as an open part
 * under its task there.
 */
export function standsToday(s: Snapshot, today: DayKey, index = entriesByTask(s.entries)): (t: Task) => boolean {
  const byId = liveTasks(s);
  const sub = isSubtask(s);
  return (t) => isOpenToday(t, today, index)
    || (sub(t) && t.doneAt == null && isOpenToday(byId.get(t.parentId!)!, today, index));
}

/**
 * Tasks that might fit today (never written in by themselves): what has lain around longest
 * and was taken along most often. Not what stands in today already or in a final spurt right
 * below it, waits, is given away or takes a break.
 */
export function morningSuggestions(s: Snapshot, today: DayKey, max = 3, index = entriesByTask(s.entries)): Suggestion[] {
  const byId = liveTasks(s);
  const inToday = standsToday(s, today, index);
  const projects = new Map(s.projects.filter((p) => !p.deleted).map((p) => [p.id, p]));
  const inOpenProject = (t: Task) => {
    const p = t.projectId ? projects.get(t.projectId) : undefined;
    return !t.projectId || (!!p && p.doneAt == null && !p.rush);
  };
  const candidates = s.tasks.filter((t) => !t.deleted && t.doneAt == null && !t.smart && !t.pending && !t.parked && !isWaiting(t, byId)
    && !inToday(t) && t.deferredOn !== today && inOpenProject(t));
  // not what is due soon: the point is to get old things off the list
  const todayMs = parseDay(today).getTime();
  const scored = candidates.map((t) => {
    const age = Math.max(0, Math.floor((todayMs - t.createdAt) / DAY_MS));
    const carried = carriedCount(t, index.get(t.id), today);
    return { t, age, carried, score: age + 7 * carried };
  }).sort((a, b) => b.score - a.score || byCreated(a.t, b.t));
  return scored.slice(0, max).map(({ t, age, carried }) => ({ task: t, why: lyingWhy(age, carried) }));
}

function lyingWhy(age: number, carried: number): string {
  // plain facts only, nothing that could read as a judgement
  if (carried >= 2) return `an ${carried} Tagen im Tag`;
  if (age >= 14) return `seit ${Math.floor(age / 7)} Wochen in der Liste`;
  if (age >= 2) return `seit ${age} Tagen in der Liste`;
  return 'aus der Liste';
}

// --- looking back on a week ------------------------------------------------------------------

/** The questions of the week, one after the other (some to think about, some to plan with). */
export const REVIEW_QUESTIONS = [
  'Was hat dir diese Woche gutgetan?',
  'Was möchtest du dir von dieser Woche merken?',
  'Was hat viel Kraft gekostet?',
  'Was war überraschend leicht?',
  'Was ist offen geblieben – und was braucht es?',
  'Wofür bist du dankbar?',
  'Was nimmst du dir für die nächste Woche vor?',
  'Was könntest du abgeben oder lassen?',
];
export const reviewQuestion = (monday: DayKey) => REVIEW_QUESTIONS[Math.floor(parseDay(monday).getTime() / (7 * DAY_MS)) % REVIEW_QUESTIONS.length];

export interface WeekLook {
  done: Task[];
  projects: Project[];
  /** open tasks carried through the week most, without being done */
  left: Task[];
}

/** What a week brought: what got done (and in which projects) and what stayed. */
export function weekLook(s: Snapshot, monday: DayKey, index = entriesByTask(s.entries)): WeekLook {
  const sunday = addDays(monday, 6);
  const inWeek = (d: DayKey | null | undefined) => !!d && compareDays(d, monday) >= 0 && compareDays(d, sunday) <= 0;
  const live = s.tasks.filter((t) => !t.deleted && !t.smart);
  const done = live.filter((t) => t.doneAt != null && inWeek(t.doneDay)).sort((a, b) => a.doneAt! - b.doneAt!);
  const projectIds = [...new Set(done.map((t) => t.projectId).filter((id): id is string => !!id))];
  const projects = projectIds.map((id) => s.projects.find((p) => p.id === id && !p.deleted)).filter((p): p is Project => !!p);
  const days = (t: Task) => new Set((index.get(t.id) ?? []).filter((e) => !e.deleted && inWeek(e.day)).map((e) => e.day)).size;
  const left = live.filter((t) => t.doneAt == null && days(t) >= 2).sort((a, b) => days(b) - days(a) || byCreated(a, b)).slice(0, 3);
  return { done, projects, left };
}

// --- the beach chair ----------------------------------------------------------------------

/** The tasks taking a break, the longest there first. */
export function parkedTasks(s: Snapshot): Task[] {
  return s.tasks.filter((t) => !t.deleted && t.doneAt == null && t.parked).sort((a, b) => a.parked! - b.parked!);
}

/** After so many days in the beach chair, a task may be asked about (on a Monday, one at a time). */
export const PARK_ASK_DAYS = 14;

/** On a Monday: the one that has rested longest (and was not asked about lately), to ask whether it is ready. */
export function rested(s: Snapshot, today: DayKey, now: number): Task | null {
  if (weekdayOf(today) !== 0) return null;
  return parkedTasks(s).find((t) => now - (t.parkSeen ?? t.parked!) >= PARK_ASK_DAYS * DAY_MS) ?? null;
}

/** "done": ticked a moment ago, struck through on its way out of the head of the week. */
export type DeadlineMark = 'done' | 'overdue' | 'due';

/** How long a deadline just done stays in the head of the week (struck, then fading). */
export const DEADLINE_LEAVE_MS = 1400;

/**
 * The deadlines of a week for its head: what is still to do. A task waiting for
 * another comes once it is its turn; one done goes (after a moment, see DEADLINE_LEAVE_MS).
 */
export function weekDeadlines(s: Snapshot, monday: DayKey, today: DayKey, now: number): { task: Task; mark: DeadlineMark }[] {
  const sunday = addDays(monday, 6);
  const byId = liveTasks(s);
  return s.tasks
    .filter((t) => !t.deleted && t.deadline && compareDays(t.deadline, monday) >= 0 && compareDays(t.deadline, sunday) <= 0)
    .filter((t) => !isWaiting(t, byId))
    .filter((t) => t.doneAt == null || now - t.doneAt < DEADLINE_LEAVE_MS)
    .sort((a, b) => compareDays(a.deadline!, b.deadline!) || byCreated(a, b))
    .map((task) => ({
      task,
      mark: task.doneDay ? 'done' : compareDays(task.deadline!, today) < 0 ? 'overdue' : 'due',
    }));
}

/** Manual specials on a day; yearly ones repeat (29 February falls on the 28th otherwise). */
export function specialsOn(specials: Special[], day: DayKey): Special[] {
  const d = parseDay(day);
  return specials
    .filter((sp) => {
      if (sp.deleted) return false;
      if (sp.date === day) return true;
      if (!sp.yearly || compareDays(sp.date, day) > 0) return false;
      const o = parseDay(sp.date);
      if (o.getMonth() !== d.getMonth()) return false;
      if (o.getDate() === d.getDate()) return true;
      const leap = new Date(d.getFullYear(), 1, 29).getMonth() === 1;
      return o.getMonth() === 1 && o.getDate() === 29 && !leap && d.getDate() === 28;
    })
    .sort(byCreated);
}

/**
 * Where one occurrence of a special goes when the special is moved: to the nearest one, and if it
 * was still to come, not into the past.
 */
export function movedOccurrence(was: DayKey, sp: Pick<Special, 'date' | 'yearly'>, today: DayKey): DayKey {
  if (!sp.yearly) return sp.date;
  const [, month, date] = sp.date.split('-').map(Number);
  const year = parseDay(was).getFullYear();
  const far = (day: DayKey) => Math.abs(parseDay(day).getTime() - parseDay(was).getTime());
  return [year - 1, year, year + 1]
    // (29 February falls on the 28th otherwise)
    .map((y) => dayKey(new Date(y, month - 1, Math.min(date, new Date(y, month, 0).getDate()))))
    .filter((day) => compareDays(was, today) < 0 || compareDays(day, today) >= 0)
    .reduce((a, b) => (far(b) < far(a) ? b : a));
}

export function weekSpecials(specials: Special[], monday: DayKey): { day: DayKey; special: Special }[] {
  return weekDays(monday).flatMap((day) => specialsOn(specials, day).map((special) => ({ day, special })));
}

export type ArchiveSort = 'new' | 'old' | 'az';

export interface ArchiveQuery {
  /** words; each must appear in the task, its note, its appointment, its category or any spelling of the day it was done */
  text: string;
  /** a category id, 'none' for tasks without one, or null for all */
  category: string | null;
  deadline: 'with' | 'without' | null;
  important: boolean;
  /** only tasks with a photo or a transfer */
  clip: boolean;
  sort: ArchiveSort;
}

export const ALL_DONE: ArchiveQuery = { text: '', category: null, deadline: null, important: false, clip: false, sort: 'new' };

/** All finished tasks as one list: searched, filtered and sorted as asked. */
export function archiveList(s: Snapshot, q: ArchiveQuery): Task[] {
  const words = q.text.toLowerCase().split(/\s+/).filter(Boolean);
  const categories = new Map(s.categories.map((c) => [c.id, c.name.toLowerCase()]));
  const projects = new Map(s.projects.map((p) => [p.id, p.name.toLowerCase()]));
  const hits = s.tasks.filter((t) => {
    if (t.deleted || !t.doneDay || t.doneAt == null) return false;
    if (q.category === 'none' ? t.categoryId != null : q.category != null && t.categoryId !== q.category) return false;
    if (q.deadline === 'with' && !t.deadline) return false;
    if (q.deadline === 'without' && t.deadline) return false;
    if (q.important && !t.important) return false;
    if (q.clip && !t.photos?.length && !t.pay) return false;
    if (!words.length) return true;
    const hay = `${t.text.toLowerCase()} | ${(t.note ?? '').toLowerCase()} | ${(t.link?.title ?? '').toLowerCase()} | ${daySearchText(t.doneDay)} | ${categories.get(t.categoryId ?? '') ?? ''} | ${projects.get(t.projectId ?? '') ?? ''}`;
    return words.every((w) => hay.includes(w));
  });
  const newest = (a: Task, b: Task) => compareDays(b.doneDay!, a.doneDay!) || b.doneAt! - a.doneAt!;
  if (q.sort === 'az') hits.sort((a, b) => a.text.localeCompare(b.text, 'de', { sensitivity: 'base' }) || newest(a, b));
  else if (q.sort === 'old') hits.sort((a, b) => -newest(a, b));
  else hits.sort(newest);
  return hits;
}

/** Existing tasks that match what is being typed into a project. */
export function projectSuggestions(s: Snapshot, projectId: string, text: string, now: number, limit = 5): Task[] {
  return matching(s, text, now, (t) => t.projectId === projectId, limit);
}

/** Existing tasks that match what is being typed in a category page. */
export function suggestions(s: Snapshot, categoryId: string, text: string, now: number, limit = 6): Task[] {
  return matching(s, text, now, (t) => t.categoryId === categoryId, limit);
}

/** Existing tasks that match what is being typed under "Vorbereiten" of an appointment. */
export function prepSuggestions(s: Snapshot, linkKey: string, text: string, now: number, limit = 5): Task[] {
  return matching(s, text, now, (t) => t.link?.key === linkKey, limit);
}

/** Existing tasks that match what is being typed into today; those standing open there are left out. */
export function todaySuggestions(s: Snapshot, today: DayKey, text: string, now: number, limit = 5): Task[] {
  if (text.trim().length < 2) return [];
  return matching(s, text, now, standsToday(s, today), limit);
}

/** Open tasks (those of projects too) containing the typed text, those starting with it first. */
function matching(s: Snapshot, text: string, now: number, there: (t: Task) => boolean, limit: number): Task[] {
  const q = text.trim().toLowerCase();
  if (q.length < 2) return [];
  return allRows(s, now).map((r) => r.task)
    .filter((t) => t.doneAt == null && !there(t) && t.text.toLowerCase().includes(q))
    .sort((a, b) => {
      const as = a.text.toLowerCase().startsWith(q) ? 0 : 1;
      const bs = b.text.toLowerCase().startsWith(q) ? 0 : 1;
      return as - bs || byCreated(a, b);
    })
    .slice(0, limit);
}

// --- appointments the person chose not to see ---------------------------------------

export function seriesKey(ev: CalEvent): string | null {
  return ev.seriesId ? `${ev.calendarId}|series:${ev.seriesId}` : null;
}

export function hiddenKeys(hides: Hide[]): Set<string> {
  return new Set(hides.filter((h) => !h.deleted).map((h) => h.key));
}

export function visibleEvents(events: CalEvent[], hidden: Set<string>): CalEvent[] {
  if (!hidden.size) return events;
  return events.filter((ev) => !hidden.has(ev.id) && !hidden.has(seriesKey(ev) ?? ''));
}

// --- tasks that prepare an appointment ------------------------------------------------

export function specialLinkKey(specialId: string, day: DayKey): string {
  return `special|${specialId}|${day}`;
}

/** A task taken up for an appointment is due by the appointment's day; an earlier deadline stays. */
export function deadlineFor(task: Task, link: TaskLink): DayKey {
  return task.deadline && compareDays(task.deadline, link.day) < 0 ? task.deadline : link.day;
}

export function linkedTasks(s: Snapshot, key: string): Task[] {
  return s.tasks.filter((t) => !t.deleted && t.link?.key === key).sort(byCreated);
}

export interface PrepRow {
  task: Task;
  /** 0 for a task of its own, 1 for what comes after it, and so on */
  depth: number;
  waiting: boolean;
}

/**
 * The tasks preparing an appointment, each followed by what comes after it
 * (one step further in). A task with several mothers here hangs under the first.
 */
export function prepRows(s: Snapshot, key: string): PrepRow[] {
  const tasks = linkedTasks(s, key);
  const here = new Set(tasks.map((t) => t.id));
  const byId = liveTasks(s);
  const below = new Map<string, Task[]>();
  const roots: Task[] = [];
  for (const t of tasks) {
    const mother = t.after?.find((id) => id !== t.id && here.has(id));
    if (!mother) roots.push(t);
    else below.set(mother, [...(below.get(mother) ?? []), t]);
  }
  const rows: PrepRow[] = [];
  const seen = new Set<string>();
  const visit = (t: Task, depth: number) => {
    if (seen.has(t.id)) return;
    seen.add(t.id);
    rows.push({ task: t, depth, waiting: isWaiting(t, byId) });
    for (const next of below.get(t.id) ?? []) visit(next, depth + 1);
  };
  roots.forEach((t) => visit(t, 0));
  // whatever a loop left out still shows
  tasks.forEach((t) => visit(t, 0));
  return rows;
}

/** How many open tasks each appointment still has. */
export function openLinkCounts(s: Snapshot): Map<string, number> {
  const counts = new Map<string, number>();
  for (const t of s.tasks) {
    if (t.deleted || t.doneAt != null || !t.link) continue;
    counts.set(t.link.key, (counts.get(t.link.key) ?? 0) + 1);
  }
  return counts;
}

// --- tasks that come after others ------------------------------------------------------

/** An open task waits while one of the tasks it comes after is still open. */
export function isWaiting(t: Task, byId: Map<string, Task>): boolean {
  if (t.doneAt != null || !t.after?.length) return false;
  return t.after.some((id) => {
    const m = byId.get(id);
    return !!m && !m.deleted && m.doneAt == null && m.id !== t.id;
  });
}

/** The task a freed task stands under: of those it came after, the one done last. */
function anchorOf(t: Task, byId: Map<string, Task>): string | null {
  let best: Task | null = null;
  for (const id of t.after ?? []) {
    const m = byId.get(id);
    if (!m || m.deleted || m.doneAt == null || m.id === t.id) continue;
    if (!best || m.doneAt > best.doneAt! || (m.doneAt === best.doneAt && m.id > best.id)) best = m;
  }
  return best?.id ?? null;
}

export interface FollowUp {
  task: Task;
  /** Other open tasks it also waits for. */
  alsoAfter: Task[];
}

/**
 * What waits right after a task (one level; each of them may have its own).
 * Built once per snapshot, asked per task.
 */
export function followUps(s: Snapshot): (motherId: string) => FollowUp[] {
  const byId = liveTasks(s);
  const live = [...byId.values()];
  const kids = new Map<string, Task[]>();
  for (const t of live) {
    if (!isWaiting(t, byId)) continue;
    for (const id of new Set(t.after)) {
      if (id === t.id) continue;
      const list = kids.get(id);
      if (list) list.push(t);
      else kids.set(id, [t]);
    }
  }
  for (const list of kids.values()) list.sort(byCreated);
  return (motherId) => (kids.get(motherId) ?? []).map((t) => ({
    task: t,
    alsoAfter: (t.after ?? [])
      .filter((m) => m !== motherId)
      .map((m) => byId.get(m))
      .filter((m): m is Task => !!m && m.doneAt == null),
  }));
}

/** Whether "task comes after mother" would close a loop (the task is the mother or comes before it). */
export function wouldLoop(s: Snapshot, motherId: string, taskId: string): boolean {
  const byId = liveTasks(s);
  const seen = new Set<string>();
  const stack = [motherId];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === taskId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(byId.get(id)?.after ?? []));
  }
  return false;
}

/** Existing open tasks that could come after this one (also ones already waiting elsewhere). */
export function followSuggestions(s: Snapshot, motherId: string, text: string, limit = 5): Task[] {
  const q = text.trim().toLowerCase();
  if (q.length < 2) return [];
  return s.tasks
    .filter((t) => !t.deleted && t.doneAt == null && t.text.toLowerCase().includes(q)
      && !(t.after ?? []).includes(motherId) && !wouldLoop(s, motherId, t.id))
    .sort((a, b) => {
      const as = a.text.toLowerCase().startsWith(q) ? 0 : 1;
      const bs = b.text.toLowerCase().startsWith(q) ? 0 : 1;
      return as - bs || byCreated(a, b);
    })
    .slice(0, limit);
}
