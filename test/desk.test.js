import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { crawl } from '../src/crawl.js'; import { inspect } from '../src/health.js'; import { linkReport, checkLink } from '../src/links.js'; import { Purse } from '../src/money.js'; import { change, pick, cron, rivalsOf } from '../src/settings.js'; import { found, marks } from '../src/work.js'; import { Desk } from '../src/desk.js'; import { handler } from '../server.js'; import { Budget } from '../src/budget.js';
const dir = () => mkdtempSync(join(tmpdir(), 'perpetua-')), WORDS = 'We build oak desks by hand and ship them flat to small homes across the country every single week of the year. '.repeat(4);
const page = (title, body) => `<html lang="en"><head><title>${title}</title><meta name="description" content="All about ${title}, in plain words, for people who are choosing one."></head><body><h1>${title}</h1><p>${WORDS}</p>${body}</body></html>`;
const PAGES = { 'https://oak.example/': page('Oak desks for small homes', '<nav><a href="/care">Care</a><a href="/desks">Desks</a><a href="https://docs.oak.example/start">Docs</a></nav><p>Read how to care for solid wood before you buy anything.</p>'), 'https://oak.example/care': page('How to care for solid wood', '<a href="/">Home</a>'), 'https://oak.example/desks': page('Desks we make this year', '<a href="/">Home</a><a href="/hidden/x">x</a>'), 'https://docs.oak.example/start': page('Getting started with a desk', ''), 'https://oak.example/robots.txt': 'User-agent: *\nDisallow: /hidden\nDisallow: /start\n' };
const open = async (url) => ({ url, status: PAGES[url] ? 200 : 404, first: PAGES[url] ? 200 : 404, via: [], ms: 5, type: url.endsWith('.txt') ? 'text/plain' : 'text/html', html: PAGES[url] ?? 'gone', header_robots: '' });
const walk = (d, o) => crawl(d, { ...o, open });

test('the walk keeps to each host\'s own robots.txt', async () => {
  const c = await walk('oak.example', { max: 20 }); assert.ok(c.pages.some((p) => p.url === 'https://docs.oak.example/start')); assert.deepEqual(c.not_crawled.robots, ['https://oak.example/hidden/x']);
  const i = inspect(c); assert.ok(!i.some((x) => x.rule.startsWith('blocked'))); assert.ok(i.some((x) => x.rule === 'no-sitemap'));
});
test('a proposed link must have its exact sentence on the page, and is seen once it is live', async () => {
  const c = await walk('oak.example', { max: 20 }), l = { from: 'https://oak.example/', to: 'https://oak.example/care', words: 'care for solid wood', sentence: 'Read how to care for solid wood before you buy anything.' };
  assert.equal(checkLink(c, l), null); assert.match(checkLink(c, { ...l, sentence: 'Care for solid wood is what we do best here.' }), /./); assert.ok(linkReport(c).menu_only.some((p) => p.url.endsWith('/care')));
  const item = { check: { kind: 'links', links: [l] } }; assert.deepEqual([found(item, c).done, found(item, c).total], [0, 1]);
  const home = PAGES['https://oak.example/']; PAGES['https://oak.example/'] = home.replace('care for solid wood', '<a href="/care">care for solid wood</a>'); assert.equal(found(item, await walk('oak.example', { max: 20 })).done, 1); PAGES['https://oak.example/'] = home;
});
test('old words on a page never count as the new ones', () => { assert.deepEqual(marks('The old line is still on this page today.\nA brand new line that nobody has published yet.', 'x The old line is still on this page today. y'), ['A brand new line that nobody has published yet.']); });
test('the purse sets money aside before a call, and never passes a cap', () => {
  const f = join(dir(), 'p.json'), p = new Purse(f, { total: 1, aDay: () => 0.5, today: () => 'd' }), body = { max_tokens: 10_000, messages: 'x' }, settle = p.hold('claude-opus-5-6', body); assert.ok(p.left() < 0.31); assert.throws(() => { p.hold('claude-opus-5-6', body); p.hold('claude-opus-5-6', body); }, { code: 'budget' });
  settle({ input_tokens: 1000, output_tokens: 1000 }); assert.equal(+p.read().total.toFixed(4), 0.024); assert.throws(() => p.hold('unknown', body), /No price/); writeFileSync(f, 'broken'); assert.throws(() => p.left());
});
test('settings are checked, and the clock follows the owner\'s time zone', () => {
  const s = pick('site'); assert.equal(s.goal, 'ai'); assert.throws(() => change('site', s, { goal: 'fame' }), /What matters most/); assert.throws(() => change('site', s, { claude_usd: 9 }), /no setting/); assert.deepEqual(change('site', s, { ignore: 'archive\n/old' }).ignore, ['/archive', '/old']);
  assert.deepEqual(rivalsOf(['Birchly, www.birchly.example']), [{ name: 'Birchly', domain: 'birchly.example' }]); assert.equal(cron({ run_at: '07:00', run_days: 'all', zone: 'Asia/Kolkata' }), '30 1 * * *'); assert.equal(cron({ run_at: '03:00', run_days: 'monday', zone: 'Asia/Kolkata' }), '30 21 * * 0');
});

