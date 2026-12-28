// Two doors to the same desk. 8080 is for visitors: they read the examples in data/shown, and may ask about one website at the counter (src/walkin.js), which has small purses of its own.
// 3000 is the owner's: Fly.io lets only the organization's admins through to it, so there is no password here.
import http from 'node:http'; import { gzip } from 'node:zlib'; import { createHash } from 'node:crypto'; import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path'; import { Desk, words } from './src/desk.js'; import { WalkIns } from './src/walkin.js';
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', woff2: 'font/woff2' }, ROOT = new URL('./public/', import.meta.url), FILES = new Set(readdirSync(ROOT, { recursive: true }).map(String));
/** The page's own files are read and packed once. Their mark changes with a deploy, so a browser asks again but rarely downloads again. */
const PACKED = new Map(), packed = async (f) => { if (!PACKED.has(f)) { const raw = readFileSync(new URL(f, ROOT)); PACKED.set(f, { raw, small: /woff2$/.test(f) ? null : await zip(raw), mark: `"${createHash('sha1').update(raw).digest('hex').slice(0, 16)}"` }); } return PACKED.get(f); }, zip = (b) => new Promise((ok, no) => gzip(b, (e, x) => (e ? no(e) : ok(x))));
export function handler(desk, owner, walkins) {
  const acts = {
    meet: (b) => desk.meet(b.address ?? '', b.hint).id, ask: (b) => desk.ask(b.domain, b.text).id, review: (b) => desk.review(b.domain).id, check: (b) => desk.check(b.domain).id, listen: (b) => desk.listen(b.domain).id, learn: (b) => desk.learn(b.domain, b.area).id, unlearn: (b) => { desk.undo(b.id); }, verify: (b) => desk.verify(b.domain, b.id), agree: async (b) => { await desk.agree(b.domain, b.run, b.n, !!b.yes); }, take: (b) => desk.take(b.domain, b.n), drop: (b) => { desk.drop(b.domain, b.n); }, stop: () => desk.stop(),
    act: (b) => { const r = desk.act(b.domain, b.id, b.what, b.words); return b.what === 'change' ? r.id : undefined; }, letter: (b) => { desk.letter(b.domain, b.id, b.status); }, settings: async (b) => { if (b.house) await desk.changeHouse(b.house); if (b.site) desk.change(b.domain, b.site); }, mark: (b) => { desk.mark(b.domain, b); },
    everyone: (b) => { desk.everyone(b?.by).catch(console.error); },
  };
  return async (req, res) => {
    const small = /\bgzip\b/.test(req.headers['accept-encoding'] ?? ''), send = async (code, body, type = 'application/json', file) => {
      let out = type === 'application/json' ? JSON.stringify(body) : body, how = {}; if (file) { how = { etag: file.mark }; if (req.headers['if-none-match'] === file.mark) code = 304; if (small && file.small) { out = file.small; how['content-encoding'] = 'gzip'; } } else if (small && out.length > 1400) { out = await zip(out); how['content-encoding'] = 'gzip'; }
      res.writeHead(code, { ...how, vary: 'accept-encoding', 'content-type': type === 'font/woff2' ? type : `${type}; charset=utf-8`, 'cache-control': type === 'font/woff2' ? 'max-age=604800' : file ? 'no-cache' : 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:" }); res.end(code === 304 ? undefined : out); };
    try {
      const { pathname: path, searchParams: q } = new URL(req.url, 'http://x');
      if (req.method === 'GET') {
        if (path === '/health') return send(200, { ok: true });
        if (path === '/api/view') return send(200, { ...desk.view(owner), walkins: walkins ? walkins.state() : false, learned: (walkins ?? desk).method.shown() }); if (path === '/api/words') return send(200, words);
        if (path === '/api/rounds' && owner) return send(200, { rounds: !!desk.rounds, result: desk.result });
        if (path === '/api/walkin' && walkins) return send(200, walkins.watch(q.get('id'), +q.get('since') || 0));
        if (path === '/api/open') return send(200, desk.open(owner, q.get('domain'))); if (path === '/api/run') return send(200, desk.watch(owner, q.get('domain'), q.get('id'), +q.get('since') || 0));
        const f = path === '/' ? 'index.html' : path.slice(1); if (FILES.has(f)) { const file = await packed(f); return send(200, file.raw, TYPES[f.split('.').pop()], file); } return send(404, { error: 'Nothing here.' });
      }
      const act = path.startsWith('/api/') && Object.hasOwn(acts, path.slice(5)) && acts[path.slice(5)]; const visit = req.method === 'POST' && ['/api/walkin', '/api/walkask', '/api/remember', '/api/regular', '/api/used', '/api/forget'].includes(path) && walkins; if (!visit && (req.method !== 'POST' || !owner || !act)) return send(404, { error: 'Nothing here.' });
      if (!/^application\/json/.test(req.headers['content-type'] ?? '') || !['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site'])) return send(403, { error: 'Only from this page.' });
      let raw = ''; for await (const c of req) { raw += c; if (raw.length > 40_000) return send(413, { error: 'Too long.' }); }
      if (visit && path === '/api/walkask') { const b = JSON.parse(raw || '{}'); return send(200, { ok: true, ...await walkins.talk(b.id, b.text) }); }
      if (visit && path === '/api/remember') { const b = JSON.parse(raw || '{}'); return send(200, await walkins.remember(b.id, b.token)); }
      if (visit && path === '/api/regular') return send(200, { kept: walkins.regulars.open(JSON.parse(raw || '{}').token) });
      if (visit && path === '/api/used') { const b = JSON.parse(raw || '{}'); return send(200, { kept: walkins.regulars.used(b.token, b.domain, b.n, b.yes) }); }
      if (visit && path === '/api/forget') return send(200, { ok: true, ...await walkins.regulars.forget(JSON.parse(raw || '{}').token) });
      if (visit) { const b = JSON.parse(raw || '{}'); return send(200, { ok: true, run: walkins.start(b.address, String(req.headers['fly-client-ip'] ?? String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',').at(-1)).trim(), { ask: b.ask, token: b.token }).id }); }
      const run = await act(JSON.parse(raw || '{}')); send(200, { ok: true, ...(run && typeof run === 'object' ? run : { run }) });
    } catch (e) { send(400, { error: e.message }); }
  };
}
const DOORS = { visitors: [8080, false], owner: [3000, true] };
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const desk = new Desk(), home = desk.store.root, doors = process.env.DOOR ? [process.env.DOOR] : Object.keys(DOORS); if (doors.includes('owner')) desk.tidy(); // two programs share the files, and only the owner's writes them
  for (const d of doors) {
    const [port, owner] = DOORS[d], here = owner ? desk : new Desk({ root: join(home, 'shown') }); // strangers get a desk of their own that holds only the examples, so the owner's files are out of reach
    const server = http.createServer({ requestTimeout: 15_000, headersTimeout: 10_000, maxHeaderSize: 16_384 }, handler(here, owner, owner ? null : new WalkIns({ root: home, main: desk.budget }))); server.maxConnections = 300;
    server.listen(+(process.env[`${d.toUpperCase()}_PORT`] || port), '0.0.0.0', () => console.log(`Perpetua's ${d} door is open`));
  }
}
