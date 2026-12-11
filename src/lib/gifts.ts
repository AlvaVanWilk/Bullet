// The surprise package: now and then (no fixed rhythm, nothing to count on) a package
// rattles on today. In it: a task that has lain around. Taken on, there are two hours to
// do it (and it can neither go to the beach chair nor be deleted meanwhile); done in time,
// the journal turns into something else for a day. Which, and how, stays a surprise:
// the keys are below, the looks in ui/Specials.tsx and styles/specials.css.

import { addDays, parseDay, type DayKey } from './dates';
import { carriedCount, entriesByTask, isOpenToday, isWaiting, type Snapshot } from './logic';
import type { Gift, Task } from './model';

export const GIFT_MS = 2 * 3600_000;
export const SPECIAL_MS = 24 * 3600_000;
/** the last hour a package is still offered (it rattles from its own hour of the day on) */
const LAST_HOUR = 21;

/** The specials, in the order they come (one not had yet first; then the one had longest ago). */
export const SPECIALS = ['weltraum', 'zeitreise', 'regenbogen', 'unterwasser', 'stummfilm', 'garten', 'schneekugel'] as const;
export type SpecialKey = (typeof SPECIALS)[number];

/** A number in [0, 1) from a text, always the same for it. */
export function unit(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const P = 0.3;
const drawn = (day: DayKey) => unit(`gift|${day}`) < P;

/** Whether a package comes on this day: drawn, and not on either of the two days before (about once a week, never in a row). */
export function isGiftDay(day: DayKey): boolean {
  return drawn(day) && !drawn(addDays(day, -1)) && !drawn(addDays(day, -2));
}

/** From which hour of the day it rattles (between 8 and 15 o'clock, a different one each time). */
export function giftHour(day: DayKey): number {
  return 8 + Math.floor(unit(`hour|${day}`) * 8);
}

export const giftOf = (s: Snapshot, day: DayKey): Gift | undefined => s.gifts.find((g) => g.day === day && !g.deleted);

/** What could hide in the package: open tasks from the list that have lain around (not too big: none with open parts). */
export function giftTask(s: Snapshot, today: DayKey, index = entriesByTask(s.entries)): Task | null {
  const byId = new Map(s.tasks.map((t) => [t.id, t]));
  const openProjects = new Set(s.projects.filter((p) => !p.deleted && p.doneAt == null).map((p) => p.id));
  const hasOpenParts = new Set(s.tasks.filter((t) => !t.deleted && t.doneAt == null && t.parentId).map((t) => t.parentId!));
  const todayMs = parseDay(today).getTime();
  const pool = s.tasks
    .filter((t) => !t.deleted && t.doneAt == null && !t.smart && !t.pending && !t.parked && !isWaiting(t, byId)
      && !isOpenToday(t, today, index) && t.deferredOn !== today && !hasOpenParts.has(t.id)
      && (!t.projectId || openProjects.has(t.projectId)))
    .map((t) => ({ t, score: Math.max(0, (todayMs - t.createdAt) / 86400000) + 7 * carriedCount(t, index.get(t.id), today) }))
    .sort((a, b) => b.score - a.score || (a.t.id < b.t.id ? -1 : 1))
    .slice(0, 8);
  if (!pool.length) return null;
  return pool[Math.floor(unit(`task|${today}`) * pool.length)].t;
}

export type GiftState =
  | { kind: 'none' }
  | { kind: 'offered'; task: Task }
  | { kind: 'running'; gift: Gift; task: Task; until: number }
  /** done in time, but not written down as won yet (the next write does it) */
  | { kind: 'winning'; gift: Gift; task: Task }
  | { kind: 'won'; gift: Gift }
  | { kind: 'missed'; gift: Gift }
  | { kind: 'declined'; gift: Gift };

/** Whether the task was done in the two hours. */
export function doneInTime(g: Gift, t: Task | undefined): boolean {
  return !!t && g.acceptedAt != null && t.doneAt != null && t.doneAt >= g.acceptedAt - 60_000 && t.doneAt <= g.acceptedAt + GIFT_MS;
}

/** The package of today, and where it stands. `hour`: the hour of the day now (local). */
export function giftToday(s: Snapshot, today: DayKey, now: number, hour: number): GiftState {
  const g = giftOf(s, today);
  if (g) {
    if (g.declined) return { kind: 'declined', gift: g };
    if (g.wonAt != null) return { kind: 'won', gift: g };
    const t = s.tasks.find((x) => x.id === g.taskId);
    if (doneInTime(g, t)) return { kind: 'winning', gift: g, task: t! };
    const until = (g.acceptedAt ?? 0) + GIFT_MS;
    if (g.acceptedAt != null && t && !t.deleted && t.doneAt == null && now < until) return { kind: 'running', gift: g, task: t, until };
    return { kind: 'missed', gift: g };
  }
  // a package that was taken on yesterday evening still runs into today
  const y = giftOf(s, addDays(today, -1));
  if (y && y.acceptedAt != null && y.wonAt == null && !y.declined) {
    const t = s.tasks.find((x) => x.id === y.taskId);
    if (doneInTime(y, t)) return { kind: 'winning', gift: y, task: t! };
    if (t && t.doneAt == null && !t.deleted && now < y.acceptedAt + GIFT_MS) return { kind: 'running', gift: y, task: t, until: y.acceptedAt + GIFT_MS };
  }
  if (!isGiftDay(today) || hour < giftHour(today) || hour >= LAST_HOUR) return { kind: 'none' };
  // not while something special is on anyway
  if (activeSpecial(s, now)) return { kind: 'none' };
  const task = giftTask(s, today);
  return task ? { kind: 'offered', task } : { kind: 'none' };
}

/** A task in a package that runs: it stays (no beach chair, no deleting) until done or the time is up. */
export function giftLocked(s: Pick<Snapshot, 'gifts' | 'tasks'>, taskId: string, now: number): boolean {
  return s.gifts.some((g) => !g.deleted && g.taskId === taskId && g.acceptedAt != null && g.wonAt == null && !g.declined
    && now < g.acceptedAt + GIFT_MS && !doneInTime(g, s.tasks.find((t) => t.id === taskId)));
}

/** The special that is on now (won less than a day ago), if any. */
export function activeSpecial(s: Pick<Snapshot, 'gifts'>, now: number): Gift | null {
  let best: Gift | null = null;
  for (const g of s.gifts) {
    if (g.deleted || g.wonAt == null || !g.special) continue;
    if (now >= g.wonAt && now < g.wonAt + SPECIAL_MS && (!best || g.wonAt > best.wonAt!)) best = g;
  }
  return best;
}

/** Which special comes next: one not had yet, else the one had longest ago. The snow globe only in winter. */
export function nextSpecial(gifts: Gift[], day: DayKey): SpecialKey {
  const month = parseDay(day).getMonth();
  const winter = month >= 10 || month <= 1;
  const allowed = SPECIALS.filter((k) => k !== 'schneekugel' || winter);
  const last = new Map<string, number>();
  for (const g of gifts) if (!g.deleted && g.special && g.wonAt != null) last.set(g.special, Math.max(last.get(g.special) ?? 0, g.wonAt));
  // in winter the snow globe goes first among those not had yet
  const fresh = allowed.filter((k) => !last.has(k));
  if (fresh.length) return winter && fresh.includes('schneekugel') ? 'schneekugel' : fresh[0];
  return [...allowed].sort((a, b) => last.get(a)! - last.get(b)!)[0];
}