/** A desk whose model is a script, to test everything around the model. */
function desk(script, extra = {}) {
  const d = new Desk({ root: dir(), connect: async () => ({ anthropic: 'http://claude', ...extra }), walk, env: async (...a) => { d.env_calls = [...(d.env_calls ?? []), a]; return {}; }, send: async (_, { body }) => { const [name, input] = await script(body); return { content: [{ type: 'tool_use', id: `t${Math.random()}`, name, input }], stop_reason: 'tool_use', usage: { input_tokens: 1000, output_tokens: 100 } }; } });
  d.store.write('oak.example', 'site.json', { domain: 'oak.example', name: 'Oak', what: 'desks', audience: 'homes', aliases: [], facts: [], questions: [{ id: 'q1', text: 'Best small desk?' }], public: false, watching: true }); return d;
}
const last = (b) => JSON.stringify(b.messages.at(-1)), has = (b, tool) => b.tools?.some((t) => t.name === tool);
const LINK = { from: 'https://oak.example/', to: 'https://oak.example/care', words: 'care for solid wood', sentence: 'Read how to care for solid wood before you buy anything.' };
const script = () => { const turns = { lead: 0, links: 0 }; return async (b) => {
  if (has(b, 'send')) return [['send', { who: 'links', errand: 'Link the care page' }], ['order', { orders: [{ finding: 'f1', title: 'Link the care page', reason: 'It is hard to find.', sure: 'high', doubt: 'Few read it.' }] }], ['answer', { text: 'One order.', next: [] }]][turns.lead++];
  if (has(b, 'opinion')) return ['opinion', { objections: [] }];
  const bad = turns.links++ === 0; return ['report', { answer: 'The care page is only in the menu.', evidence: [], findings: [{ title: 'Link the care page', why: 'No sentence links to it.', where: 'Home', steps: ['Add the link'], effort: '5 minutes', impact: 3, questions: ['q1', 'q9'], evidence: [], links: [{ ...LINK, ...(bad ? { sentence: 'This sentence is made up.' } : {}) }] }], could_not_check: 'nothing' }];
}; };
test('a job from the owner becomes an order, an approval, and proof that it is live', async () => {
  const d = desk(script()); d.ask('oak.example', 'Fix my internal links'); assert.throws(() => d.review('oak.example'), /out on another job/); const r = await d.finished; assert.equal(r.problem, undefined); assert.equal(r.reply, 'One order.'); assert.ok(r.events.some((e) => e.who === 'links' && e.type === 'back'), 'the made-up sentence was sent back');
  const [w] = d.work('oak.example'); assert.equal(w.status, 'proposed'); assert.deepEqual(w.questions, ['q1']); assert.match(w.draft, /\[care for solid wood\]\(https:\/\/oak\.example\/care\)/); assert.ok(r.usd > 0);
  assert.throws(() => d.act('oak.example', w.id, 'refuse', ''), /Say why/); d.act('oak.example', w.id, 'approve'); assert.throws(() => d.act('oak.example', w.id, 'approve'), /does not fit/);
  const home = PAGES['https://oak.example/']; PAGES['https://oak.example/'] = home.replace('care for solid wood', '<a href="/care">care for solid wood</a>'); d.check('oak.example'); await d.finished; PAGES['https://oak.example/'] = home; assert.equal(d.item('oak.example', w.id).status, 'live');
});
test('stopping keeps what is done, and a word sent during a run reaches her', async () => {
  let go; const gate = new Promise((r) => (go = r)), inner = script(); let heard = false, n = 0; const d = desk(async (b) => { if (n++ === 0) await gate; heard ||= /Skip the blog/.test(last(b)); return inner(b); });
  d.ask('oak.example', 'Fix my links'); d.ask('oak.example', 'Skip the blog'); go(); await d.finished; assert.ok(heard);
  d.ask('oak.example', 'Again'); d.stop(); const r = await d.finished; assert.equal(r.problem, 'Stopped by you.'); assert.equal(d.work('oak.example').length, 1);
});
test('with no money left she says so, and loses nothing', async () => { const d = desk(script()); await d.changeHouse({ claude_usd: 0 }); d.ask('oak.example', 'Fix my links'); const r = await d.finished; assert.ok(r.later); assert.match(r.problem, /allowance/); });
test('nothing runs by itself until the owner switches the schedule on, and off means off', async () => {
  const d = desk(script()); assert.equal(d.house().run_days, 'never'); d.tidy(); await d.changeHouse({ run_at: '08:30' }); await d.changeHouse({ claude_usd: 3 }); assert.equal(d.env_calls, undefined);
  await d.everyone('clock'); assert.equal(d.store.runs('oak.example').length, 0); assert.deepEqual(d.result, ['The schedule is off.']); d.review('oak.example'); await d.finished; assert.equal(d.store.runs('oak.example').length, 1);
  await d.changeHouse({ run_days: 'all' }); assert.deepEqual(d.env_calls, [['automation', 'update', 'morning', '--cron', '0 3 * * *'], ['automation', 'resume', 'morning']]); await d.changeHouse({ run_days: 'never' }); assert.deepEqual(d.env_calls.at(-1), ['automation', 'pause', 'morning']);
  const calls = [], fresh = desk(script()); fresh.env = async (...a) => { calls.push(a[1]); return a[1] === 'update' ? { problem: 'not found' } : {}; }; await fresh.changeHouse({ run_days: 'work' }); assert.deepEqual(calls, ['update', 'create']);
});
test('visitors only look: nothing private, nothing to press', async () => {
  const d = desk(script()), s = http.createServer(handler(d, false)); await new Promise((r) => s.listen(0, r)); const at = `http://localhost:${s.address().port}`, get = async (p) => { const r = await fetch(at + p); return { code: r.status, body: await r.text() }; };
  assert.equal((await get('/api/open?domain=oak.example')).code, 400); d.mark('oak.example', { public: true }); d.change('oak.example', { guidance: 'secret rule' }); const o = await get('/api/open?domain=oak.example'); assert.equal(o.code, 200); assert.ok(!o.body.includes('secret rule')); d.ask('oak.example', 'secret job'); const job = await d.finished, after = await get('/api/open?domain=oak.example'); assert.ok(!/secret|"usd"|"goal"/.test(after.body), 'log'); assert.equal((await get(`/api/run?domain=oak.example&id=${job.id}`)).code, 400);
  for (const p of ['ask', 'review', 'settings', 'act', 'meet', 'stop', 'everyone']) assert.equal((await fetch(`${at}/api/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"domain":"oak.example"}' })).status, 404); assert.ok(!(await get('/api/view')).body.includes('purse')); assert.equal((await get('/../src/desk.js')).code, 404); s.close();
});
test('when the Claude account is shut she says so, and free Gemini stands in', async () => {
  const inner = script(), d = desk(async () => { throw Object.assign(new Error('answered 400: You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.'), { status: 400 }); }, { gemini: 'http://gemini' }), claude = d.send; let asked = 0;
  d.send = async (url, o) => { if (!url.startsWith('http://gemini')) { asked++; return claude(url, o); } const f = o.body.tools[0].functionDeclarations, b = { tools: f, messages: [{}] }, [name, args] = await inner(b); return { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name, args } }] } }] }; };
  d.ask('oak.example', 'Fix my links'); const r = await d.finished; assert.equal(r.problem, undefined); assert.equal(r.reply, 'One order.'); assert.equal(asked, 1); assert.ok(r.events.some((e) => /opens again on 2027-01-01/.test(e.text))); assert.match(d.view(true).closed, /spending limit/); assert.equal(d.purse.read().total, 0);
});
test('a run her own alarm started is marked, and one the owner started is not', async () => {
  const d = desk(script()); await d.changeHouse({ run_days: 'all' }); await d.everyone('clock'); assert.ok(d.store.runs('oak.example').find((r) => r.kind === 'review').woken); d.ask('oak.example', 'Fix my links'); await d.finished; assert.equal(d.store.runs('oak.example').find((r) => r.kind === 'ask').woken, undefined);
});
test('keyword research maps real searches to pages, and refuses made-up ones', async () => {
  const turns = { lead: 0, kw: 0 }, row = (search, pages) => ({ search, pages, thin: false, why: 'Buyers type it.', ask: 'Which shop sells good desks for small homes?' }), figure = (keyword, v) => ({ keyword, keyword_info: { search_volume: v }, keyword_properties: { keyword_difficulty: 20 } });
  const d = desk(async (b) => { if (has(b, 'send')) return [['send', { who: 'keywords', errand: 'Which searches matter?' }], ['answer', { text: 'Mapped.', next: [] }]][turns.lead++]; const n = turns.kw++; if (!n) return ['search_ideas', { seeds: ['oak desk'] }]; return ['report', { answer: 'Three searches.', evidence: [], findings: [], could_not_check: 'nothing', map: [row(n === 1 ? 'made up search' : 'oak desk', ['https://oak.example/desks']), row('desk care', ['https://oak.example/care', 'https://oak.example/']), row('walnut desk', [])] }]; }, { dataforseo: 'http://dfs' }), claude = d.send;
  d.send = async (url, o) => (url.startsWith('http://dfs') ? { cost: 0.0192, tasks: [{ status_code: 20000, result: [{ items: [figure('oak desk', 1900), figure('desk care', 90), figure('walnut desk', 700)] }] }] } : claude(url, o)); d.ask('oak.example', 'Keyword research'); const r = await d.finished; assert.equal(r.reply, 'Mapped.', r.problem);
  assert.ok(r.events.some((e) => e.type === 'back' && /made up search/.test(e.text))); assert.deepEqual(d.open(true, 'oak.example').keywords.rows.map((x) => [x.search, x.state, x.volume]), [['oak desk', 'covered', 1900], ['desk care', 'split', 90], ['walnut desk', 'missing', 700]]); assert.equal(+d.kitty.read().total.toFixed(4), 0.0192);
});
test('the owner\'s share of Google answers ends, so the rest stays for visitors', () => { const f = join(dir(), 'b.json'); let day = 'a'; const b = new Budget(f, { caps: { google: 2 }, ever: { google: 3 }, today: () => day }); b.spend('google'); b.spend('google'); assert.equal(b.left('google'), 0); day = 'b'; assert.equal(b.left('google'), 1); b.spend('google'); day = 'c'; assert.throws(() => b.spend('google'), /in all/); });
test('a correction is checked on the page word for word, and is live only when the old words are gone', async () => {
  const { JOBS } = await import('../src/experts.js'), url = 'https://oak.example/care', page = 'Price: early access only. Prompt limit: not covered here.', web = { text: () => page, saw: (_, q) => page.includes(q) }, f = { site: { domain: 'oak.example' }, web }, swap = { what: 'Price', now: 'early access only', next: '7-day free trial' };
  const r = await JOBS.content.settle(f, { page: url, new_page: false, text: '', swaps: [swap] }); assert.equal(r.draft, '**Price:** 7-day free trial'); assert.deepEqual(r.swaps, [swap]);
  await assert.rejects(JOBS.content.settle(f, { page: url, text: '', swaps: [{ ...swap, now: 'words that are not there' }] }), /word for word/); await assert.rejects(JOBS.content.settle(f, { page: url, text: 'Too short.', swaps: [swap] }), /2 words/); await assert.rejects(JOBS.content.settle(f, { page: url, text: '', swaps: [] }), /0 words/);
  const on = async (html) => { const was = PAGES[url]; PAGES[url] = html; try { return found({ check: r.check }, await walk('oak.example', { max: 20 })); } finally { PAGES[url] = was; } }, body = (t) => PAGES[url].replace(/<\/body>|$/, `<p>${t}</p>$&`);
  assert.equal((await on(body('Price: early access only.'))).done, 0); assert.equal((await on(body('Price: 7-day free trial, was early access only.'))).done, 0); assert.equal((await on(body('Price: 7-day free trial.'))).done, 1);
});
