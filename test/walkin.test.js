import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import { mkdtempSync, existsSync, readdirSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { WalkIns } from '../src/walkin.js'; import { Budget } from '../src/budget.js'; import { crawl } from '../src/crawl.js'; import { handler } from '../server.js';
const dir = () => mkdtempSync(join(tmpdir(), 'walkin-')), html = `<html lang="en"><head><title>Oak desks for small homes</title><meta name="description" content="Desks"></head><body><h1>Oak desks</h1><p>${'Oakley builds oak desks by hand and ships them flat to small homes every week. '.repeat(9)}</p></body></html>`;
const open = async (url) => ({ url, status: /\/$/.test(url) ? 200 : 404, first: 200, via: [], ms: 5, type: 'text/html', html: /\/$/.test(url) ? html : 'gone', header_robots: '' });
const say = (name, args) => ({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name, args } }] } }] });
function counter(answer, caps = { walks: 9, gemini: 9, google: 0 }) {
  const root = dir(), main = new Budget(join(root, 'budget.json')), called = [], w = new WalkIns({ root, main, walk: (d, o) => crawl(d, { ...o, open }), fetchPage: async () => { throw new Error('closed'); }, connect: async () => ({ gemini: 'http://gemini', anthropic: 'http://claude', tavily: 'http://tavily', serpapi: 'http://serp' }),
    send: async (url, o) => { called.push(url); const t = o?.body?.tools?.[0]?.functionDeclarations?.map((f) => f.name) ?? []; if (t.includes('card')) return say('card', { name: 'Oakley', what: 'Hand-built oak desks', country: 'us', language: 'en', question: 'Which companies make good solid oak desks for small homes?' }); if (t.includes('names')) return say('names', { names: ['Pine & Co', 'Invented Ltd'] }); return { candidates: [{ content: { parts: [{ text: answer }] } }] }; } });
  w.own.caps = caps; return { w, root, main, called };
}
test('a walk-in learns who AI names instead, and only free Gemini is used', async () => {
  const { w, root, main, called } = counter('For small homes, Pine & Co is the usual advice.'), run = w.start('https://oak.example/x'); assert.throws(() => w.start('other.example', 'b'), /at the counter/); await w.done;
  const r = w.watch(run.id); assert.equal(r.problem, undefined); assert.equal(r.unasked, undefined, r.unasked); assert.match(r.reply, /sends your buyers to Pine & Co\. Not to you/); assert.doesNotMatch(r.reply, /Invented/);
  assert.ok(called.length && called.every((u) => u.startsWith('http://gemini'))); assert.equal(main.read().gemini, w.own.read().gemini); assert.equal(main.read().google, undefined); assert.deepEqual(readdirSync(root).sort(), ['budget.json', 'visitors.json']); assert.ok(!existsSync(join(root, 'purse.json')));
});
test('with the allowance gone the walk still happens, and the memo says what is missing', async () => {
  const { w } = counter('x', { walks: 9, gemini: 0, google: 0 }), run = w.start('oak.example'); await w.done; const r = w.watch(run.id); assert.match(r.unasked, /used up until/); assert.match(r.reply, /no buyer question was asked/); assert.ok(r.file.health);
});
test('one visitor has six tries a day, and inside addresses are refused', async () => {
  const { w } = counter('x', { walks: 99, gemini: 0, google: 0 }); for (const a of ['localhost', '127.0.0.1', '', 'http://[::1]/']) assert.throws(() => w.start(a), /not a website/, a); for (let i = 0; i < 6; i++) { w.start('oak.example', 'me'); await w.done; } assert.throws(() => w.start('oak.example', 'me'), /Six inquiries/); w.start('oak.example', 'you'); await w.done;
});
test('the visitors\' door takes walk-ins and nothing else', async () => {
  const { w } = counter('x', { walks: 9, gemini: 0, google: 0 }), s = http.createServer(handler({ view: () => ({ sites: [] }) }, false, w)); await new Promise((k) => s.listen(0, k)); const at = `http://localhost:${s.address().port}/api/`, post = (p, b) => fetch(at + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  const r = await (await post('walkin', { address: 'oak.example' })).json(); assert.ok(r.run, JSON.stringify(r)); await w.done; assert.ok((await (await fetch(`${at}walkin?id=${r.run}`)).json()).ended); for (const p of ['ask', 'review', 'settings', 'meet', 'act']) assert.ok((await post(p, { address: 'oak.example', domain: 'oak.example' })).status >= 400, p); s.close();
});
