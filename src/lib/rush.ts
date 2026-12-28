// A final spurt ("Endspurt"): a small project that came in all of a sudden and needs a
// short time of intense work (like the days before Christmas). Written into today all at
// once it would be too much, and today has no order. So its tasks stand in a box of their
// own under today, one after the other: the one to do now, the two after it, and how many
// more (all of them only when asked). Done, the next one moves up. The order is the
// person's (moved up with a tap); new ones go to the end, with "!" to the front.

import { compareDays, parseDay, type DayKey } from './dates';
import { isWaiting, type Snapshot } from './logic';
import type { Project, Task } from './model';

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

/** Ranked ones first (by rank), the others after them in the default order. */
function queueOrder(a: Task, b: Task): number {
  const ra = a.rank ?? null;
  const rb = b.rank ?? null;
  if (ra != null && rb != null && ra !== rb) return ra - rb;
  if (ra != null && rb == null) return -1;
  if (ra == null && rb != null) return 1;
  return defaultOrder(a, b);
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
  const byId = new Map(s.tasks.map((t) => [t.id, t]));
  const project = s.projects.find((p) => p.id === projectId);
  const since = project?.rush?.since ?? 0;
  const mine = s.tasks.filter((t) => !t.deleted && t.projectId === projectId && !t.smart);
  const open = mine.filter((t) => t.doneAt == null && !t.parked && !isWaiting(t, byId));
  const waiting = open.filter((t) => !!t.pending);
  const todo = open.filter((t) => !t.pending);
  // the part of a task lying with someone else can still be done: it stands for itself
  const openParent = (t: Task) => {
    const p = t.parentId ? byId.get(t.parentId) : undefined;
    return !!p && !p.deleted && p.doneAt == null && !p.pending && p.projectId === projectId;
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

/** The rank for a task written into the spurt now: with "!" to the front, otherwise at the end. */
export function rankForNew(tops: Task[], important: boolean): number | null {
  const ranks = tops.map((t) => t.rank).filter((r): r is number => r != null);
  if (important) return (ranks.length ? Math.min(...ranks) : 1) - 1;
  // nothing ordered yet: it falls into the default order (at the end of the unranked)
  return ranks.length ? Math.max(...ranks) + 1 : null;
}

/** Days left of the spurt, today included (1 = the last day; 0 or less: over). */
export function rushDaysLeft(project: Project, today: DayKey): number {
  if (!project.rush) return 0;
  return Math.round((parseDay(project.rush.until).getTime() - parseDay(today).getTime()) / 86_400_000) + 1;
}

/** The days a spurt can be set to last, offered as chips. */
export const RUSH_SPANS = [3, 7, 14] as const;
