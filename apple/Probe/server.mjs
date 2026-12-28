// A stand-in for the web space, to try the native apps in the simulators of a Mac (which
// has no PHP): the built page under /bullet/ and as much of api.php and oauth.php as they
// need. All in memory, with a made-up journal; the sign-in lets anyone in.
//   npm run build && node apple/Probe/server.mjs [port]
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { journal } from './journal.mjs';

const PORT = Number(process.argv[2] ?? 8790);
const dist = join(dirname(fileURLToPath(import.meta.url)), '../../dist');
const PERSON = 'a1b2c3d4e5f60718293a4b5c';
const USER = { email: 'probe@example.com', name: 'Probe', google: false, admin: false };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };

const sessions = new Set();
const tickets = new Map();
const records = new Map();
let seq = 0;

/** The newer one wins, on a tie the larger text (as in public/lib/bullet.php). */
function take(r) {
  const { _seq, ...had } = records.get(r.id) ?? {};
  if (_seq && (r.updatedAt < had.updatedAt || (r.updatedAt === had.updatedAt && Buffer.compare(Buffer.from(JSON.stringify(r)), Buffer.from(JSON.stringify(had))) <= 0))) return;
  records.set(r.id, { ...r, _seq: ++seq });
}
const begin = () => { records.clear(); sessions.clear(); journal().forEach(take); };
begin();

const read = async (req) => { const parts = []; for await (const p of req) parts.push(p); return Buffer.concat(parts).toString('utf8'); };

async function api(req, res, url) {
  const answer = (status, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(body));
  };
  const body = req.method === 'POST' ? JSON.parse(await read(req)) : Object.fromEntries(url.searchParams);
  const session = /bullet_session=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
  const isIn = sessions.has(session);
  const who = /BulletWatch/.test(req.headers['user-agent'] ?? '') ? 'Uhr' : /CFNetwork/.test(req.headers['user-agent'] ?? '') ? 'App' : 'Seite';
  if (body.action === 'status') return answer(200, { ok: true, app: 'bullet', configured: true, user: isIn ? USER : null });
  if (body.action === 'redeem') {
    const proof = tickets.get(body.ticket);
    tickets.delete(body.ticket);
    if (proof !== createHash('sha256').update(String(body.secret ?? '')).digest('hex')) return answer(403, { ok: false, error: 'ticket' });
    const fresh = `${PERSON}.${randomBytes(32).toString('hex')}`;
    sessions.add(fresh);
    return answer(200, { ok: true, user: USER }, { 'Set-Cookie': `bullet_session=${fresh}; Path=/bullet/; Max-Age=34560000; HttpOnly; SameSite=Lax` });
  }
  // (for checks from outside: what lies here now)
  if (body.action === 'session') {
    const fresh = `${PERSON}.${randomBytes(32).toString('hex')}`;
    sessions.add(fresh);
    return answer(200, { ok: true, session: fresh });
  }
  if (body.action === 'look') return answer(200, { ok: true, seq, records: [...records.values()] });
  if (!isIn) return answer(401, { ok: false, error: 'login' });
  if (body.action === 'logout') { sessions.delete(session); return answer(200, { ok: true }); }
  if (body.action === 'inbox') return answer(200, { ok: true, key: null });
  if (body.action !== 'sync') return answer(409, { ok: false, error: 'not_here' });
  for (const r of body.changes) {
    take(r);
    console.log(`${who}: ${r.type} ${r.text ?? r.id}${r.doneAt ? ' ✓' : ''}${r.deleted ? ' ×' : ''}`);
  }
  answer(200, { ok: true, rejected: [], seq, changes: [...records.values()].filter((r) => r._seq > body.since).map(({ _seq, ...r }) => r) });
}

/** until then nothing here answers (?action=away&seconds=…: as if there were no network) */
let awayUntil = 0;

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const action = url.searchParams.get('action');
  if (action === 'away') {
    awayUntil = Date.now() + 1000 * Number(url.searchParams.get('seconds'));
    return res.end('{"ok":true}');
  }
  // the made-up journal anew, for the next device
  if (action === 'begin') { begin(); return res.end('{"ok":true}'); }
  if (Date.now() < awayUntil && action !== 'look') return req.socket.destroy();
  try {
    if (url.pathname === '/bullet/api.php') return await api(req, res, url);
    if (url.pathname === '/bullet/oauth.php') {
      const ticket = randomBytes(16).toString('hex');
      tickets.set(ticket, url.searchParams.get('app'));
      res.writeHead(302, { Location: `bullet-app://anmeldung?ticket=${ticket}` });
      return res.end();
    }
    if (!url.pathname.startsWith('/bullet/')) throw new Error('not there');
    const file = join(dist, normalize(decodeURIComponent(url.pathname.slice('/bullet/'.length)) || 'index.html'));
    if (!file.startsWith(dist)) throw new Error('not there');
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end();
  }
}).listen(PORT, () => console.log(`http://localhost:${PORT}/bullet/`));
