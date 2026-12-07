// Training: the times on each machine, in order, and how each compares with the
// one before (what got better shows green; nothing ever shows as worse).

import { compareDays } from './dates';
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
export const num = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
export const parseNum = (v: string) => {
  const n = parseFloat(v.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};
