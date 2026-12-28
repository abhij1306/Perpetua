import { cited, missingFrom } from '../src/cited.js';
import test from 'node:test'; import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { allowed, checkAccess } from '../src/access.js'; import { publicUrl, textFrom, Web, sameSite } from '../src/web.js'; import { again, names, score, Ears, tally } from '../src/listen.js';
import { compare } from '../src/tally.js'; import { Budget, resets } from '../src/budget.js'; import { Mind } from '../src/mind.js'; import { checkQuestions, needProof } from '../src/experts.js'; import { Store } from '../src/store.js';
const dir = () => mkdtempSync(join(tmpdir(), 'perpetua-'));
const site = { name: 'Oak & Pine', aliases: [], domain: 'oakpine.example', competitors: ['Birchly', 'Elm'] };

test('robots.txt: own group first, longest rule wins', () => {
  const r = 'User-agent: *\nDisallow: /private\nAllow: /private/ok\n\nUser-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /\n';
  assert.equal(allowed(r, 'Bingbot', '/a'), true); assert.equal(allowed(r, 'Bingbot', '/private/x'), false); assert.equal(allowed(r, 'Bingbot', '/private/ok'), true);
  assert.equal(allowed(r, 'GPTBot', '/a'), false); assert.equal(allowed(r, 'claudebot', '/'), false); assert.equal(allowed('', 'GPTBot', '/'), true);
  assert.equal(allowed('User-agent: *\nDisallow: /*.pdf$', 'Bingbot', '/a.pdf'), false); assert.equal(allowed('User-agent: *\nDisallow: /*.pdf$', 'Bingbot', '/a.pdfx'), true);
});
test('page check reads headings, markup and words', async () => {
  const open = async (u) => (u.endsWith('robots.txt') ? { url: u, status: 404, html: '', type: '' } : { url: u, status: 200, type: 'text/html', html: '<title>Desks</title><h1>Oak <b>desks</b></h1><script type="application/ld+json">{"@type":"Product","dateModified":"2026-12-01"}</script><p>Three desks</p>' });
  const r = await checkAccess('https://oakpine.example/desks', open);
  assert.equal(r.title, 'Desks'); assert.deepEqual(r.headings, ['H1 Oak desks']); assert.deepEqual(r.markup_types, ['Product']); assert.deepEqual(r.dates, ['2026-12-01']); assert.ok(r.crawlers.every((c) => c.allowed));
});
test('agents cannot open addresses inside the Sprite or a private network', async () => {
  const find = async () => [{ address: '10.0.0.5' }];
  for (const u of ['http://sprite.internal/v1', 'http://localhost:3000', 'http://127.0.0.1', 'http://169.254.169.254/', 'http://[::1]/', 'file:///etc/passwd', 'http://user@site.com', 'https://site.com:8080']) await assert.rejects(publicUrl(u, find), undefined, u);
  await assert.rejects(publicUrl('https://sneaky.example', find)); assert.equal((await publicUrl('site.com', async () => [{ address: '93.184.216.34' }])).href, 'https://site.com/');
});
test('a quote must really be on the page it names', () => {
  const web = new Web({}); web.keep('https://a.example/x', textFrom('<p>Ships in <b>two</b> days &amp; returns are free.</p>'));
  assert.ok(web.saw('https://a.example/x', 'ships in two days & returns are free')); assert.ok(!web.saw('https://a.example/x', 'ships in one day')); assert.ok(!web.saw('https://b.example', 'ships in two days'));
  assert.throws(() => needProof(web, [{ url: 'https://a.example/x', quote: 'free forever for everyone' }]), /Not found/);
});
test('scoring an answer: whole names, order and own citation', () => {
  const s = score({ text: 'Try Birchly first. Elmwood is fine. Then Oak & Pine.', sources: ['https://www.oakpine.example/desks', 'https://blog.example/top'] }, site);
  assert.deepEqual([s.named, s.named_before_competitors, s.cited, s.competitors], [true, false, true, ['Birchly']]); assert.ok(!sameSite('https://notoakpine.example', 'oakpine.example'));
});
test('one company, however an answer spells it', () => {
  const who = { ...site, competitors: ['Acme AI', 'Monday.com'] }, heard = (text) => score({ text, sources: [] }, who).competitors;
  for (const t of ['Acme AI', 'Acme.AI', 'AcmeAI', 'acme-ai']) assert.deepEqual(heard(`Try ${t}, it is fine.`), ['Acme AI'], t);
  assert.deepEqual(heard('Acme aims high on Monday. Come back later.'), []); assert.equal(names('anything', '...'), false);
  assert.ok(!names('This is a profound change.', 'Profound') && names('Try Profound first.', 'Profound') && names('try birchly', 'birchly'));
  const old = { measured: true, answer: 'Acme.AI or Zed', sources: [], competitors: [], strangers: ['Acme.AI', 'Zed'] }; const now = again(old, who); assert.deepEqual([now.competitors, now.strangers], [['Acme AI'], ['Zed']]); assert.equal(again({ measured: false }, who).competitors, undefined);
});
test('a failed question is not measured, and never counts as not named', async () => {
  const ears = new Ears({ mind: { gemini: 'x', ask: async (_, q) => { if (q === 'b') throw new Error('busy'); return { model: 'm', text: 'Oak & Pine' }; } } });
  const r = await ears.round(site, [{ id: 'q1', text: 'a' }, { id: 'q2', text: 'b' }]); assert.deepEqual(r.map((x) => x.measured).sort(), [false, true]); assert.deepEqual(tally(r)['gemini memory'], { asked: 1, named: 1, cited: 0, competitors: {} });
});
test('results are judged fairly', () => {
  const day = (date, t, o) => ({ date, readings: [{ question: 'q1', engine: 'google', measured: true, named: t }, { question: 'q2', engine: 'google', measured: true, named: o }] }), fix = { id: 'f', title: 'x', live_on: '2026-01-03', questions: ['q1'] };
  const h = (t, o) => [day('2026-01-01', false, false), day('2026-01-02', false, false), day('2026-01-03', false, false), day('2026-01-08', t, o), day('2026-01-09', t, o), day('2026-01-10', t, o)];
  assert.equal(compare(fix, h(true, false), '2026-01-05').verdict, 'too early'); assert.equal(compare(fix, h(true, false), '2026-01-10').verdict, 'moved up'); assert.equal(compare(fix, h(true, true), '2026-01-10').verdict, 'unclear');
  assert.equal(compare(fix, h(false, false), '2026-01-10').verdict, 'no change yet'); assert.equal(compare(fix, h(false, false), '2026-02-10').verdict, 'no change'); assert.equal(compare(fix, h(true, false).slice(2), '2026-01-10').verdict, 'not enough readings');
});
test('daily caps hold and reset', () => { let d = '1'; const b = new Budget(join(dir(), 'b.json'), { caps: { google: 1 }, today: () => d }); b.spend('google'); assert.throws(() => b.spend('google'), { code: 'spent' }); d = '2'; b.spend('google'); });
test('an agent keeps working until its result passes', async () => {
  const say = (name, args) => ({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name, args } }] } }] }), replies = [say('look', { a: 1 }), say('done', { ok: false }), say('done', { ok: true })], sent = [];
  const mind = new Mind({ gemini: 'http://x', budget: { spend() {}, left: () => 9 }, send: async (_, { body }) => { sent.push(structuredClone(body)); return replies.shift(); } });
  const r = await mind.work({ role: 'r', task: 't', tools: [{ name: 'look', description: '', parameters: { type: 'object', properties: {} }, run: () => 'seen' }], finish: { name: 'done', description: '', parameters: { type: 'object', properties: {} }, run: (a) => { if (!a.ok) throw new Error('not good enough'); return 'finished'; } } });
  assert.equal(r, 'finished'); assert.match(JSON.stringify(sent[2].contents.at(-1)), /not good enough/);
});
test('a used-up model hands over to the next', async () => {
  const used = [], mind = new Mind({ gemini: 'http://x', budget: { spend() {} }, send: async (u) => { used.push(/models\/([^:]+)/.exec(u)[1]); if (used.length === 1) throw Object.assign(new Error('GenerateRequestsPerDay'), { status: 429 }); return { candidates: [{ content: { parts: [{ text: 'hi' }] } }] }; } });
  assert.equal((await mind.ask('gemini', 'q')).model, used[1]); assert.equal(new Set(used).size, 2);
});
test('tracked questions are fair', () => {
  const ok = ['Which oak desks fit a very small flat?', 'Who sells solid wood desks under $500?', 'Best standing desk for tall people working at home?', 'Where can I buy a repairable writing desk?', 'Which desk makers offer free returns on large orders?'].map((text) => ({ text }));
  assert.equal(checkQuestions(ok, site).length, 5); assert.throws(() => checkQuestions([{ text: 'Is Birchly better than other desk makers?' }, ...ok.slice(1)], site), /names a brand/); assert.throws(() => checkQuestions([{ text: 'How do I clean my wooden desk at home?' }, ...ok.slice(1)], site), /advice/);
});
test('each website has its own folder, and odd names are refused', () => { const s = new Store(dir()); s.write('a.example', 'site.json', { domain: 'a.example' }); assert.equal(s.sites().length, 1); assert.throws(() => s.read('../etc.passwd', 'x')); assert.deepEqual(s.runs('a.example'), []); assert.throws(() => s.run('a.example', '../../site'), /no such run/); });

