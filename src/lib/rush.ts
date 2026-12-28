// A final spurt ("Endspurt"): a small project that came in all of a sudden and needs a
// short time of intense work (like the days before Christmas). Written into today all at
// once it would be too much, and today has no order. So its tasks stand in a box of their
// own under today, one after the other: the one to do now, the two after it, and how many
// more (all of them only when asked). Done, the next one moves up. The order is the
// person's (moved up with a tap); new ones go to the end, with "!" to the front.

import { choreDayView } from './chores';
import { compareDays, dayKey, parseDay, type DayKey } from './dates';
import { isWaiting, liveTasks, type DayItem, type DayRow, type Snapshot } from './logic';
import type { Entry, Project, Task } from './model';

/** Shown in the box: the one to do now and this many after it. */
export const RUSH_NEXT = 2;

/** The final spurts going on: projects open, with a spurt set. */
export function rushProjects(s: Snapshot): Project[] {
  return s.projects
    .filter((p) => !p.deleted && p.doneAt == null && p.rush)
    .sort((a, b) => a.rush!.since - b.rush!.since || a.createdAt - b.createdAt);
}

/** Default order before the person sets one: important first, then by deadline, then as written. */
function defaultOrder(a: Task, b: Task): number {
  if (a.important !== b.important) return a.important ? -1 : 1;
  if (a.deadline !== b.deadline) {
    if (!a.deadline) return 1;
    if (!b.deadline) return -1;
    return compareDays(a.deadline, b.deadline);
  }
  return a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1);
}

/**
 * Where a task stands: the place given by hand (from 1 on, see moveInRush). Without one, an
 * important task comes before all of these, any other after them.
 */
const placeOf = (t: Task) => t.rank ?? (t.important ? 0.5 : Infinity);

/** By place, and at the same one (or none) in the default order. */
function queueOrder(a: Task, b: Task): number {
  const pa = placeOf(a);
  const pb = placeOf(b);
  return pa === pb ? defaultOrder(a, b) : pa - pb;
}

export interface RushQueue {
  /** to do, in order: the parts of a task (still open) right before it */
  queue: Task[];
  /** the tasks the queue is made of (no parts), in order: these are what is moved */
  tops: Task[];
  /** lying with someone else ("wartet auf …"): not in the queue */
  waiting: Task[];
  /** done since the spurt began */
  done: number;
}

/** The tasks of a project's spurt, in the order to do them. */
export function rushQueue(s: Snapshot, projectId: string): RushQueue {
  const byId = liveTasks(s);
  const project = s.projects.find((p) => p.id === projectId);
  const since = project?.rush?.since ?? 0;
  const mine = s.tasks.filter((t) => !t.deleted && t.projectId === projectId && !t.smart);
  const open = mine.filter((t) => t.doneAt == null && !t.parked && !isWaiting(t, byId));
  const waiting = open.filter((t) => !!t.pending);
  const todo = open.filter((t) => !t.pending);
  // the part of a task lying with someone else can still be done: it stands for itself
  const openParent = (t: Task) => {
    const p = t.parentId ? byId.get(t.parentId) : undefined;
    return !!p && p.doneAt == null && !p.pending && p.projectId === projectId;
  };
  const tops = todo.filter((t) => !openParent(t)).sort(queueOrder);
  const queue: Task[] = [];
  for (const t of tops) {
    queue.push(...todo.filter((c) => c.parentId === t.id).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)));
    queue.push(t);
  }
  const done = mine.filter((t) => t.doneAt != null && t.doneAt >= since).length;
  return { queue, tops, waiting, done };
}

/**
 * The ranks after moving a task of the queue: up one place, or to the front. All
 * tasks of the queue get a rank then, so the order stays as seen.
 */
export function moveInRush(tops: Task[], id: string, to: 'up' | 'first'): { id: string; rank: number }[] {
  const order = tops.map((t) => t.id);
  const i = order.indexOf(id);
  if (i <= 0) return [];
  order.splice(i, 1);
  order.splice(to === 'first' ? 0 : i - 1, 0, id);
  return order.map((tid, n) => ({ id: tid, rank: n + 1 })).filter((r) => tops.find((t) => t.id === r.id)?.rank !== r.rank);
}

