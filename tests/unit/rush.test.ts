import { describe, expect, it } from 'vitest';
import { moveInRush, rushDaysLeft, rushProjects, rushQueue } from '../../src/lib/rush';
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
});
