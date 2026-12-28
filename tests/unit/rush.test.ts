import { describe, expect, it } from 'vitest';
import { dayItems, nestDayItems } from '../../src/lib/logic';
import { foldRushDone, moveInRush, rushDaysLeft, rushProjects, rushQueue } from '../../src/lib/rush';
import { Store } from '../../src/store/store';

function makeStore() {
  let t = Date.parse('2026-12-18T09:00:00');
  const s = new Store(() => (t += 10));
  s.persist = false;
  return s;
}

describe('a final spurt', () => {
  it('lines the tasks up: important first, parts before their task, waiting ones apart', () => {
    const s = makeStore();
    const p = s.addProject('Weihnachten')!;
    const a = s.addTask('Karten schreiben', null, { projectId: p.id })!;
    const b = s.addTask('Plätzchen backen', null, { projectId: p.id })!;
    const c = s.addTask('Paket verschicken!', null, { projectId: p.id })!;
    const part = s.addTask('Mehl kaufen', null, { projectId: p.id, parentId: b.id })!;
    const w = s.addTask('Baum liefern lassen', null, { projectId: p.id })!;
    s.setPending([w.id], 'Händler');
    expect(rushProjects(s.snapshot())).toEqual([]);
    s.setRush(p.id, '2026-12-23');
    expect(rushProjects(s.snapshot()).map((x) => x.id)).toEqual([p.id]);
    const q = rushQueue(s.snapshot(), p.id);
    expect(q.queue.map((t) => t.id)).toEqual([c.id, a.id, part.id, b.id]);
    expect(q.waiting.map((t) => t.id)).toEqual([w.id]);
    expect(rushDaysLeft(s.project(p.id)!, '2026-12-18')).toBe(6);
    expect(rushDaysLeft(s.project(p.id)!, '2026-12-23')).toBe(1);
  });

  it('lets the parts of a task lying with someone else stand for themselves', () => {
    const s = makeStore();
    const p = s.addProject('Umzug')!;
    const top = s.addTask('Vertrag kündigen', null, { projectId: p.id })!;
    const part = s.addTask('Zählerstand ablesen', null, { projectId: p.id, parentId: top.id })!;
    s.setRush(p.id, '2026-12-20');
    s.setPending([top.id], 'Vermieterin');
    const q = rushQueue(s.snapshot(), p.id);
    expect(q.queue.map((t) => t.id)).toEqual([part.id]);
    expect(q.waiting.map((t) => t.id)).toEqual([top.id]);
  });

  it('keeps the order set by hand; new ones go to the end, with "!" to the front', () => {
    const s = makeStore();
    const p = s.addProject('Umzug')!;
    const a = s.addTask('A', null, { projectId: p.id })!;
    const b = s.addTask('B', null, { projectId: p.id })!;
    const c = s.addTask('C', null, { projectId: p.id })!;
    s.setRush(p.id, '2026-12-20');
    const ids = () => rushQueue(s.snapshot(), p.id).queue.map((t) => t.text);
    s.rankTasks(moveInRush(rushQueue(s.snapshot(), p.id).tops, c.id, 'first'));
    expect(ids()).toEqual(['C', 'A', 'B']);
    s.rankTasks(moveInRush(rushQueue(s.snapshot(), p.id).tops, b.id, 'up'));
    expect(ids()).toEqual(['C', 'B', 'A']);
    s.addRushTask(p.id, 'D');
    s.addRushTask(p.id, '! E');
    expect(ids()).toEqual(['E', 'C', 'B', 'A', 'D']);
    // done: out of the queue, the next one moves up
    s.doneOn(s.snapshot().tasks.find((t) => t.text === 'E')!.id, '2026-12-18');
    expect(ids()[0]).toBe('C');
    expect(rushQueue(s.snapshot(), p.id).done).toBe(1);
    void a;
    s.setRush(p.id, null);
    expect(rushProjects(s.snapshot())).toEqual([]);
  });

  it('folds what was ticked in it into one line of the day, also once it is over', () => {
    const s = makeStore();
    const day = '2026-12-18';
    s.today = () => day;
    const p = s.addProject('Weihnachten')!;
    const [a, b, c, d] = ['A', 'B', 'C', 'D'].map((n) => s.addTask(n, null, { projectId: p.id })!);
    s.setRush(p.id, '2026-12-23');
    const fold = (on = day) => {
      const snap = s.snapshot();
      const r = foldRushDone(snap, on, nestDayItems(snap, dayItems(snap, on, day)).map(({ item, subs }) => ({ item, placed: subs })));
      return { rows: r.rows.map((x) => x.item.task.text), groups: r.groups.map((g) => [g.project.name, g.count]) };
    };
    // written in by hand: stays a row of its own, open and done
    s.addEntry(d.id, day);
    s.doneOn(a.id, day);
    expect(fold()).toEqual({ rows: ['D', 'A'], groups: [] });
    s.doneOn(b.id, day);
    s.doneOn(c.id, day);
    s.toggleDone(d.id, day);
    expect(fold()).toEqual({ rows: ['D'], groups: [['Weihnachten', 3]] });
    // the spurt was over already before the project was noted in the entries
    for (const e of s.snapshot().entries) if (e.rush) s.records.set(e.id, { ...e, rush: undefined });
    s.setRush(p.id, null);
    expect(fold()).toEqual({ rows: ['D'], groups: [['Weihnachten', 3]] });
    // another day: out of the line here, folded together there
    s.changeDoneDay(a.id, '2026-12-17');
    s.changeDoneDay(b.id, '2026-12-17');
    expect(fold()).toEqual({ rows: ['D', 'C'], groups: [] });
    expect(fold('2026-12-17')).toEqual({ rows: [], groups: [['Weihnachten', 2]] });
    // the project finished today: what was written in by hand goes into the line, too (not in earlier days)
    s.finishProject(p.id, true);
    expect(fold()).toEqual({ rows: [], groups: [['Weihnachten', 2]] });
  });
});