/** The place for a task written into the spurt now: with "!" the very front, otherwise none (the end). */
export function rankForNew(tops: Task[], important: boolean): number | null {
  return important ? Math.min(1, ...tops.map((t) => t.rank ?? 1)) - 1 : null;
}

/**
 * The project under whose line a task is folded, going by its entry in the day it was done:
 * the one of the spurt it was ticked in. Entries from before that was noted down (and those
 * done from the post-it) only say that they came into the day as done: then its project.
 */
export function rushOfEntry(entry: Entry, task: Task): string | null {
  return entry.retro ? entry.rush ?? task.projectId ?? null : null;
}

/** From how many on the tasks done in a spurt are folded into one line of the day. */
const RUSH_FOLD = 2;

/**
 * The rows of a day, with those ticked in a final spurt taken out and put together per
 * project (a single one stays a row). What was written into the day by hand stays there,
 * except on the day its project was finished: then all of it goes into the line.
 */
export function foldRushDone<T extends DayRow>(
  s: Snapshot, day: DayKey, rows: T[],
): { rows: T[]; groups: { project: Project; rows: T[]; count: number }[] } {
  const projects = new Map(s.projects.filter((p) => !p.deleted).map((p) => [p.id, p]));
  const entries = new Map(s.entries.filter((e) => !e.deleted && e.day === day).map((e) => [e.taskId, e]));
  const of = new Map<T, Project>();
  const byProject = new Map<Project, T[]>();
  for (const row of rows) {
    const { task, state } = row.item;
    // never fold away something still to do
    if (state !== 'done' || row.parts.some((p) => p.state !== 'done')) continue;
    // (a deadline shown by itself has its entry, too, when it was ticked in the spurt)
    const entry = row.item.entry ?? entries.get(task.id);
    const own = projects.get(task.projectId ?? '');
    const finished = own?.doneAt != null && dayKey(new Date(own.doneAt)) === day;
    const project = finished ? own : projects.get((entry && rushOfEntry(entry, task)) ?? '');
    if (!project) continue;
    of.set(row, project);
    byProject.set(project, [...(byProject.get(project) ?? []), row]);
  }
  const groups = [...byProject]
    .map(([project, list]) => ({ project, rows: list, count: list.reduce((n, r) => n + 1 + r.parts.length, 0) }))
    .filter((g) => g.count >= RUSH_FOLD);
  const folded = new Set(groups.map((g) => g.project));
  return { rows: rows.filter((r) => !of.has(r) || !folded.has(of.get(r)!)), groups };
}

/**
 * Whether everything that stood open in a day is done (and something was): the day is
 * "geschafft". Open parts under a task count, too. While a spurt still has something to do,
 * what was ticked in it does not finish the day by itself: something of the day has to be done.
 * A household with nothing in its plan (no time, or left out) keeps nothing open.
 */
export function dayFinished(s: Snapshot, rows: DayRow[]): boolean {
  const idle = ({ task, state, entry }: DayItem) =>
    !!task.smart && state === 'open' && !!entry && !choreDayView(s, entry.day)?.items.length;
  // (a part without an item of its own came into the day with its task)
  const boxes = rows.filter((r) => !idle(r.item))
    .flatMap((r) => [r.item, ...r.parts.map((p) => ({ state: p.state, entry: (p.item ?? r.item).entry }))]);
  const done = boxes.filter((b) => b.state === 'done');
  if (!done.length || boxes.some((b) => b.state === 'open')) return false;
  return done.some((b) => !b.entry?.retro) || !rushProjects(s).some((p) => rushQueue(s, p.id).queue.length > 0);
}

/** Days left of the spurt, today included (1 = the last day; 0 or less: over). */
export function rushDaysLeft(project: Project, today: DayKey): number {
  if (!project.rush) return 0;
  return Math.round((parseDay(project.rush.until).getTime() - parseDay(today).getTime()) / 86_400_000) + 1;
}

/** The days a spurt can be set to last, offered as chips. */
export const RUSH_SPANS = [3, 7, 14] as const;
