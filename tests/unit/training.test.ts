import { describe, expect, it } from 'vitest';
import { better, historyOf, liftsOf, num, parseNum, restOfExercise } from '../../src/lib/training';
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
});
