// Training: the times on each machine, in order, and how each compares with the
// one before (what got better shows green; nothing ever shows as worse).

import { compareDays, type DayKey } from './dates';
import type { Exercise, Lift } from './model';
import type { Snapshot } from './logic';

/** The machines, in the order they were written down. */
export function exercisesOf(s: Snapshot): Exercise[] {
  return s.exercises.filter((e) => !e.deleted).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
}

/** The times on a machine, oldest first. */
export function liftsOf(s: Snapshot, exerciseId: string): Lift[] {
  return s.lifts
    .filter((l) => !l.deleted && l.exerciseId === exerciseId)
    .sort((a, b) => compareDays(a.day, b.day) || a.createdAt - b.createdAt);
}

/** What got better than the time before (each number on its own), and whether it is the heaviest yet. */
export interface Better {
  weight: boolean;
  reps: boolean;
  sets: boolean;
  /** heavier than ever before */
  best: boolean;
  /** better as a whole: heavier, or as heavy and more often */
  any: boolean;
}

export function better(lift: Lift, before: Lift[]): Better {
  const prev = before[before.length - 1];
  if (!prev) return { weight: false, reps: false, sets: false, best: false, any: false };
  const weight = lift.weight > prev.weight;
  // more repetitions count only if it was not lighter (lighter and more is no step up)
  const reps = lift.reps > prev.reps && lift.weight >= prev.weight;
  const sets = (lift.sets ?? 0) > (prev.sets ?? 0) && lift.weight >= prev.weight && lift.reps >= prev.reps;
  const best = lift.weight > Math.max(...before.map((l) => l.weight));
  return { weight, reps, sets, best, any: weight || reps || sets };
}

/** Each time with how it compares with the one before, newest first. */
export function historyOf(s: Snapshot, exerciseId: string): { lift: Lift; better: Better }[] {
  const all = liftsOf(s, exerciseId);
  return all.map((lift, i) => ({ lift, better: better(lift, all.slice(0, i)) })).reverse();
}

/** A number as written in Germany: 22,5. */
export const num = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',').replace('-', '−');
export const parseNum = (v: string) => {
  const n = parseFloat(v.replace(',', '.').replace(/[−–]/g, '-'));
  return Number.isFinite(n) ? n : NaN;
};

// --- rest: what was worked lately needs a few days ------------------------------------------

/** The muscle groups to choose for a machine, and how many days each wants to rest. */
export const MUSCLES: { key: string; label: string; rest: number }[] = [
  { key: 'beine', label: 'Beine', rest: 3 },
  { key: 'po', label: 'Po', rest: 3 },
  { key: 'ruecken', label: 'Rücken', rest: 3 },
  { key: 'brust', label: 'Brust', rest: 3 },
  { key: 'schultern', label: 'Schultern', rest: 2 },
  { key: 'arme', label: 'Arme', rest: 2 },
  { key: 'bauch', label: 'Bauch', rest: 1 },
  { key: 'ganz', label: 'Ganzkörper', rest: 3 },
  { key: 'ausdauer', label: 'Ausdauer', rest: 1 },
];
const restOf = (key: string) => MUSCLES.find((m) => m.key === key)?.rest ?? 2;

/** Whether two machines work the same muscles (one for the whole body shares with all but endurance). */
function shares(a: Exercise, b: Exercise): boolean {
  if (a.id === b.id) return true;
  const ma = a.muscles ?? [];
  const mb = b.muscles ?? [];
  if (!ma.length || !mb.length) return false;
  if ((ma.includes('ganz') && mb.some((m) => m !== 'ausdauer')) || (mb.includes('ganz') && ma.some((m) => m !== 'ausdauer'))) return true;
  return ma.some((m) => mb.includes(m));
}

const daysBetween = (a: DayKey, b: DayKey) => Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 86400000);

/**
 * rest: its muscles were worked too lately (on it or another machine), so many days still;
 * due: free, and it has been a while since it was done (a good time to do it again);
 * free: free; new: never done.
 */
export interface Rest { state: 'rest' | 'due' | 'free' | 'new'; daysLeft: number; since: number | null }

export function restOfExercise(s: Snapshot, e: Exercise, today: DayKey): Rest {
  const all = exercisesOf(s);
  const need = Math.max(1, ...(e.muscles?.length ? e.muscles.map(restOf) : [2]));
  let lastShared: DayKey | null = null;
  let lastOwn: DayKey | null = null;
  for (const l of s.lifts) {
    if (l.deleted || compareDays(l.day, today) > 0) continue;
    const other = all.find((x) => x.id === l.exerciseId);
    if (!other) continue;
    if (other.id === e.id && (!lastOwn || compareDays(l.day, lastOwn) > 0)) lastOwn = l.day;
    if (shares(e, other) && (!lastShared || compareDays(l.day, lastShared) > 0)) lastShared = l.day;
  }
  const since = lastOwn ? daysBetween(lastOwn, today) : null;
  if (lastShared) {
    const gone = daysBetween(lastShared, today);
    if (gone < need) return { state: 'rest', daysLeft: need - gone, since };
  }
  if (since == null) return { state: 'new', daysLeft: 0, since };
  // rested, and some days more: now it is time again
  return { state: since >= need + 2 ? 'due' : 'free', daysLeft: 0, since };
}
