import { describe, expect, it } from 'vitest';
import { areaRows, dayItems, masterRows, openSubtasks, pendingGroups, pendingNames, projectAreas, specialLinkKey, standsToday, subtaskRows } from '../../src/lib/logic';
import { Store } from '../../src/store/store';

function makeStore() {
  let t = 1000;
  const s = new Store(() => (t += 10));
  s.persist = false;
  return s;
}

describe('store', () => {
  it('gives a task for an appointment the day of the appointment as deadline', () => {
    const s = makeStore();
    const link = { key: 'cal|ev1', title: 'Zahnarzt', day: '2026-10-13' };
    const t = s.addTask('  Fragen aufschreiben ', null, { deadline: link.day, link })!;
    expect(s.task(t.id)).toMatchObject({ text: 'Fragen aufschreiben', deadline: '2026-10-13', link, categoryId: null });
    // the deadline can be set differently afterwards; the link stays
    s.updateTask(t.id, { deadline: '2026-10-12' });
    expect(s.task(t.id)).toMatchObject({ deadline: '2026-10-12', link });
    expect(s.addTask('   ', null, { deadline: link.day, link })).toBeNull();
  });

  it('writes a new task straight into a day and into the master list', () => {
    const s = makeStore();
    const t = s.addTaskOn(' Paket abholen ', '2026-10-08')!;
    const snap = s.snapshot();
    expect(snap.tasks.map((x) => x.text)).toEqual(['Paket abholen']);
    expect(snap.entries.map((e) => [e.taskId, e.day])).toEqual([[t.id, '2026-10-08']]);
    expect(s.addTaskOn('  ', '2026-10-08')).toBeNull();
    expect(s.snapshot().entries).toHaveLength(1);
  });

  it('links follow-ups, in the category of the mother, and refuses loops', () => {
    const s = makeStore();
    const cat = s.addCategory('Haus')!;
    const a = s.addTask('Angebot einholen', cat.id)!;
    const b = s.addFollowUp(a.id, 'Angebot prüfen')!;
    expect(s.task(b.id)).toMatchObject({ after: [a.id], categoryId: cat.id });
    const c = s.addTask('Unterschreiben')!;
    expect(s.linkFollowUp(b.id, c.id)).toBe(true);
    expect(s.linkFollowUp(c.id, a.id)).toBe(false);
    expect(s.linkFollowUp(a.id, a.id)).toBe(false);
    expect(s.task(a.id)!.after).toBeUndefined();
    s.unlinkFollowUp(b.id, c.id);
    expect(s.task(c.id)!.after).toBeUndefined();
  });

  it('takes an existing task up for an appointment', () => {
    const s = makeStore();
    const link = { key: 'cal|ev1', title: 'Zahnarzt', day: '2026-10-13' };
    const t = s.addTask('Bonusheft suchen')!;
    s.linkTask(t.id, link);
    expect(s.task(t.id)).toMatchObject({ link, deadline: '2026-10-13' });
  });

  it('lets follow-ups of a task for an appointment prepare it, too', () => {
    const s = makeStore();
    const link = { key: 'cal|ev1', title: 'Zahnarzt', day: '2026-10-13' };
    const a = s.addTask('Überweisung holen', null, { deadline: link.day, link })!;
    const b = s.addFollowUp(a.id, 'Überweisung abgeben')!;
    expect(s.task(b.id)).toMatchObject({ after: [a.id], link, deadline: link.day });
    // an existing task put after it comes along, keeping an earlier deadline of its own
    const c = s.addTask('Bonusheft suchen', null, { deadline: '2026-10-09' })!;
    s.linkFollowUp(a.id, c.id);
    expect(s.task(c.id)).toMatchObject({ link, deadline: '2026-10-09' });
    // taken up for an appointment, a task brings what waits for it
    const other = { key: 'cal|ev2', title: 'Elternabend', day: '2026-10-20' };
    const d = s.addTask('Fragen sammeln')!;
    const e = s.addFollowUp(d.id, 'Fragen ausdrucken')!;
    const f = s.addFollowUp(e.id, 'Fragen mitnehmen')!;
    s.linkTask(d.id, other);
    expect([d, e, f].map((t) => s.task(t.id)!.link?.key)).toEqual(['cal|ev2', 'cal|ev2', 'cal|ev2']);
    // but not what prepares another appointment already
    const g = s.addTask('Termin bestätigen', null, { deadline: link.day, link })!;
    s.linkFollowUp(d.id, g.id);
    expect(s.task(g.id)!.link).toEqual(link);
  });

  it('no longer counts a task for its appointment once it is taken off', () => {
    const s = makeStore();
    const link = { key: 'cal|ev1', title: 'Zahnarzt', day: '2026-10-13' };
    const a = s.addTask('Rezept einlösen', null, { deadline: link.day, link })!;
    s.unlinkTask(a.id);
    expect(s.task(a.id)!.link).toBeUndefined();
    expect(s.task(a.id)!.deadline).toBeNull();
    // a deadline set by hand stays
    const b = s.addTask('Fragen aufschreiben', null, { deadline: '2026-10-11', link })!;
    s.unlinkTask(b.id);
    expect(s.task(b.id)!.deadline).toBe('2026-10-11');
  });

  it('takes up follow-ups written before, but not for appointments that are over', () => {
    let t = new Date(2026, 9, 8, 12).getTime();
    const s = new Store(() => (t += 10));
    s.persist = false;
    const coming = { key: 'cal|ev1', title: 'Zahnarzt', day: '2026-10-13' };
    const past = { key: 'cal|ev0', title: 'Physio', day: '2026-10-05' };
    const a = s.addTask('Überweisung holen', null, { deadline: coming.day, link: coming })!;
    const b = s.addTask('Überweisung abgeben', null, { after: [a.id] })!;
    const c = s.addTask('Übungen notieren', null, { deadline: past.day, link: past })!;
    const d = s.addTask('Übungen machen', null, { after: [c.id] })!;
    // a follow-up of a task for a past appointment is no preparation either
    expect(s.addFollowUp(c.id, 'Rechnung zahlen')!.link).toBeUndefined();
    s.adoptFollowUps();
    expect(s.task(b.id)).toMatchObject({ link: coming, deadline: coming.day });
    expect(s.task(d.id)!.link).toBeUndefined();
    // only once: what was taken off later stays off
    s.unlinkTask(b.id);
    s.adoptFollowUps();
    expect(s.task(b.id)!.link).toBeUndefined();
  });

  it('pushes a deadline on to tomorrow and back, the deadline staying as it is', () => {
    const s = makeStore();
    const a = s.addTask('Paket abholen', null, { deadline: '2026-10-08' })!;
    s.setDeferred(a.id, true, '2026-10-08');
    expect(s.task(a.id)).toMatchObject({ deferredOn: '2026-10-08', deadline: '2026-10-08' });
    s.setDeferred(a.id, false, '2026-10-08');
    expect(s.task(a.id)!.deferredOn).toBeNull();
    // written into that day after all, it is open there again
    s.setDeferred(a.id, true, '2026-10-08');
    s.addEntry(a.id, '2026-10-08');
    expect(s.task(a.id)!.deferredOn).toBeNull();
  });

  it('keeps projects with their tasks; deleted, the tasks stay', () => {
    const s = makeStore();
    const p = s.addProject('  Gartenhaus ')!;
    expect(s.project(p.id)).toMatchObject({ name: 'Gartenhaus', icon: 'stern', color: '#2b2b30' });
    // the next one gets another colour
    expect(s.addProject('Umzug')!.color).not.toBe('#2b2b30');
    s.updateProject(p.id, { icon: 'eigen', drawing: ['M2 2L20 20'], color: '#56703f', note: 'bis Mai' });
    const a = s.addTask('Holz bestellen', null, { projectId: p.id })!;
    // what comes after a task of the project belongs to it, too
    expect(s.addFollowUp(a.id, 'Holz streichen')!.projectId).toBe(p.id);
    s.finishProject(p.id, true);
    expect(s.project(p.id)!.doneAt).not.toBeNull();
    s.deleteProject(p.id);
    expect(s.project(p.id)).toBeUndefined();
    expect(s.snapshot().tasks.map((t) => t.projectId)).toEqual([null, null]);
  });

  it('keeps one next step per project and passes it on to what comes after', () => {
    const s = makeStore();
    const p = s.addProject('Gartenhaus')!;
    const a = s.addTask('Farbe kaufen', null, { projectId: p.id })!;
    const b = s.addTask('Leiter leihen', null, { projectId: p.id })!;
    s.setNextStep(a.id);
    s.setNextStep(b.id);
    expect([s.task(a.id)!.next, s.task(b.id)!.next]).toEqual([false, true]);
    const c = s.addFollowUp(b.id, 'Leiter zurückbringen')!;
    s.setDone(b.id, true, '2026-10-09');
    // done, it keeps its mark (struck in the list); what came after it is next now
    expect([s.task(b.id)!.next, s.task(c.id)!.next]).toEqual([true, true]);
    // ticked off by mistake and opened again: it is the next step again
    s.setDone(b.id, false);
    expect([s.task(b.id)!.next, s.task(c.id)!.next]).toEqual([true, false]);
    // into another project, no next step any more
    const q = s.addProject('Keller')!;
    s.updateTask(b.id, { projectId: q.id });
    expect(s.task(b.id)!.next).toBe(false);
  });

  it('makes a follow-up of a step done the next step once it waits for nothing else', () => {
    const s = makeStore();
    const p = s.addProject('Gartenhaus')!;
    const a = s.addTask('Farbe kaufen', null, { projectId: p.id })!;
    const b = s.addTask('Wetter abwarten')!;
    s.setNextStep(a.id);
    const c = s.addFollowUp(a.id, 'Streichen')!;
    s.linkFollowUp(b.id, c.id);
    // the step done, but what comes after it still waits for another: no next step yet
    s.setDone(a.id, true, '2026-10-09');
    expect(s.task(c.id)!.next).toBeFalsy();
    // that one done too: now it is the next step
    s.setDone(b.id, true, '2026-10-10');
    expect(s.task(c.id)!.next).toBe(true);
  });

  it('copies a task into a day only once', () => {
    const s = makeStore();
    const t = s.addTask('Brot kaufen')!;
    expect(s.addEntry(t.id, '2026-10-07')).not.toBeNull();
    expect(s.addEntry(t.id, '2026-10-07')).toBeNull();
    expect(s.addEntry(t.id, '2026-10-08')).not.toBeNull();
  });

  it('ticks a box on a day and unticks it on the same day', () => {
    const s = makeStore();
    const t = s.addTask('Brot kaufen')!;
    const done: string[] = [];
    s.onEffect((e) => e.kind === 'done' && done.push(e.taskId));
    s.toggleDone(t.id, '2026-10-06');
    expect(s.task(t.id)!.doneDay).toBe('2026-10-06');
    const at = s.task(t.id)!.doneAt;
    s.toggleDone(t.id, '2026-10-05');
    expect(s.task(t.id)!.doneDay).toBe('2026-10-05');
    expect(s.task(t.id)!.doneAt).toBe(at);
    s.toggleDone(t.id, '2026-10-05');
    expect(s.task(t.id)!.doneDay).toBeNull();
    expect(done).toEqual([t.id]);
  });

  it('removes a category from its tasks when it is deleted', () => {
    const s = makeStore();
    const c = s.addCategory('Familie')!;
    const t = s.addTask('Oma anrufen', c.id)!;
    s.deleteCategory(c.id);
    expect(s.task(t.id)!.categoryId).toBeNull();
  });

  it('gives new categories different colours', () => {
    const s = makeStore();
    const a = s.addCategory('A')!;
    const b = s.addCategory('B')!;
    expect(a.color).not.toBe(b.color);
  });

  it('keeps the newer version when syncing and forgets acknowledged changes', () => {
    const s = makeStore();
    const t = s.addTask('alt')!;
    const sent = s.pendingChanges();
    expect(sent.map((r) => r.id)).toContain(t.id);
    s.acknowledge(sent, 5);
    expect(s.pendingChanges()).toEqual([]);
    expect(s.lastSeq).toBe(5);

    const current = s.task(t.id)!;
    s.applyRemote([{ ...current, text: 'älter', updatedAt: current.updatedAt - 1 }]);
    expect(s.task(t.id)!.text).toBe('alt');
    s.applyRemote([{ ...current, text: 'neu', updatedAt: current.updatedAt + 1 }]);
    expect(s.task(t.id)!.text).toBe('neu');
  });

  it('lets a few tasks just written elsewhere write themselves in, not the first sync of a device', () => {
    const s = makeStore();
    const remote = (id: string, createdAt: number) => ({
      id, type: 'task' as const, updatedAt: createdAt, text: id, categoryId: null, important: false, deadline: null, createdAt, doneAt: null, doneDay: null,
    });
    // the first sync: everything arrives at once, nothing is written in
    s.applyRemote([remote('alt', 1000)]);
    expect(s.isFresh('alt')).toBe(false);
    s.acknowledge([], 3);
    // later: Siri's task appears as if written by hand; an old one coming late does not
    s.applyRemote([remote('siri', 1100), remote('vorjahr', 1000 - 3600 * 1000)]);
    expect(s.isFresh('siri')).toBe(true);
    expect(s.isFresh('vorjahr')).toBe(false);
    // a known task changed elsewhere is not new
    s.applyRemote([{ ...remote('siri', 1100), text: 'geändert', updatedAt: 99999 }]);
    expect(s.task('siri')?.text).toBe('geändert');
  });

  it('keeps a change made while a sync was under way', () => {
    const s = makeStore();
    const t = s.addTask('eins')!;
    const sent = s.pendingChanges();
    s.updateTask(t.id, { text: 'zwei' });
    s.acknowledge(sent, 1);
    expect(s.pendingChanges().map((r) => r.id)).toEqual([t.id]);
  });
});

