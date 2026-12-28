// End to end on this machine: the built app with the real PHP server
// (Google sign-in replaced by the test login). Two "devices" must see each
// other's changes. Run after "npm run build": node scripts/e2e.cjs
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || '/opt/node22/lib/node_modules/playwright');

const root = path.join(__dirname, '..');
const run = path.join(root, 'tests/php/.run-e2e');
const app = path.join(run, 'bullet');
fs.rmSync(run, { recursive: true, force: true });
fs.mkdirSync(run, { recursive: true });
fs.cpSync(path.join(root, 'dist'), app, { recursive: true });
fs.writeFileSync(path.join(app, 'bullet-config.php'), `<?php return ['google_client_id' => 'x', 'google_client_secret' => 'y', 'test_mode' => true, 'allowed_emails' => 'alva@example.com'];`);
const startServer = () => spawn('php', ['-S', '127.0.0.1:8793', '-t', run], { stdio: 'ignore' });
let server = startServer();
const base = 'http://127.0.0.1:8793/bullet/';

/**
 * Puts away the notes of decoration given meanwhile: some come for the hour of
 * the day (early morning, late at night), whenever the test happens to run then.
 */
async function putAwayAwards(page) {
  while (await page.locator('.award-note').count()) {
    await page.locator('.award-note').first().click();
    await page.waitForTimeout(400);
  }
  // the note "für heute" lies on today: put away (as one would to reach the paper under it)
  if (await page.locator('.today-postit-x').count()) {
    // (something else, like the settings, may lie over it just now)
    await page.evaluate(() => document.querySelector('.today-postit-x')?.click());
    await page.waitForTimeout(200);
  }
}

