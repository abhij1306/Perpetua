// Two doors to the same desk. 8080 is for visitors: they read the websites the owner made public, and may ask about one website at the counter (src/walkin.js), which has small purses of its own.
// 3000 is the owner's: Fly.io lets only the organization's admins through to it, so there is no password here.
import http from 'node:http'; import { readFileSync, readdirSync } from 'node:fs';
import { Desk, words } from './src/desk.js'; import { WalkIns } from './src/walkin.js';
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', woff2: 'font/woff2' }, ROOT = new URL('./public/', import.meta.url), FILES = new Set(readdirSync(ROOT, { recursive: true }).map(String));
export function handler(desk, owner, walkins) {
  const acts = {
    meet: (b) => desk.meet(b.address ?? '', b.hint).id, ask: (b) => desk.ask(b.domain, b.text).id, review: (b) => desk.review(b.domain).id, check: (b) => desk.check(b.domain).id, stop: () => desk.stop(),
    act: (b) => { const r = desk.act(b.domain, b.id, b.what, b.words); return b.what === 'change' ? r.id : undefined; }, letter: (b) => { desk.letter(b.domain, b.id, b.status); }, settings: async (b) => { if (b.house) await desk.changeHouse(b.house); if (b.site) desk.change(b.domain, b.site); }, mark: (b) => { desk.mark(b.domain, b); },
    everyone: (b) => { desk.everyone(b?.by).catch(console.error); },
  };
  return async (req, res) => {
    const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type === 'font/woff2' ? type : `${type}; charset=utf-8`, 'cache-control': type === 'font/woff2' ? 'max-age=604800' : 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:" }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };
    try {
      const { pathname: path, searchParams: q } = new URL(req.url, 'http://x');
      if (req.method === 'GET') {
        if (path === '/health') return send(200, { ok: true });
        if (path === '/api/view') return send(200, { ...desk.view(owner), walkins: !!walkins }); if (path === '/api/words') return send(200, words);
        if (path === '/api/rounds' && owner) return send(200, { rounds: !!desk.rounds, result: desk.result });
        if (path === '/api/walkin' && walkins) return send(200, walkins.watch(q.get('id'), +q.get('since') || 0));
        if (path === '/api/open') return send(200, desk.open(owner, q.get('domain'))); if (path === '/api/run') return send(200, desk.watch(owner, q.get('domain'), q.get('id'), +q.get('since') || 0));
        const f = path === '/' ? 'index.html' : path.slice(1); return FILES.has(f) ? send(200, readFileSync(new URL(f, ROOT)), TYPES[f.split('.').pop()]) : send(404, { error: 'Nothing here.' });
      }
      const act = path.startsWith('/api/') && Object.hasOwn(acts, path.slice(5)) && acts[path.slice(5)]; const visit = req.method === 'POST' && path === '/api/walkin' && walkins; if (!visit && (req.method !== 'POST' || !owner || !act)) return send(404, { error: 'Nothing here.' });
      if (!/^application\/json/.test(req.headers['content-type'] ?? '') || !['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site'])) return send(403, { error: 'Only from this page.' });
      let raw = ''; for await (const c of req) { raw += c; if (raw.length > 40_000) return send(413, { error: 'Too long.' }); }
      if (visit) return send(200, { ok: true, run: walkins.start(JSON.parse(raw || '{}').address, String(req.headers['fly-client-ip'] ?? req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',')[0].trim()).id });
      const run = await act(JSON.parse(raw || '{}')); send(200, { ok: true, run });
    } catch (e) { send(400, { error: e.message }); }
  };
}
const DOORS = { visitors: [8080, false], owner: [3000, true] };
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const desk = new Desk(), doors = process.env.DOOR ? [process.env.DOOR] : Object.keys(DOORS); if (doors.includes('owner')) desk.tidy(); // two programs share the files, and only the owner's writes them
  for (const d of doors) { const [port, owner] = DOORS[d]; http.createServer(handler(desk, owner, owner ? null : new WalkIns({ root: desk.store.root, main: desk.budget }))).listen(+(process.env[`${d.toUpperCase()}_PORT`] || port), '0.0.0.0', () => console.log(`Perpetua's ${d} door is open`)); }
}
