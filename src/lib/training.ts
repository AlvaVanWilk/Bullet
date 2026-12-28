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
 * free: free; new: never done. (`without`: a time that does not count, the one being written.)
 */
export interface Rest { state: 'rest' | 'due' | 'free' | 'new'; daysLeft: number; since: number | null }

export function restOfExercise(s: Snapshot, e: Exercise, today: DayKey, without?: string): Rest {
  const all = exercisesOf(s);
  const need = Math.max(1, ...(e.muscles?.length ? e.muscles.map(restOf) : [2]));
  let lastShared: DayKey | null = null;
  let lastOwn: DayKey | null = null;
  for (const l of s.lifts) {
    if (l.deleted || l.id === without || compareDays(l.day, today) > 0) continue;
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

// --- what to aim for this time: double progression -------------------------------------------
//
// The usual way to get stronger safely (ACSM, for adults and for women over 40 too): stay
// in a range of 8–12 repetitions. As long as not every set reaches 12, keep the weight and
// aim for one repetition more; once every set reaches 12, a little more weight (about 5 %,
// in the steps machines have) and back to 8. Sets: several are better than one (2–4 per
// exercise, ACSM), so the aim is 3: the first time 2, then one more set on a day the weight
// stays (one change at a time, then the repetitions wait), never more than 3 suggested.
// Machines for endurance (levels, minutes) just keep what was done last time.

export const REP_LOW = 8;
export const REP_HIGH = 12;
/** the sets aimed for on a machine */
export const SET_GOAL = 3;
const ENDURANCE = new Set(['laufband', 'fahrrad', 'crosstrainer', 'matte']);
const LEGS = new Set(['beinpresse', 'kniebeuge', 'adduktor']);

export interface Suggestion {
  /** the weight to try (null: none yet, choose one) */
  weight: number | null;
  reps: number;
  sets: number;
  /** why, in a few words */
  why: string;
}

/** How much more weight a step up is: about 5 %, in steps of 2.5 kg (legs 5 kg); 1 for levels. */
export function stepOf(e: Exercise, weight: number): number {
  if (e.unit === 'stufe') return 1;
  const unit = LEGS.has(e.icon ?? '') ? 5 : 2.5;
  return Math.max(unit, Math.round((Math.abs(weight) * 0.05) / unit) * unit);
}

/** What to aim for; with `before`, as it was before that day (today's own sets do not move the aim). */
export function suggest(s: Snapshot, e: Exercise, before?: DayKey): Suggestion {
  const all = liftsOf(s, e.id).filter((l) => !before || compareDays(l.day, before) < 0);
  const last = all[all.length - 1];
  if (!last) return { weight: null, reps: 10, sets: 2, why: 'Erstes Mal: ein Gewicht wählen, mit dem 12 Wiederholungen gut gehen.' };
  const rows = last.rows?.length ? last.rows : Array.from({ length: last.sets ?? 1 }, () => ({ w: last.weight, r: last.reps }));
  const sets = Math.max(1, Math.min(3, rows.length));
  if (e.unit === 'stufe' || ENDURANCE.has(e.icon ?? '') || (e.muscles ?? []).includes('ausdauer')) {
    return { weight: last.weight, reps: last.reps, sets, why: 'Wie beim letzten Mal.' };
  }
  const top = last.weight;
  const atTop = rows.filter((x) => x.w === top);
  if (atTop.every((x) => x.r >= REP_HIGH)) {
    // help below zero: a step up is a step less help, at most to none
    const w = Math.round((top + stepOf(e, top)) * 100) / 100;
    return { weight: top < 0 ? Math.min(0, w) : w, reps: REP_LOW, sets, why: `Alle Sätze mit ${REP_HIGH} geschafft: etwas mehr Gewicht, dafür wieder ${REP_LOW} Wiederholungen.` };
  }
  const least = Math.min(...atTop.map((x) => x.r));
  // the weight stays: fewer sets than aimed for → one set more (the repetitions as they were)
  if (sets < SET_GOAL) {
    return { weight: top, reps: Math.max(REP_LOW, Math.min(REP_HIGH, least)), sets: sets + 1, why: `Gleiches Gewicht, ein Satz mehr (auf ${SET_GOAL} hin).` };
  }
  const reps = Math.min(REP_HIGH, Math.max(REP_LOW, least + 1));
  return { weight: top, reps, sets, why: least < REP_LOW ? `Gleiches Gewicht, auf ${REP_LOW} Wiederholungen kommen.` : 'Gleiches Gewicht, eine Wiederholung mehr.' };
}

// --- levels ----------------------------------------------------------------------------------
//
// Where a machine stands for a woman of 42: the strength of one repetition (estimated from
// a set, Epley: weight × (1 + reps / 30)) as a share of body weight, against the usual
// standards for women (novice / intermediate / advanced, as in common strength standards
// tables), taken down a little for the age (about 7 % at 42). Rough on purpose: machines
// differ from one gym to the next. No levels for endurance, levels of a machine, or mats.

export const LEVELS = ['Anfängerin', 'Fortgeschrittene', 'Profi'] as const;
const AGE = 0.93;
/** share of body weight (1 repetition) from which one is intermediate, and advanced */
const STANDARDS: Record<string, [number, number]> = {
  beinpresse: [1.4, 2.2],
  latzug: [0.55, 0.85],
  rudern: [0.55, 0.85],
  brustpresse: [0.5, 0.8],
  butterfly: [0.35, 0.6],
  beinstrecker: [0.7, 1.1],
  beinbeuger: [0.5, 0.8],
  schulterpresse: [0.4, 0.65],
  kabelzug: [0.25, 0.45],
  hantel: [0.13, 0.22],
  bank: [0.55, 0.9],
  kniebeuge: [0.9, 1.4],
  kettlebell: [0.2, 0.35],
  bauch: [0.35, 0.6],
  adduktor: [0.6, 1.0],
  // pull-ups: the share of the body lifted (with help below zero)
  klimmzug: [0.8, 1.15],
};
/** about the average for a woman in Germany */
export const DEFAULT_BODY_WEIGHT = 68;

export const oneRep = (w: number, r: number) => w * (1 + Math.min(r, 15) / 30);

export interface Level { level: number; label: string; /** the 1-repetition strength still to go to the next (kg), none at the top */ toNext: number | null }

export function levelOf(e: Exercise, lifts: Lift[], bodyWeight: number | null | undefined): Level | null {
  const std = STANDARDS[e.icon ?? ''];
  if (!std || e.unit === 'stufe' || !lifts.length) return null;
  const bw = bodyWeight && bodyWeight > 30 ? bodyWeight : DEFAULT_BODY_WEIGHT;
  const pull = e.icon === 'klimmzug';
  const best = Math.max(...lifts.flatMap((l) => (l.rows?.length ? l.rows : [{ w: l.weight, r: l.reps }]).map((x) => oneRep(pull ? bw + x.w : x.w, x.r))));
  const marks = std.map((m) => m * AGE * bw);
  const level = best >= marks[1] ? 2 : best >= marks[0] ? 1 : 0;
  return { level, label: LEVELS[level], toNext: level < 2 ? Math.max(0, marks[level] - best) : null };
}

/** The weight at a number of repetitions that would reach a level (to say "noch … kg bei 10"). */
export const weightFor = (strength: number, reps: number) => strength / (1 + reps / 30);