test('cited pages: only from lost answers, and who is really on them', async () => {
  const page = `Ten tools compared: Plausible and Fathom. ${'More words about both of them. '.repeat(20)}`;
  const web = new Web({ fetchPage: async (url) => ({ url, status: url.includes('gone') ? 404 : 200, type: 'text/html', html: `<p>${page}</p>` }) });
  const site = { name: 'Pip', domain: 'pip.example', competitors: ['Plausible', 'Fathom Analytics', 'Fathom'] }, r = (question, named, sources) => ({ question, measured: true, named, sources });
  const all = await cited(web, [r('q1', false, ['https://list.example/a#x', 'https://plausible.io/b', 'https://gone.example/', 'https://pip.example/']), r('q2', true, ['https://won.example/']), r('q3', false, ['https://list.example/a'])], site);
  assert.deepEqual(all.map((p) => p.url), ['https://list.example/a', 'https://plausible.io/b', 'https://gone.example/']);
  assert.deepEqual(all[0], { url: 'https://list.example/a', questions: ['q1', 'q3'], answers: 2, engines: [], owner: null, opened: true, named: false, competitors: ['Plausible', 'Fathom'], names: 2 }); assert.equal(all[1].owner, 'Plausible'); assert.equal(all[2].owner, 'gone.example', 'a front page belongs to its company');
  assert.deepEqual(missingFrom(all).map((p) => p.url), ['https://list.example/a']);
  const twice = await cited(web, [{ ...r('q1', false, ['https://www.vendor.example/best-tools?utm_x=1&device=c']), brands: ['Vendor', 'Pip'] }, r('q1', false, ['https://vendor.example/best-tools/', 'https://chatgpt.com/plugins/x'])], site);
  assert.deepEqual(twice.map((p) => [p.url, p.answers, p.vendor, p.owner]), [['https://www.vendor.example/best-tools', 2, 'Vendor', null]], 'one page is counted once per answer, whatever tail its address has');
});

test('a shortened quote counts only when every piece is on the page', () => {
  const w = new Web({}); w.keep('https://a.example/', 'Plus plan, 12 dollars a month. Custom domains and extensive white labeling.');
  assert.ok(w.saw('https://a.example/', 'Plus plan ... extensive white labeling')); assert.ok(!w.saw('https://a.example/', 'Plus plan ... free phone support')); assert.ok(!w.saw('https://a.example/', '...')); assert.ok(w.saw('https://www.a.example', 'Custom domains'));
});

test('the free day ends at midnight in California, in winter and in summer', () => { assert.equal(resets(new Date('2026-12-28T04:56:00Z')), '2026-12-28T08:00:00.000Z'); assert.equal(resets(new Date('2026-07-01T07:00:00Z')), '2026-07-02T07:00:00.000Z'); });
