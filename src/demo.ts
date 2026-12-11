// Example content for the preview without a server, so the pages are not
// empty on first look. Only used when there is no server and nothing saved.

import { addDays, compareDays, mondayOf, type DayKey } from './lib/dates';
import { CHORE_TASK_ID, store } from './store/store';
import { device } from './ui/state';

export function seedDemo(today: DayKey) {
  if (!store.isEmpty()) return;
  const monday = mondayOf(today);
  const day = (n: number) => addDays(monday, n);
  const upToToday = (n: number) => compareDays(day(n), today) <= 0;

  const familie = store.addCategory('Familie')!;
  const arbeit = store.addCategory('Arbeit')!;
  const haushalt = store.addCategory('Haushalt')!;
  store.updateCategory(familie.id, { color: 'rosa' });
  store.updateCategory(arbeit.id, { color: 'blau' });
  store.updateCategory(haushalt.id, { color: 'gruen' });

  const t = (text: string, categoryId: string | null = null, extra: Parameters<typeof store.updateTask>[1] = {}) => {
    const task = store.addTask(text, categoryId)!;
    if (Object.keys(extra).length) store.updateTask(task.id, extra);
    return task;
  };

  const steuer = t('Steuererklärung abschicken', arbeit.id, { important: true, deadline: day(4) });
  const praesi = t('Präsentation für Donnerstag vorbereiten', arbeit.id, { deadline: day(0) });
  t('Geschenk für Oma besorgen', familie.id, { important: true });
  const kita = t('Kita-Formular ausfüllen', familie.id);
  const fenster = t('Fenster putzen', haushalt.id);
  const buecher = t('Bücher in die Bücherei bringen');
  t('Zahnarzttermin für Mia vereinbaren', familie.id);
  t('Stromrechnung prüfen', haushalt.id);
  const schuhe = t('Laufschuhe kaufen');
  t('Urlaub im Frühling planen');
  void steuer;

  const garten = store.addProject('Gartenhaus streichen')!;
  store.updateProject(garten.id, { icon: 'renovieren', color: 'gruen', note: 'Bis zum Grillfest im Mai fertig. Farbe: Schwedenrot.' });
  const farbe = store.addTask('Farbe und Pinsel kaufen', haushalt.id, { projectId: garten.id })!;
  store.addTask('Alte Farbe abschleifen', null, { projectId: garten.id });
  store.addTask('Nachbarn fragen wegen Leiter', null, { projectId: garten.id });
  store.addFollowUp(farbe.id, 'Erster Anstrich');
  store.setNextStep(farbe.id);
  const holz = store.addArea(garten.id, 'Holz')!;
  const farbeArea = store.addArea(garten.id, 'Farbe')!;
  store.addArea(garten.id, 'Werkzeug');
  store.updateTask(farbe.id, { areaId: farbeArea.id });
  store.addTask('Bretter am Dach prüfen', null, { projectId: garten.id, areaId: holz.id });
  store.addTask('Morsche Latte ersetzen', null, { projectId: garten.id, areaId: holz.id });
  store.addTask('Farbton aussuchen', null, { projectId: garten.id, areaId: farbeArea.id });
  // the idea sheet of the garden shed: a few thoughts, tied
  const farbIdee = store.addThought(garten.id, 'Farbe', 8, -3, 'root')!;
  store.updateThought(farbIdee.id, { style: 'cloud' });
  const rot = store.addThought(garten.id, 'Schwedenrot oder doch Grün?', 15, -6, farbIdee.id)!;
  store.updateThought(rot.id, { color: 'rot', doodle: 'question', style: 'burst' });
  const fest = store.addThought(garten.id, 'Grillfest im Mai', -16, -5, 'root')!;
  store.updateThought(fest.id, { style: 'box', big: true, doodle: 'star', fill: 'gelb' });
  const licht = store.addThought(garten.id, 'Lichterkette', -20, 1)!;
  const kette = store.connect(garten.id, fest.id, licht.id, 'to')!;
  // a Y: from the thread to the party, a second arm to the garlands' twin
  const lampions = store.addThought(garten.id, 'Lampions', -11, 2)!;
  store.connect(garten.id, kette.id, lampions.id, 'to');
  store.updateThread(kette.id, { label: 'Deko', color: 'pflaume' });
  const lang = store.addThought(garten.id, 'Wer bringt den großen Grill mit?', -18, 6)!;
  store.updateThought(lang.id, { style: 'cloud', fill: 'mint' });
  const dach = store.addThought(garten.id, 'Dachpappe erneuern?', 6, 5, 'root')!;
  store.updateThought(dach.id, { mark: 'wavy', color: 'ocker', doodle: 'bang' });
  store.thoughtToTask(dach.id);
  const tonne = store.addThought(garten.id, 'Regentonne an die Rinne', -6, 7)!;
  store.updateThought(tonne.id, { style: 'circle', color: 'blau', doodle: 'bulb', fill: 'himmel' });
  const wasser = store.connect(garten.id, tonne.id, dach.id, 'both')!;
  store.updateThread(wasser.id, { line: 'dashed', label: 'Wasser vom Dach', labelColor: 'blau' });
  const app = store.addProject('Bullet')!;
  store.updateProject(app.id, { icon: 'feder', color: '#3f6f8c' });
  const ideen = store.addArea(app.id, 'Ideen und Bugs')!;
  const send = store.addTask('Aufgaben an Claude weitergeben', null, { projectId: app.id, areaId: ideen.id })!;
  const bug = store.addTask('Knopf springt beim Tippen', null, { projectId: app.id })!;
  store.updateTask(bug.id, { note: 'Auf dem iPad hüpft der Knopf „speichern“ ein Stück nach oben, sobald die Tastatur aufgeht.' });
  const idea = store.addTask('Dunkles Papier für abends', null, { projectId: app.id })!;
  store.updateTask(idea.id, { note: 'Ein Papier in warmem Grau, das abends nicht so blendet.\nVielleicht automatisch ab 20 Uhr?' });
  store.setParent(bug.id, send.id);
  store.setParent(idea.id, send.id);
  const wunsch = t('Wunschzettel von Lena erfragen', familie.id);
  store.setPending([wunsch.id], 'Lena');
  // given away two weeks ago: time to chase it
  store.updateTask(wunsch.id, { pending: { who: 'Lena', since: Date.parse(`${addDays(today, -14)}T10:00:00`) } });
  const umzug = store.addProject('Keller ausmisten')!;
  store.updateProject(umzug.id, { icon: 'koffer', color: 'orange' });
  store.addTask('Sperrmüll anmelden', null, { projectId: umzug.id, deadline: today });

  // the household: a few chores, some due
  const chore = (name: string, every: number, unit: 'tage' | 'wochen' | 'monate', min: number, max: number, ago: number | null, important = false) => {
    const c = store.addChore(name)!;
    store.updateChore(c.id, { every, unit, min, max, lastDone: ago == null ? null : addDays(today, -ago), important });
  };
  chore('Wäsche waschen', 2, 'tage', 15, 15, 3, true);
  chore('Bad putzen', 1, 'wochen', 20, 30, 9);
  chore('Staubsaugen', 4, 'tage', 15, 25, 5);
  chore('Bettwäsche wechseln', 2, 'wochen', 15, 15, 10);
  chore('Kühlschrank auswischen', 1, 'monate', 20, 20, 40);
  chore('Pflanzen gießen', 3, 'tage', 5, 5, 3);
  chore('Fenster putzen', 3, 'monate', 45, 60, null);

  if (upToToday(0)) {
    store.addEntry(buecher.id, day(0));
    store.addEntry(fenster.id, day(0));
    store.toggleDone(buecher.id, day(0));
  }
  if (today !== day(0)) {
    store.addEntry(schuhe.id, day(0));
    store.addEntry(fenster.id, today);
    store.toggleDone(praesi.id, addDays(today, -1));
  }
  store.addEntry(kita.id, today);
  store.addEntry(CHORE_TASK_ID, today);
  // training: two machines with their way so far
  const presse = store.addExercise('Beinpresse', 'beinpresse')!;
  store.updateExercise(presse.id, { note: 'Sitz 5, Lehne 2', muscles: ['beine', 'po'] });
  for (const [ago, w, r, st] of [[21, 60, 10, 3], [17, 60, 12, 3], [14, 65, 10, 3], [10, 65, 12, 3], [7, 70, 10, 3], [3, 70, 9, 3]] as const) {
    store.addLift(presse.id, w, r, st, addDays(today, -ago));
  }
  const ruder = store.addExercise('Rudern sitzend', 'rudern')!;
  store.updateExercise(ruder.id, { muscles: ['ruecken', 'arme'] });
  const klimm = store.addExercise('Klimmzug mit Unterstützung', 'klimmzug')!;
  store.updateExercise(klimm.id, { muscles: ['ruecken', 'arme'] });
  for (const [ago, w, r] of [[12, -35, 6], [6, -30, 6], [1, -30, 8]] as const) store.addLift(klimm.id, w, r, 3, addDays(today, -ago));
  const band = store.addExercise('Laufband', 'laufband')!;
  store.updateExercise(band.id, { muscles: ['ausdauer'], unit: 'stufe' });
  store.addLift(band.id, 6, 20, null, addDays(today, -1));
  for (const [ago, w, r] of [[17, 30, 12], [10, 32.5, 10], [3, 32.5, 12]] as const) store.addLift(ruder.id, w, r, null, addDays(today, -ago));
  // two that take a break in the beach chair
  const urlaub = store.addTask('Fotobuch vom Sommer gestalten')!;
  const keller2 = store.addTask('Alte Unterlagen einscannen')!;
  store.park([urlaub.id, keller2.id], true);
  // carried on day after day: its post-it asks about it
  const ordner = store.addTask('Ordner mit Versicherungen sortieren')!;
  for (const n of [9, 8, 6, 5, 2, 1]) store.addEntry(ordner.id, addDays(today, -n));
  store.addEntry(ordner.id, today);
  store.addSpecial('Namenstag Lisa', day(3), true);

  // what the example reached is already unlocked, without announcing it
  for (const a of store.snapshot().awards) store.seeAward(a.id);

  // Let the strike-through play once when the list is opened.
  device.set({ strikeSeenAt: 0 });
  store.fresh.clear();
}
