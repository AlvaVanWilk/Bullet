import { describe, expect, it } from 'vitest';
import { addDays } from '../../src/lib/dates';
import { activeSpecial, GIFT_MS, giftHour, giftToday, isGiftDay, nextSpecial, SPECIAL_MS, SPECIALS } from '../../src/lib/gifts';
import type { Gift } from '../../src/lib/model';
import { Store } from '../../src/store/store';

function makeStore(start: number) {
  let t = start;
  const s = new Store(() => (t += 10));
  s.persist = false;
  return { s, at: (ms: number) => { t = ms; } };
}

describe('the surprise package', () => {
  it('comes now and then: about once a week, never two days in a row, at an hour of its own', () => {
    let n = 0;
    let day = '2026-01-01';
    let last = '';
    for (let i = 0; i < 365; i++) {
      if (isGiftDay(day)) {
        n++;
        if (last) expect(addDays(last, 2) < day).toBe(true);
        last = day;
        expect(giftHour(day)).toBeGreaterThanOrEqual(8);
        expect(giftHour(day)).toBeLessThan(16);
      }
      day = addDays(day, 1);
    }
    expect(n).toBeGreaterThan(30);
    expect(n).toBeLessThan(80);
  });

  it('hides a task that lay around; taken on, it runs two hours, stays put, and done in time it is won', () => {
    let day = '2026-12-01';
    while (!isGiftDay(day)) day = addDays(day, 1);
    const morning = Date.parse(`${day}T06:00:00`);
    const { s, at } = makeStore(morning - 40 * 86400000);
    const a = s.addTask('Keller aufräumen')!;
    at(morning);
    expect(giftToday(s.snapshot(), day, morning, giftHour(day) - 1).kind).toBe('none');
    const offer = giftToday(s.snapshot(), day, morning, giftHour(day));
    expect(offer).toMatchObject({ kind: 'offered', task: { id: a.id } });
    const t0 = Date.parse(`${day}T10:00:00`);
    at(t0);
    s.acceptGift(day, a.id);
    expect(s.snapshot().entries.map((e) => e.taskId)).toEqual([a.id]);
    expect(giftToday(s.snapshot(), day, t0 + 1000, 10).kind).toBe('running');
    // neither the beach chair nor deleting while it runs
    s.park([a.id], true);
    s.deleteTask(a.id);
    expect(s.task(a.id)!.parked).toBeFalsy();
    expect(s.task(a.id)?.deleted).toBeFalsy();
    at(t0 + 3600_000);
    s.toggleDone(a.id, day);
    expect(giftToday(s.snapshot(), day, t0 + 3600_000, 11).kind).toBe('winning');
    s.winGift(day);
    const g = s.gift(day)!;
    expect(g.special).toBe(nextSpecial([], day));
    expect(giftToday(s.snapshot(), day, t0 + 3700_000, 11).kind).toBe('won');
    expect(activeSpecial(s.snapshot(), g.wonAt! + SPECIAL_MS - 1)?.id).toBe(g.id);
    expect(activeSpecial(s.snapshot(), g.wonAt! + SPECIAL_MS)).toBeNull();
  });

  it('runs out quietly after two hours', () => {
    let day = '2026-12-01';
    while (!isGiftDay(day)) day = addDays(day, 1);
    const t0 = Date.parse(`${day}T10:00:00`);
    const { s, at } = makeStore(t0 - 40 * 86400000);
    const a = s.addTask('Steuer')!;
    at(t0);
    s.acceptGift(day, a.id);
    expect(giftToday(s.snapshot(), day, t0 + GIFT_MS + 1000, 12).kind).toBe('missed');
    at(t0 + GIFT_MS + 1000);
    s.toggleDone(a.id, day);
    s.winGift(day);
    expect(s.gift(day)!.wonAt).toBeFalsy();
    // and it may go to the beach chair again
    s.toggleDone(a.id, day);
    s.park([a.id], true);
    expect(s.task(a.id)!.parked).toBeTruthy();
  });

  it('brings one special after the other, the snow globe only in winter', () => {
    const won = (special: string, wonAt: number): Gift => ({ id: special, type: 'gift', updatedAt: 1, day: '2026-07-01', special, wonAt });
    expect(nextSpecial([], '2026-07-01')).toBe(SPECIALS[0]);
    expect(nextSpecial([], '2026-12-11')).toBe('schneekugel');
    const summer = SPECIALS.filter((k) => k !== 'schneekugel');
    const all = summer.map((k, i) => won(k, i + 1));
    expect(nextSpecial(all.slice(0, 2), '2026-07-01')).toBe(summer[2]);
    expect(nextSpecial(all, '2026-07-01')).toBe(summer[0]);
    expect(SPECIALS.length).toBeGreaterThanOrEqual(5);
  });
});
