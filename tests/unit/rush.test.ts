import { describe, expect, it } from 'vitest';
import { dayRows } from '../../src/lib/logic';
import { dayFinished, foldRushDone, moveInRush, rushDaysLeft, rushProjects, rushQueue } from '../../src/lib/rush';
import { CHORE_TASK_ID, Store } from '../../src/store/store';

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
    // written somewhere else: with "!" it comes before all that have a place, without one after them
    s.addTask('F!', null, { projectId: p.id });
    s.addTask('G', null, { projectId: p.id });
    expect(ids()).toEqual(['F', 'C', 'B', 'A', 'D', 'G']);
    // the next "!" written in the box goes before that one, too
    s.addRushTask(p.id, 'H!');
    expect(ids().slice(0, 2)).toEqual(['H', 'F']);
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
      const r = foldRushDone(snap, on, dayRows(snap, on, day));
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

  it('does not fold away a done task that still has something open under it', () => {
    const s = makeStore();
    const day = '2026-12-18';
    s.today = () => day;
    const p = s.addProject('Weihnachten')!;
    const top = s.addTask('Baum schmücken', null, { projectId: p.id })!;
    const part = s.addTask('Kugeln suchen', null, { projectId: p.id, parentId: top.id })!;
    s.setRush(p.id, '2026-12-23');
    s.doneOn(top.id, day);
    const fold = () => foldRushDone(s.snapshot(), day, dayRows(s.snapshot(), day, day)).groups.map((g) => g.count);
    expect(fold()).toEqual([]);
    s.doneOn(part.id, day);
    expect(fold()).toEqual([2]);
  });
});

describe('a finished day ("geschafft")', () => {
  const day = '2026-12-18';
  const start = () => {
    const s = makeStore();
    s.today = () => day;
    return { s, finished: () => dayFinished(s.snapshot(), dayRows(s.snapshot(), day, day)) };
  };

  it('is one where all that stood in it is done, the parts of its tasks, too', () => {
    const { s, finished } = start();
    expect(finished()).toBe(false);
    const a = s.addTaskOn('Fenster putzen', day)!;
    expect(finished()).toBe(false);
    s.toggleDone(a.id, day);
    expect(finished()).toBe(true);
    // something new for today: open again
    const b = s.addTaskOn('Fest planen', day)!;
    expect(finished()).toBe(false);
    const part = s.addTask('Kuchen backen', null, { parentId: b.id })!;
    s.toggleDone(b.id, day);
    expect(finished()).toBe(false);
    s.toggleDone(part.id, day);
    expect(finished()).toBe(true);
    // what lies with someone else keeps nothing open
    const c = s.addTaskOn('Antwort vom Amt', day)!;
    s.setPending([c.id], 'Amt');
    expect(finished()).toBe(true);
  });

  it('needs something of the day itself while a spurt goes on', () => {
    const { s, finished } = start();
    const p = s.addProject('Weihnachten')!;
    const [x, y] = ['A', 'B'].map((n) => s.addTask(n, null, { projectId: p.id })!);
    s.setRush(p.id, '2026-12-23');
    s.doneOn(x.id, day);
    expect(finished()).toBe(false);
    const own = s.addTaskOn('Müll rausbringen', day)!;
    s.toggleDone(own.id, day);
    expect(finished()).toBe(true);
    s.toggleDone(own.id, day);
    s.deleteTask(own.id);
    // nothing left in the spurt: done with it, too
    s.doneOn(y.id, day);
    expect(finished()).toBe(true);
  });

  it('is not kept open by a household with nothing in its plan', () => {
    const { s, finished } = start();
    s.addChore('Bad');
    s.setChoreBudget(day, 0);
    s.addEntry(CHORE_TASK_ID, day);
    // (by itself it finishes nothing)
    expect(finished()).toBe(false);
    const a = s.addTaskOn('Fenster putzen', day)!;
    s.toggleDone(a.id, day);
    expect(finished()).toBe(true);
    // time again: its chore is to do
    s.setChoreBudget(day, 60);
    expect(finished()).toBe(false);
  });
});
