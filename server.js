// Two doors to the same desk. 8080 is for visitors: read only, and only websites the owner made public.
// 3000 is the owner's: Fly.io lets only the organization's admins through to it, so there is no password here.
import http from 'node:http'; import { readFileSync } from 'node:fs';
import { Desk } from './src/desk.js'; import { FAMILY, LEAD } from './src/theme.js';
export function handler(desk, owner) {
  const files = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
  const acts = { '/api/meet': (b) => desk.meet(b.address ?? '', b.hint), '/api/morning': (b) => desk.morning(b.domain), '/api/answer': (b) => desk.answer(b.domain, b.id, b.answer, b.words), '/api/edit': (b) => desk.edit(b.domain, b) };
  return async (req, res) => {
    const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src https://fonts.gstatic.com; img-src 'self' data:" }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };
    try {
      const path = new URL(req.url, 'http://x').pathname;
      if (req.method === 'GET') { if (path === '/health') return send(200, { ok: true }); if (path === '/api/view') return send(200, { ...desk.view(owner), family: FAMILY, lead: LEAD }); const f = files[path]; return f ? send(200, readFileSync(new URL(`./public/${f[0]}`, import.meta.url)), f[1]) : send(404, { error: 'Nothing here.' }); }
      if (req.method !== 'POST' || !owner || !acts[path] && path !== '/api/everyone') return send(404, { error: 'Nothing here.' });
      if (!/^application\/json/.test(req.headers['content-type'] ?? '') || !['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site'])) return send(403, { error: 'Only from this page.' });
      let raw = ''; for await (const c of req) { raw += c; if (raw.length > 20_000) return send(413, { error: 'Too long.' }); }
      if (path === '/api/everyone') { if (desk.job) throw new Error('Auntie is busy.'); desk.everyone().catch(console.error); return send(200, { ok: true }); }
      acts[path](JSON.parse(raw || '{}')); send(200, { ok: true });
    } catch (e) { send(400, { error: e.message }); }
  };
}
const DOORS = { visitors: [8080, false], owner: [3000, true] };
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const desk = new Desk(); // two processes share the files, and only the owner's runs jobs
  for (const d of process.env.DOOR ? [process.env.DOOR] : Object.keys(DOORS)) { const [port, owner] = DOORS[d]; http.createServer(handler(desk, owner)).listen(port, '0.0.0.0', () => console.log(`Auntie's ${d} door is open on ${port}`)); }
}
