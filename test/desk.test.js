import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { crawl } from '../src/crawl.js'; import { inspect } from '../src/health.js'; import { linkReport, checkLink } from '../src/links.js'; import { Purse } from '../src/money.js'; import { change, pick, cron, rivalsOf } from '../src/settings.js'; import { found, marks, reworded, swapBack } from '../src/work.js'; import { plainer, unbroken } from '../src/mind.js'; import { Desk } from '../src/desk.js'; import { lines, fix } from '../src/shown.js'; import { handler } from '../server.js'; import { Budget } from '../src/budget.js';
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
test('what a model is sent and what it sends back is put in the form the other side reads', () => {
  assert.deepEqual(plainer({ type: 'object', properties: { n: { type: 'integer', enum: [1, 2, 5], description: 'x' }, w: { type: 'string', enum: ['a'] } } }), { type: 'object', properties: { n: { type: 'integer', description: 'x', minimum: 1, maximum: 5 }, w: { type: 'string', enum: ['a'] } } });
  assert.deepEqual(unbroken({ a: ['One\\n\\nTwo'], b: 'has\nboth \\n', c: '{"x":"1\\n"}' }), { a: ['One\n\nTwo'], b: 'has\nboth \\n', c: '{"x":"1\\n"}' });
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
test('what an answer rests on is looked up by code, and made-up words are sent back once', async () => {
  let n = 0; const real = { claim: 'The care page is offered on the front page', url: 'https://oak.example/', quote: 'how to care for solid wood' }, fake = { ...real, quote: 'we are the best desk maker alive' };
  const d = desk(async (b) => [['search_own_site', { words: 'solid wood care' }], ['answer', { text: 'The front page.', next: [], proof: [fake, real] }], ['answer', { text: 'The front page.', next: [], proof: [fake, real] }]][n++]); d.ask('oak.example', 'Which page?'); const r = await d.finished;
  assert.equal(n, 3); assert.deepEqual(r.proof, [real]); assert.ok(r.events.some((e) => e.type === 'reply' && e.proof.length === 1));
});
test('a rewrite never loses the version before, and either one can be shown again', async () => {
  const d = desk(script()); d.ask('oak.example', 'Fix my links'); await d.finished; const [w] = d.work('oak.example'), next = { title: 'Another way', draft: 'New words' }; d.put('oak.example', reworded(w, next, 'Shorter')); assert.equal(d.item('oak.example', w.id).title, 'Another way'); assert.equal(d.folder ? d.folder(false, 'oak.example')?.work?.[0]?.earlier : undefined, undefined);
  d.act('oak.example', w.id, 'back'); let now = d.item('oak.example', w.id); assert.equal(now.title, w.title); assert.equal(now.draft, w.draft); assert.deepEqual(now.steps, w.steps); d.act('oak.example', w.id, 'back'); now = d.item('oak.example', w.id); assert.equal(now.title, 'Another way'); assert.throws(() => swapBack({ id: 'o9' }), /no earlier/);
});
test('what a specialist brought and she did not use is kept for the next job, and can be waved off', async () => {
  let n = 0; const inner = script(), d = desk(async (b) => (has(b, 'send') ? [['send', { who: 'links', errand: 'Look' }], ['answer', { text: 'One link is missing.', next: [] }], ['answer', { text: 'Still the same.', next: [] }]][n++] : inner(b))), s = 'oak.example'; d.ask(s, 'Links?'); const r = await d.finished; assert.equal(r.problem, undefined); let l = d.open(true, s).left; assert.equal(l.run, r.id); assert.equal(l.short, false); assert.equal(l.findings.length, 1); assert.equal(d.open(true, s).work.length, 0);
  d.ask(s, 'And now?'); await d.finished; l = d.open(true, s).left; assert.equal(l.run, r.id, 'another job leaves it where it was'); d.drop(s, 0); assert.equal(d.open(true, s).left, null);
});
test('a specialist who fails is not passed over in silence', async () => {
  let n = 0; const d = desk(async (b) => { if (!has(b, 'send')) throw Object.assign(new Error('it broke'), { status: 400 }); return [['send', { who: 'links', errand: 'Look' }], ['answer', { text: 'All fine.', next: [] }], ['answer', { text: 'The links were not checked.', next: [] }]][n++]; }); d.ask('oak.example', 'Links?'); const r = await d.finished; assert.equal(r.reply, 'The links were not checked.', r.problem); assert.equal(n, 3);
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
test('a stranger sees the work, but no letter, no name behind one, no money and nothing the owner said', () => {
  const e = (who, type, text, more) => ({ n: 0, at: 'x', who, type, text, ...more }), out = lines([e('perpetua', 'plan', 'I look at the pages AI quotes.'), e('outreach', 'sent', 'Write to Ann Lee at ann@list.example'), e('outreach', 'step', 'Opens https://list.example/ann'), e('outreach', 'report', 'Ann Lee takes tips'), e('sources', 'report', 'Ann Lee runs it'), e('sceptic', 'report', 'The letter to Ann Lee is long'), e('perpetua', 'step', 'Makes a note: never sell abroad'), e('content', 'gave_up', "Today's Claude budget is used up."), e('perpetua', 'owner', 'Skip Ann Lee'), e('perpetua', 'say', 'I skip Ann Lee'), e('links', 'report', 'Two pages. Mail me@oak.example', { evidence: [] }), e('perpetua', 'reply', 'Done.', { asks: ['x'], options: ['y'], next: ['z'] })]), all = JSON.stringify(out);
  assert.doesNotMatch(all, /Ann|@|abroad|Claude|"asks"|"options"|"next"/); assert.match(all, /I look at the pages/); assert.match(all, /Two pages/); assert.match(all, /allowance was used up/); assert.equal(fix({ status: 'refused' }), null);
  const w = fix({ id: 'o1', who: 'outreach', status: 'proposed', title: 'Ask', reason: 'r', steps: ['Mail Ann'], draft: 'Hi Ann', evidence: [{ quote: 'by Ann' }], claims: [{ claim: 'Ann' }], objections: ['Ann'], check: { pages: ['ann'] }, where: 'ann.example' }); assert.doesNotMatch(JSON.stringify(w), /ann/i); assert.equal(fix({ who: 'content', status: 'live', draft: 'New words', changed: 'my words' }).changed, undefined);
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
test('two people never hand in the same job, and nothing the owner already has comes back', async () => {
  const { touches, twin } = await import('../src/work.js'), { Crew } = await import('../src/experts.js'), page = 'https://mag.example/best-desks/';
  const pitch = { id: 'f1', who: 'sources', title: 'Ask the editors', where: `${page} (editors at https://mag.example/team)`, steps: [] }, letter = { id: 'f2', who: 'outreach', title: 'Write to the author', where: 'a@mag.example', letters: [{ page: 'https://www.mag.example/best-desks' }] }, link = { who: 'links', check: { kind: 'links', links: [LINK] } };
  assert.equal(twin(letter, [link, pitch]), pitch); assert.equal(twin(link, [pitch, letter]), undefined); assert.equal(touches({ who: 'site', check: null }).size, 0); assert.equal(twin({ who: 'content', check: null }, [{ who: 'content', check: null }]), undefined);
  const crew = new Crew({ note() {}, work: () => [{ id: 'o1', who: 'outreach', title: 'Write to the shop', status: 'refused', reason_refused: 'we are rivals' }] }); crew.findings.push(pitch); crew.reports.push({ who: 'sources', answer: 'One page is open to newcomers.' }); assert.match(crew.shared(), /refused: we are rivals[^]*One page is open[^]*Ask the editors/); assert.equal(crew.next(), 'f2'); crew.findings.length = 0; assert.equal(crew.next(), 'f3', 'an id is never used twice');
  const d = desk(script()); d.ask('oak.example', 'Fix my links'); await d.finished; const turns = script(), again = desk(turns); again.put('oak.example', { ...d.work('oak.example')[0], id: undefined, status: 'refused', reason_refused: 'no' }); again.ask('oak.example', 'Fix my links'); const r = await again.finished; assert.equal(again.work('oak.example').length, 1); assert.ok(r.events.some((e) => /you refused it before/.test(e.text)));
});
test('she says her plan before a review, can only ask for money and the clock, and the owner presses yes', async () => {
  let n = 0; const d = desk(async (b) => has(b, 'send') ? [['send', { who: 'site', errand: 'Look' }], ['plan', { goal: 'I want to know why nobody finds you.', steps: [{ what: 'Walk the site', who: 'crawl' }, { what: 'Decide', who: 'me' }] }], ['measure', { what: 'site' }], ['change_settings', { changes: [{ key: 'claude_usd', value: '9' }] }], ['ask_yes', { changes: [{ key: 'run_days', value: 'monday' }, { key: 'run_at', value: '08:00' }], why: 'I look every Monday.' }], ['say', { text: 'Your care page is alone.' }], ['answer', { text: 'Press yes for Mondays.', question: 'Do you sell abroad?', options: ['Yes', 'No'], show: 'health', next: [] }]][n++] : script()(b));
  d.review('oak.example'); const r = await d.finished, of = (t) => r.events.filter((e) => e.type === t); assert.equal(r.problem, undefined); assert.match(of('back')[0].text, /plan first/); assert.equal(of('plan')[0].steps.length, 2); assert.ok(of('back').some((e) => /Only the owner/.test(e.text))); assert.equal(of('say').length, 1); assert.equal(r.question, 'Do you sell abroad?'); assert.equal(r.show, 'health');
  assert.equal(d.house().run_days, 'never'); assert.equal(d.env_calls, undefined); assert.deepEqual(r.asks[0].changes.map((c) => c.to), ['Every Monday', '08:00'].map((x, i) => (i ? x : r.asks[0].changes[0].to))); await d.agree('oak.example', r.id, 0, true); assert.equal(d.house().run_days, 'monday'); assert.equal(d.house().claude_usd, 4); await assert.rejects(d.agree('oak.example', r.id, 0, true), /closed/);
  d.mark('oak.example', { public: true }); const seen = JSON.stringify(d.watch(false, 'oak.example', r.id)); assert.equal(seen.match(/.{40}(run_days|sell abroad|"asks").{40}/)?.[0], undefined, 'a visitor sees none of it');
});
test('findings of a review that was cut short can be taken one by one, without AI, and say that nobody argued against them', () => {
  const d = desk(script()), s = 'oak.example', x = (who, page, more) => ({ id: 'f1', who, title: `Get onto ${page}`, why: 'It is quoted.', where: `https://${page}`, steps: ['Ask'], effort: '10 minutes', questions: ['q1'], evidence: [], ...more }); d.store.write(s, 'left.json', { at: new Date().toISOString(), on: d.today(), findings: [x('sources', 'a.example/best'), x('outreach', 'b.example/top', { letters: [{ page: 'https://b.example/top', text: 'Hello' }] }), x('sources', 'b.example/top')] });
  const shown = d.open(true, s).left.findings; assert.deepEqual(shown.map((y) => y.n), [0, 1], 'the same page is shown once'); const { id } = d.take(s, 1), w = d.item(s, id); assert.equal(w.status, 'proposed'); assert.equal(w.unchecked, true); assert.equal(d.store.read(s, 'letters.json').length, 1); assert.equal(d.open(true, s).left.findings.length, 1); d.take(s, 0); assert.equal(d.open(true, s).left, null); assert.throws(() => d.take(s, 0), /gone/);
});
test('for a letter she looks whether the other website names the business now', async () => {
  const d = desk(script()), s = 'oak.example', url = 'https://mag.example/best-desks'; d.fetchPage = open; PAGES[url] = page('Best desks', '<p>We like Birchly.</p>'); try {
    const w = d.put(s, { who: 'outreach', title: 'Write to the magazine', where: 'a@mag.example', status: 'proposed', questions: ['q1'], letters: [{ page: url, text: 'Hello' }] }); d.act(s, w.id, 'approve'); d.letter(s, 'l1', 'sent'); assert.equal((await d.verify(s, w.id)).live, false);
    PAGES[url] = page('Best desks', '<p>We like Birchly and Oak.</p>'); d.check(s); const r = await d.finished; assert.match(r.reply, /they name you now/); assert.equal(d.item(s, w.id).status, 'live'); assert.equal(d.store.read(s, 'letters.json')[0].status, 'won');
    delete PAGES[url]; await assert.rejects(d.verify(s, w.id), /Look yourself/);
  } finally { delete PAGES[url]; }
});
test('she says when a page changed after a fix was written for it', async () => { const c = await walk('oak.example', { max: 20 }); assert.equal(found({ check: { kind: 'words', url: 'https://oak.example/care', lines: [], swaps: [{ now: 'words long gone', next: 'words never added' }] } }, c).moved, 1); });
test('she looks at one page for one fix, says what is missing, and marks it live only when all of it is there', async () => {
  const d = desk(script()), url = 'https://oak.example/care', was = PAGES[url]; d.fetchPage = open;
  const w = d.put('oak.example', { who: 'content', title: 'Correct the price', status: 'approved', questions: ['q1'], check: { kind: 'words', url, lines: [], swaps: [{ now: 'early access only', next: '7-day free trial' }, { now: 'cap unknown', next: '20 prompts' }] } });
  const say = (t) => (PAGES[url] = was.replace('</body>', `<p>${t}</p></body>`)); try {
    say('early access only, 20 prompts'); let r = await d.verify('oak.example', w.id); assert.equal(r.live, false); assert.equal(r.seen.note, '1 of 2 changes are on the page'); assert.deepEqual(r.seen.left, ['Still there: "early access only"']); assert.equal(d.item('oak.example', w.id).status, 'approved');
    say('7-day free trial, 20 prompts'); r = await d.verify('oak.example', w.id); assert.equal(r.live, true); const now = d.item('oak.example', w.id); assert.equal(now.status, 'live'); assert.equal(now.result.verdict, 'too early');
  } finally { PAGES[url] = was; }
  delete PAGES[url]; try { await assert.rejects(d.verify('oak.example', w.id), /answered 404/); } finally { PAGES[url] = was; }
});
test('asking AI again costs no Claude, counts the day once, and compares with last time', async () => {
  const d = desk(async () => { throw new Error('no model may be used'); }, { dataforseo: 'http://dfs' }), was = d.send; d.send = async (u, o) => (u.startsWith('http://dfs') ? { cost: 0.004, tasks: [{ status_code: 20000, result: [/chat_gpt/.test(u) ? { markdown: 'Try Oak or Birchly.', sources: [] } : { items: [{ markdown: 'Birchly is good.', references: [] }] }] }] } : was(u, o));
  d.store.write('oak.example', 'answers.json', [{ date: '2026-01-01', readings: [{ question: 'q1', engine: 'chatgpt', measured: true, named: false, competitors: [] }] }]); d.listen('oak.example'); const r = await d.finished; assert.equal(r.problem, undefined); assert.match(r.reply, /\*\*2 of 4\*\* answers, against 0 of 1 on 2026-01-01/); assert.equal(d.purse.read().total, 0); assert.throws(() => d.listen('oak.example'), /asked today already/);
});
test('the page travels packed, and is not sent again when nothing changed', async () => {
  const s = http.createServer(handler(desk(script()), true)); await new Promise((r) => s.listen(0, r)); const at = `http://localhost:${s.address().port}`, a = await fetch(`${at}/app.js`), mark = a.headers.get('etag'); assert.equal(a.headers.get('content-encoding'), 'gzip'); assert.match(await a.text(), /Perpetua/);
  assert.equal((await fetch(`${at}/app.js`, { headers: { 'if-none-match': mark } })).status, 304); const o = await fetch(`${at}/api/open?domain=oak.example`); assert.equal((await o.json()).site.name, 'Oak'); s.close();
});
