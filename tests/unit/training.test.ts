import { describe, expect, it } from 'vitest';
import { better, historyOf, levelOf, liftsOf, num, parseNum, restOfExercise, suggest } from '../../src/lib/training';
import { reachedOnLift } from '../../src/lib/milestones';
import { Store } from '../../src/store/store';
import type { Lift } from '../../src/lib/model';

function makeStore() {
  let t = 1000;
  const s = new Store(() => (t += 10));
  s.persist = false;
  return s;
}
const lift = (weight: number, reps: number, sets: number | null = null): Lift =>
  ({ id: `${weight}-${reps}`, type: 'lift', updatedAt: 0, exerciseId: 'x', day: '2026-12-01', weight, reps, sets, createdAt: 0 });

describe('training', () => {
  it('keeps every time: a new one never overwrites an old one', () => {
    const s = makeStore();
    const e = s.addExercise('  Beinpresse ')!;
    expect(e.name).toBe('Beinpresse');
    s.addLift(e.id, 60, 10, 3, '2026-12-01');
    s.addLift(e.id, 65, 10, 3, '2026-12-04');
    s.addLift(e.id, 62.5, 12, null, '2026-12-03');
    expect(liftsOf(s.snapshot(), e.id).map((l) => l.weight)).toEqual([60, 62.5, 65]);
    expect(historyOf(s.snapshot(), e.id).map((h) => h.lift.day)).toEqual(['2026-12-04', '2026-12-03', '2026-12-01']);
    expect(s.addLift(e.id, 60, 0, null, '2026-12-05')).toBeNull();
    s.deleteExercise(e.id);
    expect(liftsOf(s.snapshot(), e.id)).toHaveLength(0);
  });
  it('shows green what got better than the time before, never as worse; a star for the heaviest yet', () => {
    expect(better(lift(60, 10), [])).toMatchObject({ any: false, best: false });
    expect(better(lift(65, 8), [lift(60, 10)])).toMatchObject({ weight: true, reps: false, best: true, any: true });
    expect(better(lift(60, 12), [lift(60, 10)])).toMatchObject({ weight: false, reps: true, any: true });
    // lighter with more repetitions is no step up
    expect(better(lift(55, 14), [lift(60, 10)])).toMatchObject({ reps: false, any: false });
    expect(better(lift(60, 10, 4), [lift(60, 10, 3)])).toMatchObject({ sets: true, any: true });
    // heavier than last time, not than ever: green, no star
    expect(better(lift(65, 10), [lift(70, 10), lift(60, 10)])).toMatchObject({ weight: true, best: false });
  });
  it('takes help below zero: less help is better', () => {
    expect(better(lift(-25, 8), [lift(-30, 8)])).toMatchObject({ weight: true, best: true });
    expect(better(lift(-30, 10), [lift(-30, 8)])).toMatchObject({ reps: true });
    expect(parseNum('−22,5')).toBe(-22.5);
    expect(num(-22.5)).toBe('−22,5');
    const s = makeStore();
    const e = s.addExercise('Klimmzug')!;
    expect(s.addLift(e.id, -30, 6, 3, '2026-12-01')!.weight).toBe(-30);
  });
  it('lets the muscles rest: a machine of the same group rests too; due again some days after', () => {
    const s = makeStore();
    const presse = s.addExercise('Beinpresse')!;
    s.updateExercise(presse.id, { muscles: ['beine'] });
    const curl = s.addExercise('Beinbeuger')!;
    s.updateExercise(curl.id, { muscles: ['beine'] });
    const lat = s.addExercise('Latzug')!;
    s.updateExercise(lat.id, { muscles: ['ruecken'] });
    s.addLift(presse.id, 60, 10, 3, '2026-12-05');
    s.addLift(lat.id, 30, 10, 3, '2026-11-25');
    const snap = s.snapshot();
    expect(restOfExercise(snap, s.exercise(presse.id)!, '2026-12-06')).toMatchObject({ state: 'rest', daysLeft: 2 });
    expect(restOfExercise(snap, s.exercise(curl.id)!, '2026-12-06')).toMatchObject({ state: 'rest', daysLeft: 2 });
    expect(restOfExercise(snap, s.exercise(presse.id)!, '2026-12-08')).toMatchObject({ state: 'free' });
    expect(restOfExercise(snap, s.exercise(presse.id)!, '2026-12-10')).toMatchObject({ state: 'due' });
    expect(restOfExercise(snap, s.exercise(curl.id)!, '2026-12-10')).toMatchObject({ state: 'new' });
    expect(restOfExercise(snap, s.exercise(lat.id)!, '2026-12-06')).toMatchObject({ state: 'due' });
  });
  it('writes set by set: the time sums them up; a set taken back', () => {
    const s = makeStore();
    const e = s.addExercise('Beinpresse', 'beinpresse')!;
    let l = s.addSet(null, e.id, '2026-12-07', 70, 10)!;
    l = s.addSet(l.id, e.id, '2026-12-07', 75, 9)!;
    l = s.addSet(l.id, e.id, '2026-12-07', 75, 10)!;
    expect(l).toMatchObject({ weight: 75, reps: 10, sets: 3 });
    expect(liftsOf(s.snapshot(), e.id)).toHaveLength(1);
    s.removeSet(l.id, 2);
    expect(s.records.get(l.id)).toMatchObject({ weight: 75, reps: 9, sets: 2 });
    // one of them put right: the time is summed up anew; what is no number is not taken
    s.changeSet(l.id, 0, { w: 80 });
    expect(s.records.get(l.id)).toMatchObject({ weight: 80, reps: 10, sets: 2 });
    s.changeSet(l.id, 1, { r: 0 });
    s.changeSet(l.id, 5, { r: 12 });
    expect(s.records.get(l.id)).toMatchObject({ weight: 80, reps: 10, sets: 2, rows: [{ w: 80, r: 10 }, { w: 75, r: 9 }] });
  });
  it('while writing today, looks back at the time before and lets only that count for the rest', () => {
    const s = makeStore();
    const e = s.addExercise('Beinpresse', 'beinpresse')!;
    s.updateExercise(e.id, { muscles: ['beine'] });
    s.addLift(e.id, 60, 10, 3, '2026-12-01');
    const l = s.addSet(null, e.id, '2026-12-07', 60, 11)!;
    const ex = s.exercise(e.id)!;
    // what is good for today stays what it was before the first set was written
    expect(suggest(s.snapshot(), ex, '2026-12-07')).toMatchObject({ weight: 60, reps: 11, sets: 3 });
    expect(restOfExercise(s.snapshot(), ex, '2026-12-07')).toMatchObject({ state: 'rest' });
    expect(restOfExercise(s.snapshot(), ex, '2026-12-07', l.id)).toMatchObject({ state: 'due' });
  });
  it('suggests by double progression: one repetition more, or more weight once all sets reach 12', () => {
    const s = makeStore();
    const e = s.addExercise('Latzug', 'latzug')!;
    expect(suggest(s.snapshot(), s.exercise(e.id)!)).toMatchObject({ weight: null, reps: 10, sets: 2 });
    let l = s.addSet(null, e.id, '2026-12-01', 30, 10)!;
    l = s.addSet(l.id, e.id, '2026-12-01', 30, 9)!;
    // two sets: the weight stays, one set more (towards three), the repetitions as they were
    expect(suggest(s.snapshot(), s.exercise(e.id)!)).toMatchObject({ weight: 30, reps: 9, sets: 3 });
    let n = s.addSet(null, e.id, '2026-12-02', 30, 10)!;
    n = s.addSet(n.id, e.id, '2026-12-02', 30, 10)!;
    n = s.addSet(n.id, e.id, '2026-12-02', 30, 9)!;
    // three sets: one repetition more, never a fourth set
    expect(suggest(s.snapshot(), s.exercise(e.id)!)).toMatchObject({ weight: 30, reps: 10, sets: 3 });
    let m = s.addSet(null, e.id, '2026-12-04', 30, 12)!;
    m = s.addSet(m.id, e.id, '2026-12-04', 30, 12)!;
    m = s.addSet(m.id, e.id, '2026-12-04', 30, 12)!;
    expect(suggest(s.snapshot(), s.exercise(e.id)!)).toMatchObject({ weight: 32.5, reps: 8, sets: 3 });
    // help below zero: less help, at most none
    const k = s.addExercise('Klimmzug', 'klimmzug')!;
    s.addSet(null, k.id, '2026-12-04', -2.5, 12);
    expect(suggest(s.snapshot(), s.exercise(k.id)!)).toMatchObject({ weight: 0, reps: 8 });
  });
  it('places a machine on a level from the strength of one repetition and the body weight', () => {
    const s = makeStore();
    const e = s.addExercise('Beinpresse', 'beinpresse')!;
    const ex = () => s.exercise(e.id)!;
    expect(levelOf(ex(), [], 68)).toBeNull();
    s.addSet(null, e.id, '2026-12-01', 60, 10);
    expect(levelOf(ex(), liftsOf(s.snapshot(), e.id), 68)!.label).toBe('Anfängerin');
    s.addSet(null, e.id, '2026-12-04', 75, 10);
    expect(levelOf(ex(), liftsOf(s.snapshot(), e.id), 68)!.label).toBe('Fortgeschrittene');
    expect(levelOf(ex(), liftsOf(s.snapshot(), e.id), 50)!.label).toBe('Fortgeschrittene');
    s.addSet(null, e.id, '2026-12-08', 120, 10);
    expect(levelOf(ex(), liftsOf(s.snapshot(), e.id), 68)).toMatchObject({ label: 'Profi', toNext: null });
    const band = s.addExercise('Laufband', 'laufband')!;
    s.addSet(null, band.id, '2026-12-01', 6, 20);
    expect(levelOf(s.exercise(band.id)!, liftsOf(s.snapshot(), band.id), 68)).toBeNull();
  });
  it('gives a surprise for training: the first time, stronger, a record, without help', () => {
    const s = makeStore();
    const k = s.addExercise('Klimmzug', 'klimmzug')!;
    const a = s.addSet(null, k.id, '2026-12-01', -20, 6)!;
    expect(reachedOnLift(s.snapshot(), a, 68).map((r) => r.key)).toContain('training');
    const b = s.addSet(null, k.id, '2026-12-04', 0, 3)!;
    const keys = reachedOnLift(s.snapshot(), b, 68).map((r) => r.key);
    expect(keys).toEqual(expect.arrayContaining(['staerker', 'rekord', 'ohnehilfe']));
  });
});
