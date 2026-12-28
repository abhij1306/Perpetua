import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import { createHash } from 'node:crypto'; import { mkdtempSync, readdirSync, readFileSync, writeFileSync, utimesSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { WalkIns } from '../src/walkin.js'; import { Budget } from '../src/budget.js'; import { handler } from '../server.js';
/** A stand-in for WorkOS: it checks the proof, and counts who may do what. */
function workos() {
  const users = new Map(), codes = new Map(), calls = []; let down = false; return { users, codes, calls, set down(x) { down = x; },
    code(id, email, way) { const c = `code-${codes.size}`; codes.set(c, { id, challenge: way.searchParams.get('code_challenge') }); if (!users.has(id)) users.set(id, { id, email, metadata: {} }); return c; },
    async web(url, o) {
      const body = o.body ? JSON.parse(o.body) : {}, path = new URL(url).pathname.replace(/^\/user_management\//, ''), json = (x, status = 200) => new Response(x === null ? null : JSON.stringify(x), { status }); calls.push(`${o.method} ${url}`); if (down) return json({}, 503);
      if (path === 'authenticate') { assert.equal(body.client_secret, undefined); const c = codes.get(body.code); codes.delete(body.code); if (!c || createHash('sha256').update(body.code_verifier).digest('base64url') !== c.challenge) return json({}, 400); return json({ user: { id: c.id, email: users.get(c.id).email }, access_token: `x.${Buffer.from(JSON.stringify({ sid: 'session_1' })).toString('base64url')}.y` }); }
      assert.ok(url.startsWith('http://gateway/')); if (path === 'sessions/revoke') return json({}); const id = path.split('/')[1]; if (!users.has(id)) return json({}, 404); if (o.method === 'DELETE') { users.delete(id); return new Response(null, { status: 202 }); } if (o.method === 'PUT') Object.assign(users.get(id).metadata, body.metadata); return json(users.get(id));
    } };
}
async function page(set = true) {
  const root = mkdtempSync(join(tmpdir(), 'signin-')), kept = [], w = new WalkIns({ root, main: new Budget(join(root, 'budget.json')), connect: async () => ({ workos: 'http://gateway' }) }), W = workos(); w.door.web = (u, o) => W.web(u, o); w.regulars.memory = async () => ({ save: async (s, n) => { kept.push(...n.map((x) => ({ s, ...x }))); }, forget: async (s) => { for (let i = kept.length; i--;) if (kept[i].s === s) kept.splice(i, 1); }, find: async () => [] });
  const s = http.createServer(handler({ view: () => ({ sites: [] }) }, false, w)); await new Promise((k) => s.listen(0, k)); s.unref(); const at = `http://localhost:${s.address().port}`; if (set) writeFileSync(join(root, 'sign-in.json'), JSON.stringify({ client: 'client_1', home: at }));
  const device = () => { const jar = new Map(), eat = (r) => { for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'), i = kv.indexOf('='); assert.match(c, /^__Host-.*HttpOnly; Secure; SameSite=Lax$/); kv.slice(i + 1) ? jar.set(kv.slice(0, i), kv.slice(i + 1)) : jar.delete(kv.slice(0, i)); } return r; }, cookie = () => [...jar].map((x) => x.join('=')).join('; ');
    return { jar, get: async (p) => eat(await fetch(at + p, { redirect: 'manual', headers: { cookie: cookie() } })), post: async (p, b = {}) => (eat(await fetch(`${at}/api/${p}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookie() }, body: JSON.stringify(b) }))).json(), async enter(id, email) { const way = new URL((await this.get('/signin')).headers.get('location')); return this.get(`/callback?code=${W.code(id, email, way)}&state=${way.searchParams.get('state')}`); } }; };
  return { root, w, W, kept, at, device, files: () => { try { return readdirSync(join(root, 'regulars')); } catch { return []; } } };
}
const T = 'k'.repeat(43), site = (run, on, words) => ({ name: 'Oakley', question: 'Q', visits: [{ run, on, heard: [], problems: [], pages: 1 }], advice: [{ on, page: '/', words }], talk: [{ run, on, mine: true, text: 'Which oak?' }, { run, on, text: 'Red oak.' }] });
test('without a WorkOS client there is no door, and the rest is as before', async () => {
  const p = await page(false), d = p.device(); assert.equal((await (await d.get('/api/view')).json()).walkins.door, false); assert.equal((await d.get('/signin')).headers.get('location'), '/?sign=no'); p.w.regulars.put(T, { since: '2026-01-01', sites: {} }); assert.deepEqual(await d.post('regular', { token: T }), { kept: { since: '2026-01-01', sites: {} } });
});
test('signing in brings this browser\'s notes along, and another device finds them', async () => {
  const p = await page(), a = p.device(), b = p.device(); p.w.regulars.put(T, { since: '2026-01-01', sites: { 'oak.example': site('r1', '2026-01-01', 'First words') } });
  assert.equal((await a.enter('user_1', 'ann@example.com')).headers.get('location'), '/'); const came = await a.post('bring', { token: T }); assert.equal(came.me, 'ann@example.com'); assert.equal(p.w.regulars.open(T), null); assert.deepEqual(p.kept.map((k) => k.id), ['r1-0']); assert.equal(p.files().length, 1);
  await b.enter('user_1', 'ann@example.com'); const there = await b.post('regular'); assert.equal(there.kept.sites['oak.example'].advice[0].words, 'First words'); assert.doesNotMatch(JSON.stringify(there), new RegExp(p.W.users.get('user_1').metadata.notes_key));
  const U = 'u'.repeat(43); p.w.regulars.put(U, { since: '2025-12-01', sites: { 'oak.example': site('r2', '2026-02-01', 'Later words'), 'elm.example': site('r3', '2026-02-02', 'Elm') } }); const both = (await b.post('bring', { token: U })).kept; assert.deepEqual(both.sites['oak.example'].visits.map((v) => v.run), ['r1', 'r2']); assert.equal(both.since, '2025-12-01'); assert.ok(both.sites['elm.example']);
  for (const f of [...readdirSync(join(p.root, 'signed-in')).map((x) => `signed-in/${x}`), `regulars/${p.files()[0]}`, 'signed-in-owners.json']) assert.doesNotMatch(readFileSync(join(p.root, f), 'utf8'), /ann@|oak/);
  assert.equal((await p.device().post('regular')).kept, null);
});
test('Forget me erases the notes, the account and every device\'s sign-in, and tries again when WorkOS is out', async () => {
  const p = await page(), a = p.device(), b = p.device(); await a.enter('user_1', 'ann@example.com'); await b.enter('user_1', 'ann@example.com'); await a.enter('user_1', 'ann@example.com'); p.W.down = true; assert.equal((await a.post('forget')).all, false); assert.equal(p.files().length, 0); assert.equal((await b.post('regular')).me, undefined); assert.equal(a.jar.size, 0); assert.ok(p.W.users.has('user_1'));
  p.W.down = false; assert.equal(await p.w.regulars.settle(), true); assert.equal(p.W.users.size, 0); assert.deepEqual(readdirSync(join(p.root, 'signed-in')), []); assert.deepEqual(p.w.door.map(), {});
});
test('coming back before the old notes are erased starts afresh and loses nothing new', async () => {
  const p = await page(), a = p.device(); await a.enter('user_1', 'ann@example.com'); const old = p.W.users.get('user_1').metadata.notes_key; p.W.down = true; await a.post('forget'); p.W.down = false; await a.enter('user_1', 'ann@example.com'); assert.notEqual(p.W.users.get('user_1').metadata.notes_key, old); await p.w.regulars.settle(); assert.ok(p.W.users.has('user_1')); assert.equal((await a.post('regular')).me, 'ann@example.com');
});
test('signing out leaves the notes, and sixty quiet days end the sign-in', async () => {
  const p = await page(), a = p.device(); await a.enter('user_1', 'ann@example.com'); await a.post('signout'); assert.equal((await a.post('regular')).me, undefined); assert.equal(p.files().length, 1); assert.ok(p.W.calls.some((c) => c.endsWith('sessions/revoke'))); await a.enter('user_1', 'ann@example.com'); const f = join(p.root, 'signed-in', readdirSync(join(p.root, 'signed-in'))[0]), then = new Date(Date.now() - 61 * 864e5); utimesSync(f, then, then); assert.equal((await a.post('regular')).me, undefined);
});
test('a sign-in somebody else started, a made-up cookie and a strange answer get nobody in', async () => {
  const p = await page(), a = p.device(), b = p.device(), way = new URL((await a.get('/signin')).headers.get('location')), code = p.W.code('user_1', 'ann@example.com', way); assert.equal((await b.get(`/callback?code=${code}&state=${way.searchParams.get('state')}`)).headers.get('location'), '/?sign=no'); await b.get('/signin'); assert.equal((await b.get(`/callback?code=${code}&state=${way.searchParams.get('state')}`)).headers.get('location'), '/?sign=no');
  assert.equal((await a.get('/callback?error=access_denied')).headers.get('location'), '/?sign=no'); b.jar.set('__Host-in', `${'a'.repeat(24)}.${'b'.repeat(43)}`); assert.equal((await b.post('regular')).me, undefined); b.jar.set('__Host-in', '../../x'); assert.equal((await b.post('regular')).me, undefined); assert.match((await b.post('bring', { token: T })).error, /not signed in/);
});
