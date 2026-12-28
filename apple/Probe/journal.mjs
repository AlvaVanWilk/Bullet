// A made-up journal to try the native apps with (all of it invented), as of today.

const DAY = 86_400_000;
const two = (n) => String(n).padStart(2, '0');
export const keyOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

export function journal(now = new Date()) {
  const at = (days, hour = 9) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour).getTime();
  const day = (days) => keyOf(new Date(at(days, 12)));
  const out = [];
  const add = (type, id, fields, stamp = at(-3)) => { out.push({ id, type, updatedAt: stamp, ...fields }); return id; };
  let n = 0;
  const task = (text, more = {}) => {
    const createdAt = at(-20 + n, 9) + n++;
    return add('task', `aufgabe${n}`, { text, categoryId: null, important: false, deadline: null, createdAt, doneAt: null, doneDay: null, ...more });
  };
  const written = (taskId, days = 0, more = {}) => add('entry', `eintrag-${taskId}-${days}`, { taskId, day: day(days), createdAt: at(days, 8) + n++, ...more });

  add('settings', 'settings', {
    paperSidebar: 'dots', paperMain: 'dots', colorMode: 'text', font: 'patrick', hideDoneAfterDays: 7, calendars: {}, bulletCalendarId: null,
    reminders: 'eve', dayFormat: 'zahl', dayStyle: 'marker', sounds: true, listClearedAt: 0, cover: 'nachtblau', followUpsAdopted: true, deco: true,
    waitedOn: ['Jonas', 'Mira'], choreMinutes: [30, 30, 30, 30, 30, 30, 30],
  });
  const category = (id, name, color) => add('category', id, { name, color, createdAt: at(-60) });
  category('haus', 'Zuhause', 'gruen');
  category('arbeit', 'Arbeit', 'blau');
  category('freude', 'Schönes', 'rosa');

  const project = (id, name, icon, color, more = {}) => add('project', id, { name, icon, color, createdAt: at(-30) + n++, doneAt: null, categoryId: null, ...more });
  project('garten', 'Garten planen', 'blume', '#5d7f5a');
  project('feier', 'Geburtstagsfeier', 'geschenk', '#a5566b', { rush: { until: day(4), since: at(-2) } });

  task('Haushaltsaufgaben', { smart: 'haushalt', id: 'haushalt' });
  out[out.length - 1].id = 'haushalt';
  const seeds = task('Samen bestellen', { projectId: 'garten', next: true });
  const parcel = task('Paket zur Post bringen', { important: true, categoryId: 'haus' });
  const report = task('Bericht für Jonas fertig schreiben', { categoryId: 'arbeit', note: 'Die Zahlen vom Herbst noch einmal prüfen, dann an Jonas schicken.' });
  task('Zahlen eintragen', { categoryId: 'arbeit', parentId: report });
  task('Grafik erneuern', { categoryId: 'arbeit', parentId: report });
  const bike = task('Fahrrad aufpumpen', { categoryId: 'haus' });
  task('Fotos vom Sommer aussortieren', { categoryId: 'freude' });
  const offer = task('Angebot vom Schreiner', { pending: { who: 'Mira', since: at(-6) } });
  task('Neues Rezept für Samstag suchen', { categoryId: 'freude' });
  task('Reifen wechseln lassen', { deadline: day(1), important: true });
  const letter = task('Brief ans Amt abgeben', { deadline: day(0) });
  task('Zahnarzttermin ausmachen', { categoryId: 'haus' });
  for (const [i, text] of ['Einladungen verschicken', 'Kuchen bestellen', 'Musik zusammenstellen', 'Lichterkette suchen', 'Gläser ausleihen'].entries()) {
    task(text, { projectId: 'feier', important: i === 1 });
  }
  for (const [i, text] of ['Gästeliste schreiben', 'Raum schmücken'].entries()) {
    const id = task(text, { projectId: 'feier', doneAt: at(0, 7) + i, doneDay: day(0) });
    written(id, 0, { retro: true, rush: 'feier' });
  }
  for (const id of ['haushalt', parcel, report, seeds, bike, offer]) written(id);
  const done = task('Blumen gießen', { categoryId: 'haus', doneAt: at(0, 7), doneDay: day(0) });
  written(done);
  written(bike, -1);
  void letter;

  add('special', 'besonders1', { text: 'Namenstag von Oma', date: day(0), yearly: true, createdAt: at(-90) });

  const chore = (id, name, every, unit, min, max, lastDone, important = false) =>
    add('chore', id, { name, every, unit, min, max, lastDone: day(lastDone), lastShare: 1, important, createdAt: at(-50) + n++ });
  chore('saugen', 'Staubsaugen', 1, 'wochen', 10, 20, -8);
  chore('bad', 'Bad putzen', 2, 'wochen', 15, 15, -15, true);
  chore('muell', 'Müll rausbringen', 3, 'tage', 5, 5, -3);
  add('choreday', `choreday-${day(0)}`, {
    day: day(0), items: [{ choreId: 'bad', minutes: 15, done: false }, { choreId: 'saugen', minutes: 10, done: false }, { choreId: 'muell', minutes: 5, done: false }], extra: [], skipped: [], due: 3,
  });

  const machine = (id, name, icon, muscles) => add('exercise', id, { name, icon, muscles, unit: 'kg', note: null, createdAt: at(-40) + n++ });
  machine('presse', 'Beinpresse', 'beinpresse', ['beine', 'po']);
  machine('latzug', 'Latzug', 'latzug', ['ruecken', 'arme']);
  machine('brust', 'Brustpresse', 'brustpresse', ['brust', 'arme']);
  machine('rad', 'Fahrrad', 'fahrrad', ['ausdauer']);
  const lift = (exerciseId, days, weight, ...reps) => {
    const top = Math.max(...reps);
    add('lift', `mal-${exerciseId}-${days}`, { exerciseId, day: day(days), weight, reps: top, sets: reps.length, rows: reps.map((r) => ({ w: weight, r })), createdAt: at(days, 18) });
  };
  lift('presse', -12, 65, 12, 12, 11);
  lift('presse', -8, 70, 10, 9, 9);
  lift('latzug', -8, 27.5, 12, 12, 12);
  lift('brust', -1, 20, 10, 10);
  lift('rad', -4, 6, 20);
  return out;
}
