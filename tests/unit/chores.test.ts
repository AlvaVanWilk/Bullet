import { describe, expect, it } from 'vitest';
import { allClean, dayBudget, doneOnDay, dueChores, dueDay, emptyPlan, planDone, dueLabel, lengthLabel, planChores, rhythmLabel, urgency } from '../../src/lib/chores';
import { DEFAULT_SETTINGS, type Chore } from '../../src/lib/model';
import { CHORE_TASK_ID, Store } from '../../src/store/store';
import { dayItems } from '../../src/lib/logic';

function chore(id: string, extra: Partial<Chore> = {}): Chore {
  return { id, type: 'chore', updatedAt: 1, name: id, every: 1, unit: 'wochen', min: 15, max: 15, createdAt: 1, ...extra };
}
const DAY = '2026-10-14';

describe('chores', () => {
  it('are due when their rhythm has run, sooner when done shorter', () => {
    const c = chore('bad', { lastDone: '2026-10-07' });
    expect(dueDay(c)).toBe('2026-10-14');
    expect(urgency(c, DAY)).toBe(1);
    // done half: due after half the time
    expect(dueDay({ ...c, lastShare: 0.5 })).toBe('2026-10-11');
    expect(dueLabel(c, '2026-10-12')).toBe('in 2 Tagen');
    expect(dueLabel(chore('neu'), DAY)).toBe('noch nie gemacht');
    expect(rhythmLabel({ every: 3, unit: 'tage' })).toBe('alle 3 Tage');
    expect(rhythmLabel({ every: 1, unit: 'monate' })).toBe('monatlich');
    expect(lengthLabel({ min: 20, max: 30 })).toBe('20–30 Min');
  });

  it('are planned most due first, as fits the time; a range is shortened, what does not fit is passed over', () => {
    const chores = [
      chore('waesche', { min: 20, max: 30, lastDone: '2026-09-30', createdAt: 1 }), // two weeks: most due
      chore('fenster', { min: 45, max: 45, lastDone: '2026-10-05', createdAt: 2 }),
      chore('bad', { min: 10, max: 10, lastDone: '2026-10-06', createdAt: 3 }),
      chore('staub', { min: 10, max: 10, lastDone: '2026-10-13', createdAt: 4 }), // not due
    ];
    expect(planChores(chores, DAY, 60).map((i) => `${i.choreId}:${i.minutes}`)).toEqual(['waesche:30', 'bad:10']);
    // little time: the washing done shorter
    expect(planChores(chores, DAY, 25).map((i) => `${i.choreId}:${i.minutes}`)).toEqual(['waesche:25']);
    // what is kept takes its time first; skipped ones stay out
    expect(planChores(chores, DAY, 60, [{ choreId: 'staub', minutes: 10, done: true }], ['bad']).map((i) => i.choreId)).toEqual(['staub', 'waesche']);
    expect(dayBudget({ ...DEFAULT_SETTINGS, choreMinutes: [10, 20, 30, 40, 50, 60, 70] }, DAY)).toBe(30);
  });

  it('come with a smart task that plans the day it is written into; ticked, they start their rhythm anew', () => {
    let t = 1000;
    const s = new Store(() => (t += 10));
    s.persist = false;
    s.today = () => DAY;
    const wash = s.addChore('Wäsche')!;
    s.updateChore(wash.id, { min: 20, max: 30 });
    const bath = s.addChore('Bad putzen')!;
    s.updateChore(bath.id, { min: 50, max: 50 });
    expect(s.task(CHORE_TASK_ID)!.smart).toBe('haushalt');
    s.setChoreBudget(DAY, 60);
    s.addEntry(CHORE_TASK_ID, DAY);
    // both never done: the first fits whole... the second does not fit after it
    expect(s.choreDay(DAY)!.items.map((i) => `${i.choreId === wash.id ? 'w' : 'b'}:${i.minutes}`)).toEqual(['w:30']);
    s.tickChore(DAY, wash.id, true);
    expect(s.chore(wash.id)).toMatchObject({ lastDone: DAY, lastShare: 1 });
    expect(dayItems(s.snapshot(), DAY, DAY).find((i) => i.task.id === CHORE_TASK_ID)!.state).toBe('done');
    // unticked: as it was
    s.tickChore(DAY, wash.id, false);
    expect(s.chore(wash.id)!.lastDone).toBeNull();
    // swapped out: the next one due that fits takes its place
    s.swapChore(DAY, wash.id);
    expect(s.choreDay(DAY)!.items.map((i) => i.choreId)).toEqual([bath.id]);
    // taken out: nothing in its place
    s.dropChore(DAY, bath.id);
    expect(s.choreDay(DAY)!.items).toEqual([]);
    // done besides on the household page, then counted in: it takes its time, the rest is planned anew
    s.tickChore(DAY, bath.id, true);
    expect(s.choreDay(DAY)!.extra.map((i) => i.choreId)).toEqual([bath.id]);
    s.countChoreIn(DAY, bath.id);
    expect(s.choreDay(DAY)!.extra).toEqual([]);
    expect(s.choreDay(DAY)!.items.map((i) => i.choreId)).toEqual([bath.id]);
    // the box of the smart task unticks all, and ticks all again
    s.toggleDone(CHORE_TASK_ID, DAY);
    expect(s.choreDay(DAY)!.items.some((i) => i.done)).toBe(false);
    s.toggleDone(CHORE_TASK_ID, DAY);
    expect(s.choreDay(DAY)!.items.every((i) => i.done)).toBe(true);
    expect(s.task(CHORE_TASK_ID)!.doneAt).toBeNull();
  });

  it('keep each tick as a record of its own, so two devices ticking at once both count', () => {
    let t = 1000;
    const make = () => { const s = new Store(() => (t += 10)); s.persist = false; s.today = () => DAY; return s; };
    const a = make();
    const one = a.addChore('Bad')!;
    const two = a.addChore('Boden')!;
    a.addEntry(CHORE_TASK_ID, DAY);
    const b = make();
    b.applyRemote([...a.records.values()]);
    // ticked on each device at the same time
    a.tickChore(DAY, one.id, true);
    b.tickChore(DAY, two.id, true);
    const changed = (s: Store) => [...s.records.values()].filter((r) => r.type === 'choretick');
    a.applyRemote(changed(b));
    b.applyRemote(changed(a));
    for (const s of [a, b]) expect(s.choreDay(DAY)!.items.every((i) => i.done)).toBe(true);
    // the stored plan says nothing about done
    const plan = a.records.get(`choreday-${DAY}`) as { items: { done: boolean }[] };
    expect(plan.items.every((i) => !i.done)).toBe(true);
  });

  it('can be told when they were last done; nothing due when planned is as good as done; a chore longer than any day is said', () => {
    let t = 1000;
    const s = new Store(() => (t += 10));
    s.persist = false;
    s.today = () => DAY;
    const c = s.addChore('Fenster')!;
    s.setChoreLastDone(c.id, '2026-10-12');
    expect(s.chore(c.id)).toMatchObject({ lastDone: '2026-10-12', lastShare: 1 });
    s.setChoreLastDone(c.id, null);
    expect(s.chore(c.id)!.lastDone).toBeNull();
    // "heute" ticks it today
    s.setChoreLastDone(c.id, DAY);
    expect(s.choreDay(DAY)!.extra.map((i) => i.choreId)).toEqual([c.id]);
    // nothing due any more: the smart task's day is done at once
    s.addEntry(CHORE_TASK_ID, DAY);
    expect(s.choreDay(DAY)!.items).toEqual([]);
    expect(dayItems(s.snapshot(), DAY, DAY).find((i) => i.task.id === CHORE_TASK_ID)!.state).toBe('done');
  });
  it('put an important one ("!") first once due, but a plain one left long enough catches up', () => {
    const kitchen = chore('kueche', { every: 1, unit: 'tage', lastDone: '2026-10-12', createdAt: 1 });
    const wash = chore('waesche', { every: 1, unit: 'tage', lastDone: '2026-10-12', createdAt: 2, important: true });
    // both left two days: the washing first
    expect(dueChores([kitchen, wash], DAY).map((c) => c.id)).toEqual(['waesche', 'kueche']);
    // the kitchen left five days, the washing two: the kitchen first
    expect(dueChores([{ ...kitchen, lastDone: '2026-10-09' }, wash], DAY).map((c) => c.id)).toEqual(['kueche', 'waesche']);
    // not due yet stays not due, important or not
    expect(dueChores([{ ...wash, every: 1, unit: 'wochen' }], DAY)).toEqual([]);
  });
  it('when the time is short: the pressing ones all come in, and what has lain longest gets more of the time', () => {
    const just = chore('kueche', { every: 1, unit: 'wochen', min: 10, max: 30, lastDone: '2026-10-07' }); // due today
    const half = chore('bad', { every: 1, unit: 'wochen', min: 10, max: 30, lastDone: '2026-10-04' }); // three days over
    const long = chore('keller', { every: 1, unit: 'wochen', min: 10, max: 30, lastDone: '2026-09-23' }); // three weeks
    const mins = (budget: number, list = [just, half, long]) =>
      Object.fromEntries(planChores(list, DAY, budget).map((i) => [i.choreId, i.minutes]));
    // everything fits: everything in full, nothing to decide
    expect(mins(90)).toEqual({ keller: 30, bad: 30, kueche: 30 });
    // not enough: all three come in, the time leans towards what has lain longest
    const m = mins(60);
    expect(m.keller + m.bad + m.kueche).toBe(60);
    expect(m.keller).toBeGreaterThan(m.bad);
    expect(m.bad).toBeGreaterThan(m.kueche);
    expect(m.kueche).toBeGreaterThanOrEqual(10);
    // done short last time, it is due sooner and so gets more now
    const fullBefore = { ...just, lastDone: '2026-10-06' };
    expect(mins(40, [fullBefore, half]).kueche).toBeLessThanOrEqual(mins(40, [fullBefore, half]).bad);
    const n = mins(35, [{ ...fullBefore, lastShare: 0.5 }, half]);
    expect(n.kueche).toBeGreaterThan(n.bad);
  });
  it('a free day is not "alles sauber" while chores are due; a deleted chore leaves the plan; "zuletzt gemacht" unticks today', () => {
    let t = 1000;
    const s = new Store(() => (t += 10));
    s.persist = false;
    s.today = () => DAY;
    const bath = s.addChore('Bad')!;
    const floor = s.addChore('Boden')!;
    // no time today: nothing planned, but not clean and not done either
    s.setChoreBudget(DAY, 0);
    s.addEntry(CHORE_TASK_ID, DAY);
    expect(s.choreDay(DAY)!.items).toEqual([]);
    expect(allClean(s.choreDay(DAY))).toBe(false);
    expect(planDone(s.choreDay(DAY))).toBe(false);
    // time again: both planned; one deleted, it leaves the plan, and ticking the other makes the day done
    s.setChoreBudget(DAY, 60);
    expect(s.choreDay(DAY)!.items).toHaveLength(2);
    s.deleteChore(bath.id);
    expect(s.choreDay(DAY)!.items.map((i) => i.choreId)).toEqual([floor.id]);
    s.tickChore(DAY, floor.id, true);
    expect(planDone(s.choreDay(DAY))).toBe(true);
    // done yesterday after all: today's tick goes
    s.setChoreLastDone(floor.id, '2026-10-13');
    expect(s.choreDay(DAY)!.items[0].done).toBe(false);
    expect(s.chore(floor.id)!.lastDone).toBe('2026-10-13');
  });

  it('says why there is nothing in the plan: no time, or all of it left out; neither is "alles sauber"', () => {
    let t = 1000;
    const s = new Store(() => (t += 10));
    s.persist = false;
    s.today = () => DAY;
    const bath = s.addChore('Bad')!;
    const say = () => emptyPlan(s.choreDay(DAY), 30);
    expect(say()).toBeNull();
    s.setChoreBudget(DAY, 0);
    s.addEntry(CHORE_TASK_ID, DAY);
    expect(say()).toBe('Heute passt nichts in die Zeit (30 Minuten).');
    s.setChoreBudget(DAY, 60);
    expect(say()).toBeNull();
    // left out for today: nothing to do, but nothing is clean either
    s.dropChore(DAY, bath.id);
    expect(s.choreDay(DAY)!.items).toEqual([]);
    expect(say()).toBeTruthy();
    expect(allClean(s.choreDay(DAY))).toBe(false);
    expect(planDone(s.choreDay(DAY))).toBe(false);
    // done after all, besides: ticked on that day, whoever ticked it
    expect(doneOnDay(s.snapshot(), s.chore(bath.id)!, DAY)).toBe(false);
    s.tickChore(DAY, bath.id, true);
    expect(doneOnDay(s.snapshot(), s.chore(bath.id)!, DAY)).toBe(true);
    expect(doneOnDay(s.snapshot(), s.chore(bath.id)!, '2026-10-13')).toBe(false);
  });
});
