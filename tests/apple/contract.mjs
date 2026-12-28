// The Swift sync of the native apps against the real PHP server: starts the server
// with an empty journal, lets a "page" write something, runs the Swift test with a
// session of its own, and looks at what arrived. Needs PHP and Swift.
//   node tests/apple/contract.mjs [path to swift]
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const run = join(here, '.run');
const app = join(run, 'bullet');
const PORT = 8795;
const base = `http://127.0.0.1:${PORT}/bullet/`;

rmSync(run, { recursive: true, force: true });
mkdirSync(app, { recursive: true });
cpSync(join(here, '../../public'), app, { recursive: true });
writeFileSync(join(app, 'bullet-config.php'), "<?php return ['test_mode' => true, 'allowed_emails' => 'test@example.com'];");
const php = spawn('php', ['-d', 'opcache.enable=0', '-S', `127.0.0.1:${PORT}`, '-t', run], { stdio: 'ignore' });

let cookie = '';
async function api(action, body = {}) {
  const res = await fetch(`${base}api.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Bullet': '1', Cookie: cookie },
    body: JSON.stringify({ action, ...body }),
  });
  cookie = res.headers.getSetCookie()[0]?.split(';')[0] ?? cookie;
  return res.json();
}

let status = 1;
try {
  for (let i = 0; i < 50; i++) {
    try { await fetch(`${base}api.php`); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  assert.equal((await api('testlogin')).ok, true);
  const task = (id, text, more = {}) => ({
    id, type: 'task', updatedAt: 1_790_000_000_000, text, categoryId: null, important: false, deadline: null, createdAt: 1_790_000_000_000, doneAt: null, doneDay: null, ...more,
  });
  const page = task('seite1', 'Von der Seite', { rank: 2.5, spaeter: [1, 'ä', null] });
  const thought = { id: 'gedanke1', type: 'thought', updatedAt: 5, projectId: 'p', text: 'nur auf der Seite', x: 0, y: 0, style: 'plain', createdAt: 5 };
  assert.equal((await api('sync', { since: 0, changes: [page, task('seite2', 'Grüße „an alle“ 🙂'), thought] })).ok, true);

  const swift = process.argv[2] ?? 'swift';
  const args = ['test', '--package-path', join(here, '../../apple/BulletCore'), '--filter', 'realServer'];
  if (process.env.SWIFT_SCRATCH) args.push('--scratch-path', process.env.SWIFT_SCRATCH);
  const test = spawnSync(swift, args, {
    env: { ...process.env, NO_COLOR: '1', BULLET_ADDRESS: base, BULLET_SESSION: cookie.split('=')[1], BULLET_RECORD: JSON.stringify(page) },
    encoding: 'utf8',
  });
  console.log(`${test.stdout}${test.stderr}`.split('\n').filter((l) => /✔|✘|↳|error/.test(l)).join('\n'));
  assert.equal(test.status, 0);

  // and so the page sees it
  const { changes } = await api('sync', { since: 0, changes: [] });
  const by = Object.fromEntries(changes.map((r) => [r.id, r]));
  assert.equal(by.seite1.doneDay, '2026-12-28');
  assert.deepEqual(by.seite1.spaeter, [1, 'ä', null]);
  assert.equal(by.gedanke1.text, 'nur auf der Seite');
  const wrist = changes.find((r) => r.text === 'Von der Uhr');
  assert.equal(wrist.important, true);
  assert.ok(changes.some((r) => r.type === 'entry' && r.taskId === wrist.id && r.day === '2026-12-28'));
  console.log('✓ page, phone and watch agree');
  status = 0;
} finally {
  php.kill();
  rmSync(run, { recursive: true, force: true });
}
process.exit(status);