describe('hiding appointments', () => {
  it('gives the same appointment the same record on every device, and can show it again', () => {
    const a = makeStore();
    const b = makeStore();
    a.hideEvent('cal|x', 'Zahnarzt', 'Di 6.10.');
    b.hideEvent('cal|x', 'Zahnarzt', 'Di 6.10.');
    expect(a.snapshot().hides[0].id).toBe(b.snapshot().hides[0].id);
    a.unhideEvent(a.snapshot().hides[0].id);
    expect(a.snapshot().hides[0].deleted).toBe(true);
  });

  it('marks a task done on an earlier day it stood in no day of: written in there, ticked; unticked, it leaves the day', () => {
    const s = makeStore();
    s.today = () => '2026-10-10';
    const t = s.addTask('Fahrrad flicken')!;
    s.doneOn(t.id, '2026-10-09');
    expect(s.task(t.id)).toMatchObject({ doneDay: '2026-10-09' });
    expect(s.snapshot().entries.filter((e) => !e.deleted).map((e) => [e.day, e.retro])).toEqual([['2026-10-09', true]]);
    // a second "erledigt" does nothing
    s.doneOn(t.id, '2026-10-08');
    expect(s.task(t.id)!.doneDay).toBe('2026-10-09');
    // unticked in that day: open again, and gone from the day
    s.toggleDone(t.id, '2026-10-09');
    expect(s.task(t.id)).toMatchObject({ doneAt: null, doneDay: null });
    expect(s.snapshot().entries.filter((e) => !e.deleted)).toEqual([]);
  });

  it('keeps an entry that was there before when a task is marked done on its day', () => {
    const s = makeStore();
    const t = s.addTaskOn('Brief einwerfen', '2026-10-09')!;
    s.doneOn(t.id, '2026-10-09');
    s.toggleDone(t.id, '2026-10-09');
    expect(s.snapshot().entries.filter((e) => !e.deleted).map((e) => e.day)).toEqual(['2026-10-09']);
  });

  it('changes afterwards on which day a task was done', () => {
    const s = makeStore();
    s.today = () => '2026-10-10';
    const days = (id: string) => s.snapshot().entries.filter((e) => !e.deleted && e.taskId === id).map((e) => [e.day, !!e.retro]).sort();
    const t = s.addTaskOn('Brief einwerfen', '2026-10-10')!;
    const part = s.addTask('Marke kaufen', null, { parentId: t.id })!;
    s.toggleDone(t.id, '2026-10-10');
    s.settleSubtasks(t.id, [{ id: part.id, choice: 'done' }], '');
    const at = s.task(t.id)!.doneAt;
    s.changeDoneDay(t.id, '2026-10-08');
    // written into today by hand, so it stays there, too; its part went along
    expect(s.task(t.id)).toMatchObject({ doneDay: '2026-10-08', doneAt: at });
    expect(s.task(part.id)!.doneDay).toBe('2026-10-08');
    expect(days(t.id)).toEqual([['2026-10-08', true], ['2026-10-10', false]]);
    // on again: the day it was only written into as done lets go of it
    s.changeDoneDay(t.id, '2026-10-09');
    expect(days(t.id)).toEqual([['2026-10-09', true], ['2026-10-10', false]]);
    // never in the future
    s.changeDoneDay(t.id, '2026-10-11');
    expect(s.task(t.id)!.doneDay).toBe('2026-10-09');
    // back to where it stood
    s.changeDoneDay(t.id, '2026-10-10');
    expect(days(t.id)).toEqual([['2026-10-10', false]]);
    // opened again, its part opens with it
    s.toggleDone(t.id, '2026-10-10');
    expect(s.task(part.id)!.doneAt).toBeNull();
  });

  it('gives a project areas: boxes in an order of their own; tasks go with their area, follow-ups with their mother', () => {
    const s = makeStore();
    const p = s.addProject('App')!;
    const ui = s.addArea(p.id, 'Oberfläche')!;
    const sync = s.addArea(p.id, ' Abgleich ')!;
    const docs = s.addArea(p.id, 'Doku')!;
    const names = () => projectAreas(s.snapshot(), p.id).map((a) => a.name);
    expect(names()).toEqual(['Oberfläche', 'Abgleich', 'Doku']);
    s.moveArea(docs.id, 'first');
    expect(names()).toEqual(['Doku', 'Oberfläche', 'Abgleich']);
    s.moveArea(docs.id, 1);
    expect(names()).toEqual(['Oberfläche', 'Doku', 'Abgleich']);
    s.reorderAreas(p.id, [sync.id, ui.id, docs.id]);
    expect(names()).toEqual(['Abgleich', 'Oberfläche', 'Doku']);

    const a = s.addTask('Knöpfe zeichnen', null, { projectId: p.id, areaId: ui.id })!;
    const b = s.addTask('Ohne Bereich', null, { projectId: p.id })!;
    const c = s.addFollowUp(a.id, 'Knöpfe prüfen')!;
    expect(s.task(c.id)!.areaId).toBe(ui.id);
    const rows = (areaId: string | null) => areaRows(s.snapshot(), p.id, areaId, Date.now()).map((r) => r.task.text);
    expect(rows(ui.id)).toEqual(['Knöpfe zeichnen']);
    expect(rows(null)).toEqual(['Ohne Bereich']);
    s.updateTask(b.id, { areaId: sync.id });
    expect(rows(sync.id)).toEqual(['Ohne Bereich']);
    // in another project it belongs to no area there
    const q = s.addProject('Garten')!;
    s.updateTask(b.id, { projectId: q.id });
    expect(s.task(b.id)!.areaId).toBeNull();
    // an area deleted: its tasks stand above the boxes
    s.deleteArea(ui.id);
    expect(names()).toEqual(['Abgleich', 'Doku']);
    expect(rows(null)).toEqual(['Knöpfe zeichnen']);
    expect(s.addArea(p.id, '  ')).toBeNull();
  });

  it('makes subtasks within a project, one level deep; they go along with their task', () => {
    const s = makeStore();
    const p = s.addProject('App')!;
    const ui = s.addArea(p.id, 'Oberfläche')!;
    const send = s.addTask('Aufgaben an Claude weitergeben', null, { projectId: p.id, areaId: ui.id })!;
    const bug = s.addTask('Knopf springt', null, { projectId: p.id })!;
    const idea = s.addTask('Dunkles Papier', null, { projectId: p.id })!;
    const loose = s.addTask('Einkaufen')!;
    expect(s.setParent(bug.id, send.id)).toBe(true);
    expect(s.setParent(idea.id, send.id)).toBe(true);
    expect(s.task(bug.id)).toMatchObject({ parentId: send.id, areaId: ui.id });
    // one level: no subtask under a subtask, a task with subtasks stays on top; only within the project
    expect(s.setParent(idea.id, bug.id)).toBe(false);
    expect(s.setParent(send.id, bug.id)).toBe(false);
    expect(s.setParent(loose.id, send.id)).toBe(false);
    const snap = () => s.snapshot();
    expect(areaRows(snap(), p.id, ui.id, Date.now()).map((r) => r.task.text)).toEqual(['Aufgaben an Claude weitergeben']);
    expect(subtaskRows(snap(), send.id, Date.now()).map((r) => r.task.text)).toEqual(['Knopf springt', 'Dunkles Papier']);
    // the task moves to another area: its subtasks go along
    s.updateTask(send.id, { areaId: null });
    expect(s.task(idea.id)!.areaId).toBeNull();
    // taken out again
    s.setParent(idea.id, null);
    expect(subtaskRows(snap(), send.id, Date.now()).map((r) => r.task.text)).toEqual(['Knopf springt']);
    expect(openSubtasks(snap(), send.id).map((t) => t.text)).toEqual(['Knopf springt']);
  });

  it('makes subtasks outside projects too: in the list under their open task, in its category', () => {
    const s = makeStore();
    const home = s.addCategory('Haushalt')!;
    const family = s.addCategory('Familie')!;
    const party = s.addTask('Geburtstag vorbereiten', home.id)!;
    const cake = s.addTask('Kuchen backen', family.id)!;
    const inProject = s.addTask('Holz bestellen', null, { projectId: s.addProject('Gartenhaus')!.id })!;
    // a part of it, in its category; not across a project
    expect(s.setParent(cake.id, party.id)).toBe(true);
    expect(s.task(cake.id)).toMatchObject({ parentId: party.id, categoryId: home.id });
    expect(s.setParent(inProject.id, party.id)).toBe(false);
    // in the master list under its task (folded there), not on a line of its own
    const master = () => masterRows(s.snapshot(), Date.now()).map((r) => r.task.text);
    expect(master()).toEqual(['Geburtstag vorbereiten']);
    expect(openSubtasks(s.snapshot(), party.id).map((t) => t.text)).toEqual(['Kuchen backen']);
    // the task into another category: its parts go along
    s.updateTask(party.id, { categoryId: family.id });
    expect(s.task(cake.id)!.categoryId).toBe(family.id);
    // the task done, the part left open stands on its own
    s.settleSubtasks(party.id, [{ id: cake.id, choice: 'open' }], '');
    s.setDone(party.id, true, '2026-10-14');
    expect(master()).toContain('Kuchen backen');
  });

  it('puts projects into categories: their new tasks take it on, and go along when it changes', () => {
    const s = makeStore();
    const home = s.addCategory('Haushalt')!;
    const work = s.addCategory('Arbeit')!;
    const p = s.addProject('Gartenhaus', home.id)!;
    expect(s.project(p.id)!.categoryId).toBe(home.id);
    const wood = s.addTask('Holz bestellen', null, { projectId: p.id })!;
    const own = s.addTask('Rechnung prüfen', work.id, { projectId: p.id })!;
    expect(s.task(wood.id)!.categoryId).toBe(home.id);
    // into a project without a category of its own, a task takes the project's
    const loose = s.addTask('Farbe kaufen')!;
    s.updateTask(loose.id, { projectId: p.id });
    expect(s.task(loose.id)!.categoryId).toBe(home.id);
    // the project into another category: what was in the old one goes along, the rest stays
    s.updateProject(p.id, { categoryId: work.id });
    expect([s.task(wood.id)!.categoryId, s.task(loose.id)!.categoryId, s.task(own.id)!.categoryId]).toEqual([work.id, work.id, work.id]);
    // the category deleted: the project is in none
    s.deleteCategory(work.id);
    expect(s.project(p.id)!.categoryId).toBeNull();
  });

  it('lets tasks wait on someone, grouped by whom; done, they wait no more', () => {
    const s = makeStore();
    const a = s.addTaskOn('Wunsch von Lena erfragen', '2026-10-09')!;
    const b = s.addTask('Knopf springt')!;
    const c = s.addTask('Regal aufbauen')!;
    s.setPending([a.id], 'Lena');
    s.setPending([b.id], 'Claude');
    s.setPending([c.id], ' lena ');
    expect(pendingGroups(s.snapshot()).map((g) => [g.who, g.tasks.map((t) => t.text)]))
      .toEqual([['Lena', ['Wunsch von Lena erfragen', 'Regal aufbauen']], ['Claude', ['Knopf springt']]]);
    expect(pendingNames(s.snapshot())).toEqual(['lena', 'Claude']);
    // in its day an hourglass, also when the day is over
    expect(dayItems(s.snapshot(), '2026-10-09', '2026-10-10')[0].state).toBe('pending');
    s.toggleDone(a.id, '2026-10-10');
    expect(s.task(a.id)!.pending).toBeNull();
    s.setPending([b.id], null);
    expect(pendingGroups(s.snapshot()).map((g) => g.who)).toEqual(['lena']);
  });

  it('settles each open subtask of a task done (done, waiting, open) and takes it back when the task opens again', () => {
    const s = makeStore();
    const p = s.addProject('App')!;
    const send = s.addTaskOn('Aufgaben weitergeben', '2026-10-10')!;
    s.updateTask(send.id, { projectId: p.id });
    const [bug, idea, rest] = ['Knopf springt', 'Dunkles Papier', 'Liste scrollt'].map((x) => s.addTask(x, null, { projectId: p.id })!);
    [bug, idea, rest].forEach((t) => s.setParent(t.id, send.id));
    s.toggleDone(send.id, '2026-10-10');
    s.settleSubtasks(send.id, [{ id: bug.id, choice: 'done' }, { id: idea.id, choice: 'pending' }, { id: rest.id, choice: 'open' }], 'Claude');
    expect(s.task(bug.id)).toMatchObject({ doneDay: '2026-10-10' });
    expect(s.task(idea.id)!.pending?.who).toBe('Claude');
    expect(s.task(rest.id)).toMatchObject({ doneAt: null });
    // not written into the day
    expect(s.snapshot().entries.filter((e) => !e.deleted).map((e) => e.taskId)).toEqual([send.id]);
    // the task open again: so are they
    s.toggleDone(send.id, '2026-10-10');
    expect(s.task(bug.id)).toMatchObject({ doneAt: null, doneDay: null });
    expect(s.task(idea.id)!.pending).toBeNull();
  });

  it('leaves one already waiting as it is, unless it is set open', () => {
    const s = makeStore();
    const p = s.addProject('App')!;
    const send = s.addTask('Aufgaben weitergeben', null, { projectId: p.id })!;
    const [a, b] = ['Knopf', 'Papier'].map((x) => s.addTask(x, null, { projectId: p.id, parentId: send.id })!);
    s.setPending([a.id, b.id], 'Thomas');
    s.setDone(send.id, true, '2026-10-10');
    s.settleSubtasks(send.id, [{ id: a.id, choice: 'pending' }, { id: b.id, choice: 'open' }], 'Claude');
    expect(s.task(a.id)!.pending?.who).toBe('Thomas');
    expect(s.task(b.id)!.pending).toBeNull();
  });

  it('keeps what was changed by hand afterwards when the task opens again', () => {
    const s = makeStore();
    const p = s.addProject('App')!;
    const send = s.addTask('Aufgaben weitergeben', null, { projectId: p.id })!;
    const idea = s.addTask('Dunkles Papier', null, { projectId: p.id })!;
    s.setParent(idea.id, send.id);
    s.setDone(send.id, true, '2026-10-10');
    s.settleSubtasks(send.id, [{ id: idea.id, choice: 'pending' }], 'Claude');
    // Claude has done it: ticked by hand
    s.setDone(idea.id, true, '2026-10-11');
    s.setDone(send.id, false);
    expect(s.task(idea.id)).toMatchObject({ doneDay: '2026-10-11' });
  });
  it('writes a task into a day once, even from two devices at the same time', () => {
    const a = makeStore();
    const task = a.addTask('Brot kaufen')!;
    const b = makeStore();
    b.applyRemote([...a.records.values()]);
    a.addEntry(task.id, '2026-10-14');
    b.addEntry(task.id, '2026-10-14');
    a.applyRemote([...b.records.values()].filter((r) => r.type === 'entry'));
    const lines = dayItems(a.snapshot(), '2026-10-14', '2026-10-14').filter((i) => i.task.id === task.id);
    expect(lines).toHaveLength(1);
    // taken out of the day, it is gone there
    a.removeEntry(lines[0].entry!.id);
    expect(dayItems(a.snapshot(), '2026-10-14', '2026-10-14').filter((i) => i.task.id === task.id)).toHaveLength(0);
  });
  it('keeps offering a name once waited on, the latest first, also when nothing waits on it any more', () => {
    const s = makeStore();
    const a = s.addTask('Wunschzettel')!;
    const b = s.addTask('Angebot')!;
    s.setPending([a.id], 'Lena');
    s.setPending([b.id], 'Hausverwaltung');
    expect(pendingNames(s.snapshot())).toEqual(['Hausverwaltung', 'Lena']);
    s.setDone(b.id, true);
    s.setPending([a.id], null);
    expect(pendingNames(s.snapshot())).toEqual(['Hausverwaltung', 'Lena']);
    // written another way it is still the same person, now first
    s.setPending([a.id], 'lena');
    expect(pendingNames(s.snapshot())).toEqual(['lena', 'Hausverwaltung']);
  });
  it('moves what prepares a day along when the day is moved, but not a deadline of its own', () => {
    const s = makeStore();
    const party = s.addSpecial('Geburtstag Lisa', '2026-10-24', true)!;
    const link = { key: specialLinkKey(party.id, '2026-10-24'), title: 'Geburtstag Lisa', day: '2026-10-24' };
    const cake = s.addTask('Kuchen backen', null, { link, deadline: '2026-10-24' })!;
    const gift = s.addTask('Geschenk besorgen', null, { link, deadline: '2026-10-20' })!;
    s.updateSpecial(party.id, { date: '2026-10-25', text: 'Lisa wird 40' });
    const now = { key: specialLinkKey(party.id, '2026-10-25'), title: 'Lisa wird 40', day: '2026-10-25' };
    expect(s.task(cake.id)).toMatchObject({ link: now, deadline: '2026-10-25' });
    expect(s.task(gift.id)).toMatchObject({ link: now, deadline: '2026-10-20' });
  });
  it('moves what prepares a yearly day to the occurrence nearest by, not into the past', () => {
    const at = (today: string, date: string, tapped: string, to: string, yearly = true) => {
      const s = makeStore();
      s.today = () => today;
      const sp = s.addSpecial('Fest', date, yearly)!;
      const t = s.addTask('Kuchen', null, { link: { key: specialLinkKey(sp.id, tapped), title: 'Fest', day: tapped }, deadline: tapped })!;
      s.updateSpecial(sp.id, { date: to });
      expect(s.task(t.id)!.link!.key).toBe(specialLinkKey(sp.id, s.task(t.id)!.link!.day));
      return s.task(t.id)!.deadline;
    };
    // over the turn of the year, forth and back
    expect(at('2026-12-28', '2026-12-30', '2026-12-30', '2026-01-02')).toBe('2027-01-02');
    expect(at('2026-12-28', '2026-01-02', '2027-01-02', '2026-12-30')).toBe('2026-12-30');
    expect(at('2026-12-31', '2026-01-02', '2027-01-02', '2026-12-30')).toBe('2027-12-30');
    // prepared a year ahead, it stays there
    expect(at('2026-10-01', '2020-10-24', '2027-10-24', '2020-10-26')).toBe('2027-10-26');
    // the 29th of February falls on the 28th
    expect(at('2026-12-28', '2024-02-20', '2027-02-20', '2024-02-29')).toBe('2027-02-28');
    // once only: where it is now
    expect(at('2026-12-28', '2026-12-30', '2026-12-30', '2027-01-08', false)).toBe('2027-01-08');
  });
  it('lets what was done on the Watch count like what is done here, once', () => {
    const now = new Date('2026-12-28T12:00:00').getTime();
    const s = new Store(() => now);
    s.persist = false;
    const e = s.addExercise('Beinpresse')!;
    const tasks = Array.from({ length: 5 }, (_, i) => s.addTask(`Aufgabe ${i}`)!);
    s.acknowledge(s.pendingChanges(), 7);
    const awards = () => s.snapshot().awards.map((a) => a.milestone).sort();
    const elsewhere = tasks.map((t) => ({ ...t, doneAt: now, doneDay: '2026-12-28', updatedAt: now + 60000 }));
    s.applyRemote(elsewhere.slice(0, 4));
    s.lookElsewhere();
    expect(awards()).toEqual([]);
    s.applyRemote([elsewhere[4], { id: 'l', type: 'lift', updatedAt: now, createdAt: now, exerciseId: e.id, day: '2026-12-28', weight: 60, reps: 8, sets: 1 }]);
    s.lookElsewhere();
    expect(awards()).toEqual(['fuenf', 'training']);
    expect(s.pendingChanges().map((r) => r.type)).toEqual(['award', 'award']);
    // the same again, and an award that comes along with it: nothing new
    s.acknowledge(s.pendingChanges(), 8);
    s.applyRemote(elsewhere);
    s.lookElsewhere();
    expect(s.pendingChanges()).toEqual([]);
    // long ago: no news any more
    const old = new Store(() => now + 5 * 86400000);
    old.persist = false;
    old.lastSeq = 3;
    old.applyRemote(elsewhere);
    old.lookElsewhere();
    expect(old.snapshot().awards).toEqual([]);
  });
  it('puts a new task into the list when what it was written for is gone', () => {
    const s = makeStore();
    const p = s.addProject('Garten')!;
    const a = s.addArea(p.id, 'Beete')!;
    const c = s.addCategory('Haus')!;
    s.deleteArea(a.id);
    expect(s.addTask('Säen', null, { projectId: p.id, areaId: a.id })).toMatchObject({ projectId: p.id, areaId: null });
    s.deleteProject(p.id);
    expect(s.addTask('Jäten', null, { projectId: p.id, areaId: a.id })).toMatchObject({ projectId: null, areaId: null });
    s.deleteCategory(c.id);
    expect(s.addTask('Fegen', c.id)!.categoryId).toBeNull();
    const t = s.addTask('Umzug')!;
    s.deleteTask(t.id);
    expect(s.addTask('Kisten', null, { parentId: t.id })!.parentId).toBeNull();
  });
  it('counts a part of a task that stands in today as standing there, too', () => {
    const s = makeStore();
    const today = '2026-10-14';
    const party = s.addTask('Fest planen')!;
    const cake = s.addTask('Kuchen backen', null, { parentId: party.id })!;
    const other = s.addTask('Brot kaufen')!;
    const inToday = () => { const f = standsToday(s.snapshot(), today); return [party, cake, other].filter((t) => f(s.task(t.id)!)).map((t) => t.text); };
    expect(inToday()).toEqual([]);
    s.addEntry(party.id, today);
    expect(inToday()).toEqual(['Fest planen', 'Kuchen backen']);
    s.setDone(cake.id, true);
    expect(inToday()).toEqual(['Fest planen']);
  });
});

describe('look back on a week', () => {
  it('keeps one per week, with the answer, a note, and at most three to come first', () => {
    const s = makeStore();
    s.updateReview('2026-11-16', { answer: 'Viel geschafft.\n', question: 'Worauf bist du stolz?' });
    s.updateReview('2026-11-16', { note: 'Garten', focus: ['a', 'b', 'a', 'c', 'd'] });
    const r = s.review('2026-11-16')!;
    expect(r).toMatchObject({ week: '2026-11-16', answer: 'Viel geschafft.', question: 'Worauf bist du stolz?', note: 'Garten', focus: ['a', 'b', 'c'] });
    expect(s.snapshot().reviews).toHaveLength(1);
    expect(s.review('2026-11-23')).toBeUndefined();
  });
  it('asks again about something given away a week after it was asked', () => {
    const s = makeStore();
    const t = s.addTask('Wunschzettel')!;
    s.setPending([t.id], 'Lena');
    s.nudgeWaiting(t.id);
    expect(s.task(t.id)!.pending!.nudgedAt).toBeTruthy();
    // given to the same person again: the asking is kept
    s.setPending([t.id], 'Lena');
    expect(s.task(t.id)!.pending!.nudgedAt).toBeTruthy();
  });
});