async function device(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${name}] pageerror`, e.message));
  const r = await ctx.request.post(base + 'api.php', { headers: { 'X-Bullet': '1', 'Content-Type': 'application/json' }, data: { action: 'testlogin', email: 'alva@example.com' } });
  if (!r.ok()) throw new Error('testlogin failed ' + r.status());
  await page.goto(base);
  await page.waitForSelector('.sheet.front .sheet-title');
  return page;
}

(async () => {
  await new Promise((r) => setTimeout(r, 600));
  const browser = await chromium.launch();
  let failed = false;
  const check = (label, ok, detail) => { console.log(`${ok ? '✓' : '✗'} ${label}${detail !== undefined ? ': ' + JSON.stringify(detail) : ''}`); if (!ok) failed = true; };
  try {
    const signedOut = await (await browser.newContext()).newPage();
    await signedOut.goto(base);
    await signedOut.waitForSelector('.login-btn');
    check('without sign-in the login page shows', true);

    const ipad = await device(browser, 'ipad');
    check('signed in, no preview label', (await ipad.locator('.status-note', { hasText: 'Vorschau' }).count()) === 0);
    check('empty list at start', (await ipad.locator('.sheet.front .row').count()) === 0);
    await ipad.locator('.sheet.front .new-line input').fill('Milch kaufen');
    await ipad.keyboard.press('Enter');
    await ipad.locator('.sheet.front .new-line input').fill('Steuer');
    await ipad.keyboard.press('Enter');
    await ipad.waitForTimeout(2500); // sync runs 1.2 s after a change

    const phone = await device(browser, 'phone');
    await phone.waitForTimeout(1500);
    const seen = await phone.$$eval('.sheet.front .row .tt-text', (els) => els.map((e) => e.textContent));
    check('second device sees the tasks', seen.join('|') === 'Milch kaufen|Steuer', seen);

    const row = phone.locator('.sheet.front .row', { hasText: 'Milch kaufen' });
    const rb = await row.boundingBox();
    const tb = await phone.locator('.day.today').boundingBox();
    await phone.mouse.move(rb.x + 40, rb.y + 12);
    await phone.mouse.down();
    await phone.waitForTimeout(300);
    await phone.mouse.move(tb.x + 100, tb.y + 30, { steps: 10 });
    await phone.mouse.up();
    await phone.waitForTimeout(2500);
    await ipad.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await ipad.waitForTimeout(2000);
    const today = await ipad.$$eval('.day.today .dtask .tt-text', (els) => els.map((e) => e.textContent));
    check('first device sees the task in today', today.join('|') === 'Milch kaufen', today);
    const dot = await ipad.locator('.sheet.front .row', { hasText: 'Milch kaufen' }).locator('.sched-dot').count();
    check('master list marks it with a dot', dot === 1);

    await ipad.locator('.day.today .dtask .cb').first().click();
    await ipad.waitForTimeout(2500);
    await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await phone.waitForTimeout(3000);
    const struck = await phone.locator('.sheet.front .row', { hasText: 'Milch kaufen' }).locator('.tt.struck').count();
    check('ticked on one device, struck through on the other', struck === 1);

    await ipad.locator('.today-line input').fill('Paket abholen');
    await ipad.keyboard.press('Enter');
    await ipad.waitForTimeout(400);
    const written = await ipad.$$eval('.day.today .dtask .tt-text', (els) => els.map((e) => e.textContent));
    const listed = await ipad.locator('.sheet.front .row', { hasText: 'Paket abholen' }).count();
    check('typed into today, it stands in the day and in the list', written.includes('Paket abholen') && listed === 1, written);

    // the styles of post-its and of the settings sheet are all there
    await ipad.locator('.sheet.front .row', { hasText: 'Steuer' }).locator('.tt-text').click();
    await ipad.waitForSelector('.postit.shown');
    const note = await ipad.evaluate(() => ({
      actions: getComputedStyle(document.querySelector('.postit .note-actions')).display,
      button: getComputedStyle(document.querySelector('.postit .note-btn')).borderTopWidth,
    }));
    check('post-it buttons are styled', note.actions === 'flex' && note.button !== '0px', note);
    await ipad.keyboard.press('Escape');
    await ipad.mouse.click(700, 790);
    await ipad.waitForTimeout(300);
    await ipad.locator('.gear').click();
    await ipad.waitForSelector('.settings-panel');
    const head = await ipad.evaluate(() => getComputedStyle(document.querySelector('.settings-panel .card-head')).display);
    check('settings sheet is styled', head === 'flex', head);
    await ipad.locator('.cover-opt[aria-label="Bordeaux"]').click();
    await ipad.waitForFunction(() => document.querySelector('meta[name=theme-color]').content === '#5a2f37', null, { timeout: 2000 }).catch(() => {});
    const cover = await ipad.evaluate(() => [getComputedStyle(document.body).backgroundColor, document.querySelector('meta[name=theme-color]').content]);
    check('the cover takes the chosen colour at once', cover[0] === 'rgb(90, 47, 55)' && cover[1] === '#5a2f37', cover);

    // "Hey Siri, Bullet": set up the letterbox, send a task as the shortcut would
    await putAwayAwards(ipad);
    await ipad.locator('.set-tab', { hasText: 'Konto' }).click();
    await ipad.locator('.note-btn', { hasText: 'einrichten' }).click();
    await ipad.waitForSelector('.copy-row code');
    const [address, key] = await ipad.$$eval('.copy-row code', (els) => els.map((e) => e.textContent));
    const sent = await fetch(address, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ schluessel: key, text: 'Wichtig: Zahnarzt anrufen.' }) });
    check('the letterbox answers for Siri', sent.status === 200 && (await sent.text()) === 'Steht in Bullet: Zahnarzt anrufen', sent.status);
    await ipad.locator('.close-x').click();
    await ipad.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await ipad.waitForTimeout(2000);
    const arrived = ipad.locator('.sheet.front .row', { hasText: 'Zahnarzt anrufen' });
    check('a task sent by Siri arrives in the master list, with "!"', (await arrived.count()) === 1 && (await arrived.locator('.bang').count()) === 1);

    // Esc leaves the line under today
    await ipad.locator('.today-line input').fill('doch nicht');
    await ipad.locator('.today-line input').press('Escape');
    const left = await ipad.evaluate(() => document.activeElement?.closest('.today-line') == null && document.querySelector('.today-line input').value === '');
    check('Esc leaves the line under today', left);

    // a photo of an invoice: taken on one device, seen on the other; IBAN read from it, GiroCode made
    await ipad.locator('.sheet.front .row', { hasText: 'Zahnarzt anrufen' }).locator('.tt-text').click();
    await ipad.waitForSelector('.postit.shown');
    await ipad.locator('.postit input[type=file]').setInputFiles(path.join(root, 'tests/fixtures/rechnung.jpg'));
    await ipad.waitForSelector('.photo-thumb img');
    await ipad.locator('.pay-open', { hasText: 'Überweisung' }).click();
    await ipad.locator('.note-btn', { hasText: 'aus dem Foto lesen' }).click();
    await ipad.waitForSelector('.pay .note-hint:not(.warn)', { timeout: 120000 });
    const read = await ipad.$$eval('.pay-field input', (els) => els.map((e) => e.value));
    check('IBAN and amount are read from the photo', read[1] === 'DE89 3704 0044 0532 0130 00' && read[2] === '123,45', read);
    check('the GiroCode can be shown', await ipad.locator('.note-btn.save', { hasText: 'QR-Code' }).isEnabled());
    await ipad.mouse.click(700, 790);
    await ipad.waitForTimeout(2500);
    await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await phone.waitForTimeout(2500);
    await phone.locator('.sheet.front .row', { hasText: 'Zahnarzt anrufen' }).locator('.tt-text').click();
    await phone.waitForSelector('.postit.shown');
    const shown = await phone.waitForSelector('.photo-thumb img', { timeout: 10000 }).then(() => true).catch(() => false);
    const iban = await phone.locator('.pay-field.iban input').inputValue().catch(() => '');
    check('the other device shows the photo and the transfer', shown && iban === 'DE89 3704 0044 0532 0130 00', iban);
    await phone.mouse.click(700, 790);

    // a follow-up waits out of the list, folded under its mother; the broom sweeps struck tasks away
    await ipad.locator('.sheet.front .row', { hasText: 'Paket abholen' }).locator('.tt-text').click();
    await ipad.waitForSelector('.postit.shown');
    await ipad.locator('.postit .pay-open', { hasText: 'Folgeaufgabe' }).click();
    await ipad.locator('.follow-section .prep-new').fill('Paket zurückschicken');
    await ipad.locator('.follow-section .prep-new').press('Enter');
    await ipad.mouse.click(700, 790);
    await ipad.waitForTimeout(300);
    const inList = await ipad.$$eval('.sheet.front .task-list > li.row:not(.follow) .tt-text', (els) => els.map((e) => e.textContent));
    await ipad.locator('.sheet.front .row', { hasText: 'Paket abholen' }).locator('.follow-toggle').click();
    const folded = await ipad.$$eval('.row.follow .tt-text', (els) => els.map((e) => e.textContent));
    check('a follow-up waits folded under its mother, not in the list', !inList.includes('Paket zurückschicken') && folded.join() === 'Paket zurückschicken', { inList, folded });
    await ipad.locator('.broom').click();
    await ipad.waitForTimeout(2600);
    await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await phone.waitForTimeout(2500);
    const swept = await phone.$$eval('.sheet.front .task-list > li.row:not(.follow) .tt-text', (els) => els.map((e) => e.textContent));
    check('the broom sweeps struck tasks off the list, on both devices', !swept.includes('Milch kaufen') && swept.includes('Paket abholen'), swept);
    await phone.locator('.page-tab.tab-archive').click();
    await phone.waitForSelector('.archive');
    await phone.locator('.arch-search input').fill('milch');
    await phone.waitForTimeout(200);
    const kept = await phone.$$eval('.arch-list .tt-text', (els) => els.map((e) => e.textContent));
    check('the archive (tab on the right) keeps what was swept, searchable', kept.join() === 'Milch kaufen', kept);
    await phone.locator('.page-tab.tab-planner').click();
    check('the planner tab leads back to the week', (await phone.locator('.week-head').count()) === 1);
    const phoneCover = await phone.evaluate(() => getComputedStyle(document.body).backgroundColor);
    check('the cover is the same on the other device', phoneCover === 'rgb(90, 47, 55)', phoneCover);

    // a project: one line with its icon in the master list, its tasks on its slip; from there into today
    await ipad.locator('.tab-projects').click();
    await ipad.waitForTimeout(800);
    await ipad.locator('.sheet.front .new-line input').fill('Gartenhaus');
    await ipad.locator('.sheet.front .new-line input').press('Enter');
    // nothing in it yet: no line in the master list, but "abschließen" in the tab of the projects
    const finishOffered = await ipad.locator('.proj-row', { hasText: 'Gartenhaus' }).locator('.proj-finish').count();
    await ipad.locator('.tab-master').click();
    await ipad.waitForTimeout(900);
    const emptyInList = await ipad.locator('.sheet.front .project-line', { hasText: 'Gartenhaus' }).count();
    // its first task from its page (the line on top)
    await ipad.locator('.tab-projects').click();
    await ipad.waitForTimeout(800);
    await ipad.locator('.sheet.front .proj-row .cat-name', { hasText: 'Gartenhaus' }).click();
    await ipad.locator('.proj-add input').fill('Holz bestellen');
    await ipad.locator('.proj-add input').press('Enter');
    await ipad.waitForTimeout(300);
    // without a next step the project has no line in the master list: set it (the arrow before the task)
    await ipad.locator('.projview .close-x').click();
    await ipad.locator('.tab-master').click();
    await ipad.waitForTimeout(600);
    const noStepInList = await ipad.locator('.sheet.front .project-line', { hasText: 'Gartenhaus' }).count();
    await ipad.locator('.tab-projects').click();
    await ipad.waitForTimeout(600);
    // (a tab tapped while the sheets still slide can go unnoticed: tap it again then)
    if (!(await ipad.locator('.sheet.front .proj-row', { hasText: 'Gartenhaus' }).count())) {
      await ipad.locator('.tab-projects').click();
      await ipad.waitForTimeout(800);
    }
    await ipad.locator('.sheet.front .proj-row .cat-name', { hasText: 'Gartenhaus' }).click();
    await ipad.waitForTimeout(400);
    await ipad.locator('.projview .row', { hasText: 'Holz bestellen' }).locator('.next-mark').click();
    await ipad.waitForTimeout(300);
    await ipad.locator('.tab-master').click();
    await ipad.waitForTimeout(800);
    const withStep = await ipad.$$eval('.sheet.front .task-list > li.row', (els) => els.map((e) => (e.classList.contains('project-line') ? 'P:' : '') + (e.querySelector('.lead-icon') ? 'I:' : '') + e.querySelector('.tt-text').textContent));
    // its icon opens the slip; from there into today (icon before the box)
    await ipad.locator('.sheet.front .lead-icon').first().click();
    await ipad.waitForSelector('.postit.pslip.shown');
    await ipad.waitForTimeout(500);
    const slipTitle = await ipad.locator('.postit.pslip.shown .pslip-title').textContent();
    const onCard = await ipad.$$eval('.pslip-row .tt-text', (els) => els.map((e) => e.textContent));
    const card = await ipad.locator('.pslip-row', { hasText: 'Holz bestellen' }).boundingBox();
    const todayBox = await ipad.locator('.day.today').boundingBox();
    await ipad.mouse.move(card.x + 60, card.y + 12);
    await ipad.mouse.down();
    await ipad.waitForTimeout(450);
    await ipad.mouse.move(card.x + 80, card.y + 30, { steps: 4 });
    await ipad.mouse.move(todayBox.x + 200, todayBox.y + todayBox.height - 20, { steps: 12 });
    await ipad.mouse.up();
    await ipad.waitForTimeout(500);
    await ipad.mouse.click(1000, 790);
    await ipad.waitForTimeout(300);
    const inToday = await ipad.locator('.day.today .dtask', { hasText: 'Holz bestellen' }).locator('.margin-icon').count();
    check('a project stands in the list only with a next step (its icon; not while empty: "abschließen" in its tab); its slip, from there into today (icon before the box)',
      finishOffered === 1 && emptyInList === 0 && noStepInList === 0 && withStep[0] === 'I:Holz bestellen' && !withStep.some((t) => t.includes('Gartenhaus'))
        && slipTitle === 'Gartenhaus' && onCard.includes('Holz bestellen') && inToday === 1,
      { finishOffered, emptyInList, noStepInList, withStep, slipTitle, onCard, inToday });
    await ipad.waitForTimeout(1500);
    await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await phone.waitForTimeout(2500);
    const phoneList = await phone.$$eval('.sheet.front .task-list > li.row .tt-text', (els) => els.map((e) => e.textContent));
    check('the project (its next step) arrives on the other device', phoneList.includes('Holz bestellen') && !phoneList.includes('Gartenhaus'), phoneList);

    // done yesterday, but never written into a day: "erledigt" on its post-it asks for the day
    await ipad.locator('.sheet.front .new-line input').fill('Fahrrad flicken');
    await ipad.locator('.sheet.front .new-line input').press('Enter');
    await ipad.waitForTimeout(300);
    await ipad.locator('.sheet.front .task-list > li.row', { hasText: 'Fahrrad flicken' }).click();
    await ipad.locator('.note-actions .note-btn', { hasText: 'erledigt' }).click();
    await ipad.locator('.note-when .chip', { hasText: 'gestern' }).click();
    await ipad.waitForTimeout(2200);
    const struckNow = await ipad.locator('.sheet.front .task-list > li.row', { hasText: 'Fahrrad flicken' }).locator('.tt.struck').count();
    const y = new Date(); y.setDate(y.getDate() - 1);
    const yesterday = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
    // (on a Monday yesterday lies in last week)
    const inYesterday = y.getDay() === 0 ? 1 : await ipad.locator(`.day[data-day="${yesterday}"] .dtask`, { hasText: 'Fahrrad flicken' }).locator('.cb-done').count();
    await putAwayAwards(ipad);
    check('a task done yesterday but in no day: "erledigt" on its post-it, then "gestern" – done there, struck in the list',
      struckNow === 1 && inYesterday === 1, { struckNow, inYesterday });

    // areas of a project: boxes on its page, in an order of their own; on the slip small headings
    await ipad.locator('.tab-projects').click();
    await ipad.waitForTimeout(800);
    await ipad.locator('.proj-row .cat-name', { hasText: 'Gartenhaus' }).click();
    await ipad.locator('.area-new input').fill('Holz');
    await ipad.locator('.area-new input').press('Enter');
    // new tasks come from the one line on top; carried into a box they belong to its area
    await ipad.locator('.proj-add input').fill('Bretter prüfen');
    await ipad.locator('.proj-add input').press('Enter');
    await ipad.waitForTimeout(300);
    const plank = await ipad.locator('.proj-tasks .row', { hasText: 'Bretter prüfen' }).boundingBox();
    const holzBox = await ipad.locator('.area-box', { hasText: 'Holz' }).boundingBox();
    await ipad.mouse.move(plank.x + 90, plank.y + 12);
    await ipad.mouse.down();
    await ipad.waitForTimeout(450);
    await ipad.mouse.move(plank.x + 110, plank.y + 30, { steps: 4 });
    await ipad.mouse.move(holzBox.x + holzBox.width / 2, holzBox.y + holzBox.height / 2, { steps: 10 });
    await ipad.mouse.up();
    await ipad.waitForTimeout(500);
    await ipad.locator('.area-new input').fill('Farbe');
    await ipad.locator('.area-new input').press('Enter');
    await ipad.waitForTimeout(300);
    await ipad.locator('.area-title', { hasText: 'Farbe' }).click();
    await ipad.locator('.area-move .chip', { hasText: 'ganz nach vorn' }).click();
    await ipad.locator('.postit .note-btn.save').click();
    await ipad.waitForTimeout(300);
    const boxes = await ipad.$$eval('.area-title', (els) => els.map((e) => e.firstChild.textContent));
    const inHolz = await ipad.locator('.area-box', { hasText: 'Holz' }).locator('.tt-text').allTextContents();
    // the boxes come first, what belongs to no area below them
    const areasFirst = await ipad.evaluate(() => {
      const grid = document.querySelector('.proj-areas');
      const loose = document.querySelector('.proj-loose');
      return !!(grid && loose && grid.compareDocumentPosition(loose) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    await ipad.locator('.projview .close-x').click();
    await ipad.waitForTimeout(1600);
    await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await phone.waitForTimeout(2500);
    await phone.locator('.sheet.front .lead-icon').first().click();
    await phone.waitForSelector('.postit.pslip.shown');
    const slipAreas = await phone.$$eval('.pslip-area', (els) => els.map((e) => e.textContent));
    const slipTasks = await phone.$$eval('.pslip-rest .tt-text', (els) => els.map((e) => e.textContent));
    await phone.mouse.click(1000, 790);
    check('areas: boxes on the project page in their own order, before the tasks in none; on the slip of the other device as headings',
      boxes.join() === 'Farbe,Holz' && inHolz.join() === 'Bretter prüfen' && areasFirst && slipAreas.join() === 'Holz' && slipTasks.includes('Bretter prüfen'),
      { boxes, inHolz, areasFirst, slipAreas, slipTasks });

    // a subtask: on the project page a task dropped on another becomes part of it; then it waits on someone; then shared as PDF and picture
    await ipad.locator('.tab-projects').click();
    await ipad.waitForTimeout(800);
    await ipad.locator('.proj-row .cat-name', { hasText: 'Gartenhaus' }).click();
    await ipad.locator('.proj-add input').fill('Leiter leihen');
    await ipad.locator('.proj-add input').press('Enter');
    await ipad.waitForTimeout(400);
    const from = await ipad.locator('.proj-tasks .row', { hasText: 'Leiter leihen' }).boundingBox();
    const onto = await ipad.locator('.proj-tasks .row', { hasText: 'Holz bestellen' }).boundingBox();
    await ipad.mouse.move(from.x + 90, from.y + 12);
    await ipad.mouse.down();
    await ipad.waitForTimeout(450);
    await ipad.mouse.move(from.x + 110, from.y + 30, { steps: 4 });
    await ipad.mouse.move(onto.x + 130, onto.y + 14, { steps: 10 });
    await ipad.mouse.up();
    await ipad.waitForTimeout(500);
    const subs = await ipad.$$eval('.proj-tasks .row.sub .tt-text', (els) => els.map((e) => e.textContent));
    await ipad.locator('.proj-tasks .row.sub', { hasText: 'Leiter leihen' }).click();
    await ipad.locator('.note-pending .note-bang').click();
    await ipad.locator('.who-input').fill('Thomas');
    await ipad.locator('.who-input').press('Enter');
    await ipad.locator('.postit .note-btn.save').click();
    await ipad.locator('.page-tab.tab-waiting').click();
    await ipad.waitForTimeout(400);
    const waits = await ipad.$$eval('.waiting-box', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
    await ipad.locator('.page-tab.tab-planner').click();
    await ipad.waitForTimeout(300);
    // in today, under its task (which stands there), with an hourglass in its box
    const subInDay = await ipad.locator('.day.today .dtask.sub.st-pending', { hasText: 'Leiter leihen' }).count();
    // dragged into today from the fold in the master list, it stays under its task (no line of its own)
    await ipad.locator('.tab-master').click();
    await ipad.waitForTimeout(400);
    await ipad.locator('.sheet.front .task-list > li.row', { hasText: 'Holz bestellen' }).locator('.follow-toggle').click();
    const loose = await ipad.locator('.sheet.front .row.sub', { hasText: 'Leiter leihen' }).boundingBox();
    const todayNow = await ipad.locator('.day.today').boundingBox();
    await ipad.mouse.move(loose.x + 90, loose.y + 12);
    await ipad.mouse.down();
    await ipad.waitForTimeout(450);
    await ipad.mouse.move(loose.x + 110, loose.y + 30, { steps: 4 });
    await ipad.mouse.move(todayNow.x + 300, todayNow.y + todayNow.height - 20, { steps: 12 });
    await ipad.mouse.up();
    await ipad.waitForTimeout(600);
    const dayRows = await ipad.$$eval('.day.today .dtask', (els) => els.map((e) => (e.classList.contains('sub') ? '  ' : '') + e.querySelector('.tt-text').textContent));
    const underIt = dayRows.indexOf('  Leiter leihen') === dayRows.indexOf('Holz bestellen') + 1 && dayRows.filter((r) => r.includes('Leiter leihen')).length === 1;
    // the triangle behind the task in the day folds its subtasks away and out again
    const dayToggle = ipad.locator('.day.today .dtask', { hasText: 'Holz bestellen' }).locator('.follow-toggle');
    await dayToggle.click();
    await ipad.waitForTimeout(300);
    const foldedAway = await ipad.locator('.day.today .dtask.sub').count();
    await dayToggle.click();
    await ipad.waitForTimeout(300);
    const foldedOut = await ipad.locator('.day.today .dtask.sub', { hasText: 'Leiter leihen' }).count();
    await ipad.locator('.tab-projects').click();
    await ipad.waitForTimeout(400);
    await ipad.locator('.proj-row .cat-name', { hasText: 'Gartenhaus' }).click();
    await ipad.locator('.proj-tasks .row', { hasText: 'Holz bestellen' }).first().click();
    await ipad.locator('.share-open').click();
    await ipad.waitForSelector('.share-preview img');
    await ipad.waitForFunction(() => !document.querySelector('.share-preview.busy'));
    const pdfDl = ipad.waitForEvent('download');
    await ipad.locator('.share-foot .note-btn', { hasText: 'als PDF' }).click();
    const pdfPath = await (await pdfDl).path();
    const pngDl = ipad.waitForEvent('download');
    await ipad.locator('.share-foot .note-btn', { hasText: 'als Bild' }).click();
    const pngPath = await (await pngDl).path();
    await ipad.locator('.share-head .close-x').click();
    await ipad.locator('.projview .close-x').click();
    const pdfHead = fs.readFileSync(pdfPath).subarray(0, 5).toString();
    const pngHead = fs.readFileSync(pngPath).subarray(1, 4).toString();
    check('a task dropped on another becomes its subtask (in today under it, also once dragged in itself, folded away by its triangle); waiting on someone it stands under that name; shared as PDF and picture',
      subs.includes('Leiter leihen') && subInDay === 1 && underIt && foldedAway === 0 && foldedOut === 1 && waits.some((w) => w.includes('Thomas') && w.includes('Leiter leihen')) && pdfHead === '%PDF-' && pngHead === 'PNG',
      { subs, subInDay, dayRows, foldedAway, foldedOut, waits, pdfHead, pngHead });

    // done on its project's page: struck through a moment, then off the page (only what is open stays there)
    await ipad.locator('.tab-projects').click();
    await ipad.waitForTimeout(800);
    await ipad.locator('.sheet.front .proj-row .cat-name', { hasText: 'Gartenhaus' }).click();
    await ipad.waitForTimeout(500);
    await ipad.locator('.proj-tasks .row', { hasText: 'Bretter prüfen' }).locator('.tt-text').click();
    await ipad.locator('.postit .note-btn', { hasText: 'erledigt' }).first().click();
    await ipad.waitForTimeout(200);
    if (await ipad.locator('.note-when-days .chip').count()) await ipad.locator('.note-when-days .chip', { hasText: 'heute' }).click();
    await ipad.waitForTimeout(400);
    const leavingNow = await ipad.locator('.proj-tasks .row.leaving', { hasText: 'Bretter prüfen' }).count();
    await ipad.waitForTimeout(2200);
    await putAwayAwards(ipad);
    const goneLater = await ipad.locator('.proj-tasks .row', { hasText: 'Bretter prüfen' }).count();
    const holzSays = await ipad.locator('.area-box', { hasText: 'Holz' }).locator('.area-empty').textContent().catch(() => null);
    check('a task done on its project page is struck a moment, then leaves the page',
      leavingNow === 1 && goneLater === 0 && holzSays === 'nichts offen', { leavingNow, goneLater, holzSays });
    // the idea sheet: turned to by the corner; a thought written on free paper, tied to the name, turned into a task
    await ipad.locator('.dog-ear').click();
    await ipad.waitForSelector('.idea-sheet');
    await ipad.waitForTimeout(400);
    const sheetBox = await ipad.locator('.idea-sheet').boundingBox();
    await ipad.mouse.click(sheetBox.x + 60, sheetBox.y + sheetBox.height - 90);
    await ipad.keyboard.type('Lichterkette');
    await ipad.keyboard.press('Enter');
    await ipad.waitForTimeout(400);
    await ipad.locator('.idea-root').click();
    await ipad.keyboard.type('Grillfest');
    await ipad.keyboard.press('Enter');
    await ipad.waitForTimeout(400);
    const ideas = await ipad.$$eval('.idea .idea-text', (els) => els.map((e) => e.textContent));
    const tiedToName = await ipad.locator('.idea-thread').count();
    await ipad.locator('.idea', { hasText: 'Lichterkette' }).click();
    await ipad.locator('.postit .note-btn', { hasText: 'als Aufgabe' }).click();
    await ipad.waitForTimeout(300);
    const boxed = await ipad.locator('.idea', { hasText: 'Lichterkette' }).locator('.cb').count();
    await ipad.locator('.dog-ear').click();
    await ipad.waitForSelector('.proj-page');
    const asTask = await ipad.locator('.proj-tasks .tt-text', { hasText: 'Lichterkette' }).count();
    check('the idea sheet: thoughts written anywhere, a branch tied to the name, one becomes a task of the project',
      ideas.includes('Lichterkette') && ideas.includes('Grillfest') && tiedToName === 1 && boxed === 1 && asTask === 1,
      { ideas, tiedToName, boxed, asTask });
    // written on the line of a box, a task goes straight into that area
    await ipad.locator('.area-box', { hasText: 'Holz' }).locator('.area-add input').fill('Schleifpapier kaufen');
    await ipad.locator('.area-box', { hasText: 'Holz' }).locator('.area-add input').press('Enter');
    await ipad.waitForTimeout(400);
    const writtenInHolz = await ipad.locator('.area-box', { hasText: 'Holz' }).locator('.tt-text', { hasText: 'Schleifpapier kaufen' }).count();
    // the tab of the master list brings the planner to the page too (instead of closing the project)
    await ipad.locator('.tab-master').click();
    await ipad.waitForTimeout(900);
    const plannerBack = await ipad.locator('.week-head').count();
    check('a box has its own line (written there, a task goes into that area); the tab "Master" brings the planner back',
      writtenInHolz === 1 && plannerBack === 1, { writtenInHolz, plannerBack });
    await ipad.waitForTimeout(400);

    // a category: a task dropped on another becomes a part of it (in the master list under it); projects belong to it too
    await ipad.locator('.tab-categories').click();
    await ipad.waitForTimeout(800);
    await ipad.locator('.sheet.front .new-line input').fill('Haushalt');
    await ipad.locator('.sheet.front .new-line input').press('Enter');
    await ipad.locator('.sheet.front .cat-row .cat-name', { hasText: 'Haushalt' }).click();
    await ipad.waitForTimeout(500);
    for (const text of ['Fest planen', 'Kuchen backen']) {
      await ipad.locator('.catview .suggest input').fill(text);
      await ipad.locator('.catview .suggest input').press('Enter');
    }
    await ipad.waitForTimeout(400);
    const cake = await ipad.locator('.cat-tasks .row', { hasText: 'Kuchen backen' }).boundingBox();
    const fest = await ipad.locator('.cat-tasks .row', { hasText: 'Fest planen' }).boundingBox();
    await ipad.mouse.move(cake.x + 90, cake.y + 12);
    await ipad.mouse.down();
    await ipad.waitForTimeout(450);
    await ipad.mouse.move(cake.x + 110, cake.y + 30, { steps: 4 });
    await ipad.mouse.move(fest.x + 120, fest.y + 14, { steps: 10 });
    await ipad.mouse.up();
    await ipad.waitForTimeout(500);
    const catSubs = await ipad.$$eval('.cat-tasks .row.sub .tt-text', (els) => els.map((e) => e.textContent));
    await ipad.locator('.cat-add-project-btn').click();
    await ipad.locator('.cat-add-project input').fill('Umzug');
    await ipad.locator('.cat-add-project input').press('Enter');
    await ipad.waitForTimeout(300);
    const catProjects = await ipad.$$eval('.cat-projects .tt-text', (els) => els.map((e) => e.textContent));
    await ipad.locator('.cat-projects .row', { hasText: 'Umzug' }).click();
    await ipad.waitForTimeout(400);
    const opened = await ipad.locator('.projview .proj-title').innerText().catch(() => '');
    await ipad.locator('.projview .close-x').click();
    await ipad.locator('.tab-master').click();
    await ipad.waitForTimeout(900);
    const masterHas = await ipad.$$eval('.sheet.front .task-list > li.row .tt-text', (els) => els.map((e) => e.textContent));
    const festFold = await ipad.locator('.sheet.front .task-list > li.row', { hasText: 'Fest planen' }).locator('.follow-toggle').count();
    check('in a category a task dropped on another becomes its part (folded under it in the list); a project made there opens from there',
      catSubs.join() === 'Kuchen backen' && catProjects.join() === 'Umzug' && /umzug/i.test(opened)
        && masterHas.includes('Fest planen') && !masterHas.includes('Kuchen backen') && festFold === 1,
      { catSubs, catProjects, opened, festFold });

    // a milestone: a finished project gives a doodle (announced once); held on free paper in today, it sticks there, on both devices
    await putAwayAwards(ipad);
    await ipad.locator('.tab-projects').click();
    await ipad.waitForTimeout(800);
    await ipad.locator('.proj-row .cat-name', { hasText: 'Gartenhaus' }).click();
    await ipad.locator('.proj-foot .note-btn').click();
    // with tasks still open it asks once
    if (await ipad.locator('.proj-foot .note-btn.sure').count()) await ipad.locator('.proj-foot .note-btn').click();
    await ipad.waitForSelector('.award-note');
    const award = await ipad.locator('.award-note').innerText();
    await ipad.locator('.award-note').click();
    await ipad.locator('.projview .close-x').click();
    await ipad.waitForTimeout(500);
    const dayBox = await ipad.locator('.day.today').boundingBox();
    await ipad.mouse.move(dayBox.x + dayBox.width - 150, dayBox.y + 40);
    await ipad.mouse.down();
    await ipad.waitForTimeout(700);
    await ipad.mouse.up();
    await ipad.waitForTimeout(500);
    // with more than one kind given (one may come for the hour), the doodles are chosen first
    if (!(await ipad.locator('.fan-disc.piece').count())) await ipad.locator('.fan-disc.kind[aria-label="Kritzelei"]').click();
    await ipad.locator('.fan-disc.piece').first().click();
    await ipad.waitForTimeout(400);
    await ipad.mouse.click(dayBox.x + 40, dayBox.y + 4);
    const stuck = await ipad.locator('.day.today .deco-piece').count();
    await ipad.waitForTimeout(1600);
    await phone.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await phone.waitForTimeout(2500);
    const onPhone = await phone.locator('.day.today .deco-piece').count();
    const announcedAgain = await phone.locator('.award-note').count();
    check('a finished project gives a doodle; held on free paper it sticks to today, and shows on the other device (not announced again)',
      award.includes('Kritzelei') && award.includes('Projekt abgeschlossen') && stuck === 1 && onPhone === 1 && announcedAgain === 0,
      { award: award.split('\n')[0], stuck, onPhone, announcedAgain });

    // Siri writes a task while the page stays in front: it comes by itself (the first touch fetches it) and writes itself in
    await ipad.locator('.tab-master').click();
    const siriKey = await ipad.evaluate(async () => (await (await fetch('api.php', {
      method: 'POST', headers: { 'X-Bullet': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'inbox_new' }),
    })).json()).key);
    const said = await (await fetch(base + 'briefkasten.php', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ 'Schlüssel': siriKey, Text: 'Brief einwerfen' }),
    })).text();
    await ipad.waitForTimeout(5500);
    await ipad.locator('.sheet.front .sheet-title-text').first().click();
    await ipad.waitForSelector('.sheet.front .row .ink-in', { timeout: 4000 }).catch(() => {});
    const fromSiri = await ipad.locator('.sheet.front .row', { hasText: 'Brief einwerfen' }).count();
    const inked = await ipad.locator('.sheet.front .row', { hasText: 'Brief einwerfen' }).locator('.ink-in').count();
    check('a task from Siri arrives while the page stays open (no reload) and writes itself into the list',
      said === 'Steht in Bullet: Brief einwerfen' && fromSiri === 1 && inked === 1, { said, fromSiri, inked });

    // the household: a chore written on its page; "Haushaltsaufgaben" dragged into today plans it under itself; ticked, it is done there and on the page
    await ipad.locator('.tab-household').click();
    await ipad.waitForTimeout(900);
    const hhLine = ipad.locator('.hh-page .new-line input');
    await hhLine.click();
    await hhLine.fill('Bad putzen');
    await hhLine.press('Enter');
    await ipad.waitForTimeout(400);
    const hhRows = await ipad.locator('.hh-table tbody tr').count();
    await ipad.locator('.tab-planner').click();
    await ipad.waitForTimeout(900);
    await ipad.locator('.tab-master').click();
    await ipad.waitForTimeout(500);
    const smart = await ipad.locator('.sheet.front .row', { hasText: 'Haushaltsaufgaben' }).boundingBox();
    // let go over the head of the week, not over today: the whole page of this week takes it into today
    const hhToday = await ipad.locator('.week-head').boundingBox();
    await ipad.mouse.move(smart.x + 90, smart.y + 12);
    await ipad.mouse.down();
    await ipad.waitForTimeout(450);
    await ipad.mouse.move(smart.x + 110, smart.y + 30, { steps: 4 });
    await ipad.mouse.move(hhToday.x + 300, hhToday.y + hhToday.height / 2, { steps: 12 });
    await ipad.mouse.up();
    await ipad.waitForTimeout(700);
    const planned = await ipad.$$eval('.day.today .chore-row .tt-text', (els) => els.map((e) => e.textContent));
    await ipad.locator('.day.today .chore-row .cb').first().click();
    await ipad.waitForTimeout(500);
    const choreDone = await ipad.locator('.day.today .chore-row.st-done').count();
    await ipad.locator('.tab-household').click();
    await ipad.waitForTimeout(900);
    const dueNow = await ipad.locator('.hh-table tbody tr', { hasText: 'Bad putzen' }).locator('td').nth(3).textContent();
    check('household: a chore on its page; "Haushaltsaufgaben" let go anywhere on the week goes into today and plans it under itself, ticked it is done today',
      hhRows === 1 && planned.join() === 'Bad putzen' && choreDone === 1 && dueNow === 'heute gemacht', { hhRows, planned, choreDone, dueNow });

    // a final spurt: what is ticked in its box stands in today as one line; folded out, a task can be moved to yesterday
    await ipad.locator('.tab-projects').click();
    await ipad.waitForTimeout(700);
    await ipad.locator('.sheet.front .new-line input').fill('Weihnachten');
    await ipad.keyboard.press('Enter');
    await ipad.waitForTimeout(300);
    await ipad.locator('.sheet.front .proj-row .cat-name', { hasText: 'Weihnachten' }).click();
    await ipad.waitForTimeout(900);
    for (const t of ['Karten schreiben', 'Baum holen', 'Pakete packen', 'Kerzen kaufen']) {
      await ipad.locator('.proj-add input').fill(t);
      await ipad.keyboard.press('Enter');
    }
    await ipad.locator('.rush-start').click();
    await ipad.locator('.rush-chip', { hasText: '3 Tage' }).click();
    await ipad.locator('.tab-planner').click();
    await ipad.waitForTimeout(900);
    for (let i = 0; i < 3; i++) {
      await ipad.locator('.rush-row.now .cb').click();
      await ipad.waitForTimeout(1900);
    }
    await putAwayAwards(ipad);
    const dayNow = ipad.locator('.day.today');
    const rushLine = await dayNow.locator('.rush-done').textContent();
    const hidden = await dayNow.locator('.dtask', { hasText: 'Baum holen' }).count();
    if (process.env.SHOTS) await ipad.screenshot({ path: path.join(process.env.SHOTS, 'rush-closed.png') });
    await dayNow.locator('.rush-done').click();
    await ipad.waitForTimeout(300);
    if (process.env.SHOTS) await ipad.screenshot({ path: path.join(process.env.SHOTS, 'rush-open.png') });
    await dayNow.locator('.dtask-text', { hasText: 'Baum holen' }).click();
    await ipad.locator('.note-done-day .link').click();
    await ipad.waitForTimeout(300);
    if (process.env.SHOTS) await ipad.screenshot({ path: path.join(process.env.SHOTS, 'done-day.png') });
    await ipad.locator('.note-when .chip', { hasText: 'gestern' }).click();
    await ipad.waitForTimeout(400);
    const after = await dayNow.locator('.rush-done').textContent();
    const still = await dayNow.locator('.dtask', { hasText: 'Baum holen' }).count();
    check('a final spurt: what is ticked stands in today as one line, folded out on a tap; there "erledigt" moves to yesterday',
      /Weihnachten\s*· 3 erledigt/.test(rushLine) && hidden === 0 && /2 erledigt/.test(after) && still === 0, { rushLine, hidden, after, still });

    // without a connection: the page opens from what it stored, already at its second start, and
    // after an update as the new version
    const stored = (page) => page.evaluate(async () => {
      const kept = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const r of await cache.keys()) kept.push(r.url.replace(location.origin, ''));
      }
      return kept;
    });
    const until = async (page, isSo) => {
      for (let i = 0; i < 60; i++) {
        const kept = await stored(page);
        if (isSo(kept)) return kept;
        await page.waitForTimeout(250);
      }
      return stored(page);
    };
    const script = fs.readdirSync(path.join(app, 'assets')).find((f) => fs.readFileSync(path.join(app, 'index.html'), 'utf8').includes(f) && f.endsWith('.js'));
    const train = await device(browser, 'train');
    const first = await until(train, (kept) => kept.includes('/bullet/'));
    check('after the very first start the page is stored with its script, styles and fonts',
      first.includes('/bullet/') && first.includes(`/bullet/assets/${script}`) && first.some((f) => f.endsWith('.css')) && first.filter((f) => f.endsWith('.woff2')).length > 5, first.length);
    await train.waitForTimeout(1500);
    server.kill();
    await train.waitForTimeout(500);
    await train.reload();
    await train.waitForSelector('.sheet.front .row', { timeout: 15000 });
    check('without a server it opens all the same, with the journal', (await train.locator('.sheet.front .row', { hasText: 'Steuer' }).count()) === 1);

    // a new version of the page; what an earlier helper had stored after a sign-in was an old page
    const page2 = fs.readFileSync(path.join(app, 'index.html'), 'utf8');
    const script2 = script.replace(/-[\w-]{8}\.js$/, '-N3uN3u01.js');
    fs.copyFileSync(path.join(app, 'assets', script), path.join(app, 'assets', script2));
    fs.writeFileSync(path.join(app, 'index.html'), page2.replace(script, script2).replace('<title>', '<title>Neu: '));
    await train.evaluate(async () => {
      const cache = await caches.open((await caches.keys())[0]);
      await cache.put('./?anmeldung=ok', new Response('<title>alt</title>', { headers: { 'Content-Type': 'text/html' } }));
    });
    server = startServer();
    await train.waitForTimeout(600);
    await train.goto(`${base}?anmeldung=ok`);
    await train.waitForSelector('.sheet.front .row');
    const second = await until(train, (kept) => kept.includes(`/bullet/assets/${script2}`) && !kept.includes(`/bullet/assets/${script}`));
    check('a new version takes the place of the old one', second.includes(`/bullet/assets/${script2}`) && !second.includes(`/bullet/assets/${script}`) && second.filter((f) => /^\/bullet\/($|\?|index)/.test(f)).join() === '/bullet/',
      second.filter((f) => !f.endsWith('.woff2')));
    server.kill();
    // (a web space in trouble, as it answers then)
    const trouble = require('http').createServer((req, res) => { res.writeHead(503, { 'Content-Type': 'text/html' }); res.end('<h1>Wartung</h1>'); });
    await train.waitForTimeout(500);
    await new Promise((done) => trouble.listen(8793, '127.0.0.1', done));
    await train.goto(base);
    await train.waitForSelector('.sheet.front .row', { timeout: 15000 });
    check('with the web space in trouble the new version opens from the device', (await train.title()).startsWith('Neu: ') && (await train.locator('.login-btn').count()) === 0, await train.title());
    trouble.closeAllConnections();
    await new Promise((done) => trouble.close(done));
  } catch (err) {
    failed = true;
    console.log('✗', err.message);
    // what stood on the devices then
    for (const [i, ctx] of browser.contexts().entries()) {
      for (const page of ctx.pages()) await page.screenshot({ path: path.join(run, `failed-${i}.png`) }).catch(() => {});
    }
    console.log(`  (pictures of the devices: ${path.join(run, 'failed-*.png')})`);
  } finally {
    await browser.close();
    server.kill();
    process.exit(failed ? 1 : 0);
  }
})();
