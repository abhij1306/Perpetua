// The owner's desk: one run at a time, everything that outlives a run, and what each door may see.
import { join } from 'node:path'; import { execFile } from 'node:child_process';
import { discover } from './connectors.js'; import { Budget, resets } from './budget.js'; import { Purse } from './money.js'; import { Mind } from './mind.js'; import { Web, domainOf } from './web.js'; import { Ears, again, tally } from './listen.js'; import { Memory } from './memory.js'; import { Perpetua } from './perpetua.js'; import { CaseFile } from './file.js'; import { Store } from './store.js'; import { SETTINGS, pick, change, cron, rivalsOf } from './settings.js'; import { NEXT, TO, STATES, found, twin, sighted, where } from './work.js'; import { compare } from './tally.js'; import { linkReport } from './links.js'; import { glance } from './crawl.js'; import { inspect, summary } from './health.js'; import { FAMILY } from './theme.js'; import { Demand, Kitty } from './demand.js'; import { showHealth, showLinks } from './show.js';
/** A Sprite sleeps after 30 quiet seconds, even in the middle of a run. This holds it awake, and lets go when the run ends. */
const sprite = (...args) => new Promise((done) => execFile('sprite-env', args, { timeout: 20_000 }, (e, out, err) => done(e ? { problem: e.code === 'ENOENT' ? 'This is not a Sprite.' : String(err || e.message).slice(0, 200) } : { out })));
const awake = (...args) => sprite('keep-awake', ...args);
const LETTER = { draft: 'Not sent', sent: 'Sent', replied: 'They answered', won: 'You are on the page', no: 'No' }, OUT = ['budget', 'quota', 'closed'];
export class Desk {
  constructor({ root = process.env.DATA_DIR || 'data', connect = discover, walk, fetchPage, send, env = sprite } = {}) {
    Object.assign(this, { store: new Store(root), connect, walk, fetchPage, send, env, current: null, words: [], problem: null }); this.budget = new Budget(join(root, 'budget.json'));
    this.purse = new Purse(join(root, 'purse.json'), { aDay: () => this.house().claude_usd, today: () => this.today() });
  }
  get kitty() { return new Kitty(join(this.store.root, 'dataforseo.json'), { today: () => this.today() }); }
  get exa() { return new Kitty(join(this.store.root, 'exa.json'), { name: 'exa', aDay: +(process.env.EXA_A_DAY_USD || 0.2), total: +(process.env.EXA_TOTAL_USD || 1.8), today: () => this.today() }); }
  house() { return pick('house', this.store.house()); }
  today(zone = this.house().zone) { return new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date()); }
  /** One website's settings, with the questions as plain lines. */
  settings(domain) { return { ...pick('site', this.store.read(domain, 'settings.json', {})), questions: this.store.site(domain).questions.map((q) => q.text) }; }
  /** Runs left open when the program stopped are closed honestly. */
  /** Every stored answer, counted by today's names. */
  recount(domain) { const { store } = this, s = store.site(domain), who = { ...s, competitors: rivalsOf(this.settings(domain).rivals).map((x) => x.name) }, all = store.read(domain, 'answers.json', []), now = store.read(domain, 'today.json'), redo = (d) => ({ ...d, readings: d.readings.map((r) => again(r, who)) }); if (all.length) store.write(domain, 'answers.json', all.map(redo)); if (now) store.write(domain, 'today.json', redo(now)); }
  tidy() { this.tidySettings(); for (const s of this.store.sites()) this.recount(s.domain); }
  tidySettings() { for (const s of this.store.sites()) if (!this.store.read(s.domain, 'settings.json')) this.store.write(s.domain, 'settings.json', change('site', {}, { country: s.country || 'us', language: s.language || 'en', rivals: s.competitors ?? [], guidance: s.guidance ?? [] }));
    for (const s of this.store.sites()) for (const r of this.store.runs(s.domain).filter((x) => !x.ended)) { const full = this.store.run(s.domain, r.id) ?? { ...r, events: [] }; this.store.file(s.domain, { ...full, ended: new Date().toISOString(), problem: 'The program was restarted in the middle of this run. Everything up to that point was kept.' }); } }

  // ---- runs
  run(domain, kind, title, work, message) {
    if (this.current) throw new Error(`Perpetua is out on another job: ${this.current.title}. Stop it, or wait.`);
    const now = new Date(), id = `${now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)}-${kind}`, r = (this.current = { id, domain, kind, title: title.slice(0, 140), message, ...(this.woken && !message && { woken: true }), started: now.toISOString(), events: [] }), spent = this.purse.read().total; let saved = 0;
    const save = () => { saved = Date.now(); this.store.file(domain, r); }, note = (who, text, type = 'step', more) => { r.events.push({ n: r.events.length, at: new Date().toISOString(), who, type, text: String(text).slice(0, 2500), ...(more ?? {}) }); if (Date.now() - saved > 1500) save(); };
    this.stopping = false; this.words = []; save(); awake('--for', '30m'); if (message) note('owner', message, 'owner'); if (r.woken) note('perpetua', 'My own alarm woke me. Nobody asked.', 'step');
    r.done = undefined; let out; const done = (async () => { const team = (out = await this.team(domain, note, r)); try { const reply = await work(team, note); if (reply?.text) { r.reply = reply.text; r.next = (reply.next ?? []).slice(0, 3); r.orders = (reply.orders ?? []).map((o) => o.id); note('perpetua', reply.text, 'reply', { next: r.next, orders: r.orders }); if (['ask', 'review'].includes(kind)) this.store.write(domain, 'left.json', null); } } finally { r.minds = team.mind.used; if (!team.mind.closed && Object.keys(r.minds).some((m) => m.startsWith('claude')) && this.store.closed()) this.store.closed(null); } })()
      .catch((e) => { r.problem = e.code === 'stopped' ? 'Stopped by you.' : e.message.slice(0, 400); r.later = OUT.includes(e.code); const loose = r.later && ['ask', 'review'].includes(kind) ? out?.loose() ?? [] : []; if (loose.length) { this.store.write(domain, 'left.json', { at: r.started, on: this.today(), findings: loose.map((x, i) => ({ ...x, id: `f${i + 1}` })) }); r.problem += ` ${loose.length === 1 ? 'One finding is' : `${loose.length} findings are`} kept, proof and all. I start from there the next time you send me out.`; } note('perpetua', r.problem, 'problem'); if (!e.code) console.error(e); })
      .finally(() => { r.ended = new Date().toISOString(); r.usd = +(this.purse.read().total - spent).toFixed(3); this.current = null; save(); awake('--release'); });
    this.finished = done.then(() => r); return r;
  }
  async team(domain, note, run) {
    const c = await this.connect(), house = this.house(), { store } = this, mind = new Mind({ claude: c.anthropic, gemini: c.gemini, budget: this.budget, purse: this.purse, prefer: house.mind, stopped: () => this.stopping, onClosed: (why) => { this.store.closed({ why, on: new Date().toISOString() }); note('perpetua', `${why}${c.gemini ? ' Free Gemini stands in until then. It is slower and judges less well.' : ''}`, 'back'); }, ...(this.send ? { send: this.send } : {}) });
    const web = new Web({ exa: c.exa, purse: this.exa, tavily: c.tavily, ...(this.send ? { send: this.send } : {}), budget: this.budget, ...(this.fetchPage ? { fetchPage: this.fetchPage } : {}) }), known = store.read(domain, 'site.json'), today = this.today(), begun = store.read(domain, 'today.json');
    const saved = { crawl: store.read(domain, 'crawl.json'), rivals: store.read(domain, 'rivals.json'), keywords: store.read(domain, 'keywords.json'), answers: known && begun?.date === today && known.questions.every((q) => begun.readings.some((x) => x.question === q.id && x.text === q.text)) ? begun.readings : undefined };
    const keep = (kind, v) => { if (kind === 'answers') { store.write(domain, 'today.json', { date: today, readings: v }); store.write(domain, 'answers.json', [...store.read(domain, 'answers.json', []).filter((h) => h.date !== today), { date: today, readings: v }].slice(-90)); } else store.write(domain, `${kind}.json`, v); if (kind === 'crawl') { const s = summary(v, inspect(v)); store.write(domain, 'health.json', [...store.read(domain, 'health.json', []).filter((h) => h.date !== today), { date: today, ...s }].slice(-120)); } };
    const set = known ? this.settings(domain) : pick('site', {}), demand = new Demand({ dataforseo: c.dataforseo, kitty: this.kitty, saved: store.read(domain, 'searches.json', {}), keep, country: set.country, language: set.language, domain, ...(this.send ? { send: this.send } : {}) }), ears = new Ears({ demand, serpapi: c.serpapi, mind, budget: this.budget, ...(this.send ? { send: this.send } : {}) });
    const file = new CaseFile({ demand, site: { ...(known ?? { domain, name: domain, what: '', audience: '', aliases: [], facts: [], questions: [] }), today }, set, web, ears, note, saved, keep, ...(this.walk ? { walk: this.walk } : {}) }); file.letters = store.read(domain, 'letters.json', []);
    const left = store.read(domain, 'left.json'), kept = left && Date.now() - Date.parse(left.at) < 4 * 864e5 ? left : undefined;
    return new Perpetua({ left: kept, mind, file, memory: c.pinecone ? new Memory({ base: c.pinecone, ...(this.send ? { send: this.send } : {}) }) : null, note, desk: { work: () => this.work(domain), put: (w) => this.put(domain, w, run.id), settle: (id, what, words) => this.act(domain, id, what, words, true), change: (x) => this.change(domain, x), scheduled: () => this.house().run_days !== 'never', checkLive: (f) => this.checkLive(domain, f, note), outside: () => this.outside(domain, note), places: (f, ids) => this.places(domain, f.demand, note, ids), words: () => this.words.splice(0), last: () => this.lastKnown(domain) } });
  }
  lastKnown(domain) { const h = this.store.read(domain, 'health.json', []).at(-1), a = this.store.read(domain, 'answers.json', []).at(-1); return [h && `Last walk of the site, ${h.date}: ${JSON.stringify({ ...h, date: undefined })}`, a && `Tracked questions last asked ${a.date}: ${Object.entries(tally(a.readings)).map(([e, x]) => `${e} named this business in ${x.named} of ${x.asked}`).join('; ')}`].filter(Boolean).join('\n'); }
  stop() { if (!this.current) throw new Error('Nothing is running.'); this.stopping = true; }

  meet(address, hint = '') {
    const domain = domainOf(address); this.store.dir(domain); if (this.store.read(domain, 'site.json')) throw new Error('There is already a file on that website.');
    const say = String(hint || this.store.waiting().find((w) => w.domain === domain)?.hint || '').slice(0, 600), forget = () => this.store.waiting(this.store.waiting().filter((w) => w.domain !== domain)); if (this.current) throw new Error('I am out on another job. Try again when I am back.'); this.store.waiting([...this.store.waiting().filter((w) => w.domain !== domain), { domain, hint: say }]);
    return this.run(domain, 'meet', `Opens a file on ${domain}`, async (a) => {
      try { const { profile, set, questions } = await a.meet(domain, say); this.store.write(domain, 'site.json', { ...profile, questions, public: false, watching: true, met: this.today() }); this.store.write(domain, 'settings.json', change('site', this.store.read(domain, 'settings.json', {}), { ...set, ...(say ? { goal_words: say } : {}) })); forget(); } catch (e) { if (!OUT.includes(e.code)) forget(); throw e; }
      const f = a.file; return { text: `The file on **${f.site.name}** is open.\n\n${f.site.what}\n\nI will track ${f.site.questions.length} questions its buyers ask, against ${f.rivals.map((r) => r.name).join(', ')}. Correct me in the settings where I am wrong. Then send me out.`, next: ['Do the full review', 'Check the health of my site', 'Find me internal links to add'] };
    });
  }
  review(domain) { this.store.site(domain); return this.run(domain, 'review', 'Full review', (a) => a.review()); }
  /** A job in the owner's own words. While she is out on the same site, the words go to her as she works. */
  ask(domain, text) {
    const say = String(text ?? '').trim().slice(0, 3000); if (!say) throw new Error('Say what you want done.'); this.store.site(domain);
    if (this.current?.domain === domain && this.current.kind !== 'meet') { this.words.push(say); this.current.events.push({ n: this.current.events.length, at: new Date().toISOString(), who: 'owner', type: 'owner', text: say }); this.store.file(domain, this.current); return this.current; }
    const said = this.store.runs(domain).filter((r) => r.reply).slice(-3).flatMap((r) => [...(r.message ? [{ from: 'owner', text: r.message }] : []), { from: 'perpetua', text: r.reply }]);
    return this.run(domain, 'ask', say, async (a) => { const f = a.file; if (f.saved.answers) await f.answers(); if (f.saved.crawl && Date.now() - Date.parse(f.saved.crawl.at) < 6 * 36e5) { await f.crawl(); await f.links(); } return a.lead(say, { said }); }, say);
  }
  /** Walks the site again and checks the orders, with no AI at all. */
  check(domain) { this.store.site(domain); return this.run(domain, 'check', 'Checks the site and your fixes', async (a) => { a.file.saved.crawl = null; await a.file.crawl(); await a.file.links(); const n = [...this.checkLive(domain, a.file, a.note), ...await this.outside(domain, a.note)]; await this.places(domain, a.file.demand, a.note); const h = a.file.health; return { text: `Walked ${h.pages} pages: ${h.blockers} blocking problem${h.blockers === 1 ? '' : 's'}, ${h.material} that matter${h.material === 1 ? 's' : ''}, ${h.improvements} small.${n.length ? ` On your fixes: ${n.join('. ')}.` : ' None of your fixes could be checked this way.'}`, next: a.file.issues.length ? ['Tell me which of these problems matter'] : [] }; }); }
  /** Puts the tracked questions to ChatGPT and Google again. Code asks and counts, so it costs cents and needs no Claude. */
  listen(domain) {
    const s = this.store.site(domain), begun = this.store.read(domain, 'today.json'), all = this.store.read(domain, 'answers.json', []), before = all.filter((h) => h.date !== this.today()).at(-1), live = (l) => (l ?? []).filter((r) => r.measured && ['chatgpt', 'google'].includes(r.engine));
    if (begun?.date === this.today() && live(begun.readings).length && s.questions.every((q) => begun.readings.some((x) => x.question === q.id && x.text === q.text))) throw new Error('I asked today already. A day counts as one reading, so ask me again tomorrow.');
    return this.run(domain, 'listen', 'Asks AI again', async (a) => {
      const l = live(await a.file.answers(['chatgpt', 'google'])), was = live(before?.readings), n = (x) => x.filter((r) => r.named).length, rivals = Object.entries(l.reduce((o, r) => { for (const c of new Set(r.competitors)) o[c] = (o[c] ?? 0) + 1; return o; }, {})).sort((x, y) => y[1] - x[1]).slice(0, 4); if (!l.length) throw Object.assign(new Error(`No assistant answered, so nothing was counted and the last answers are kept. ${a.file.readings?.find((r) => !r.measured)?.why ?? ''}`.trim()), { code: 'silent' });
      const moved = this.judge(domain); return { text: `AI named ${s.name} in **${n(l)} of ${l.length}** answers${was.length ? `, against ${n(was)} of ${was.length} on ${before.date}` : ''}.${rivals.length ? `\n\nNamed instead: ${rivals.map(([c, k]) => `${c} (${k})`).join(', ')}.` : ''}${moved.length ? `\n\nYour live fixes:\n${moved.map((w) => `- ${w.title}: ${w.result.verdict}. ${w.result.why}`).join('\n')}` : ''}` };
    });
  }
  /** Compares the answers before and after for every fix that is live. */
  judge(domain, only) { const history = this.store.read(domain, 'answers.json', []), today = this.today(), out = []; for (const w of this.work(domain).filter((x) => x.status === 'live' && x.questions?.length && x.live_on && (!only || x.id === only))) { const { verdict, why, rows, was, is } = compare(w, history, today); out.push(this.put(domain, { ...w, result: { on: today, verdict, why, rows, was, is } })); } return out; }
  /** Opens the pages one order is about and looks whether it is there. Seconds, and no AI. */
  async verify(domain, id) {
    const w = this.item(domain, id), site = this.store.site(domain), at = where(w); if (!['proposed', 'approved', 'live'].includes(w.status)) throw new Error('Reopen it first.'); if (!at) { if (w.check) return { run: this.check(domain).id }; throw new Error('I cannot see this one from outside. Tell me when it is done.'); }
    const c = await glance(at, w.check.kind === 'named' ? null : site.domain, this.fetchPage), seen = found(w, c), shut = c.failed[0] ?? (c.not_crawled.robots.length ? { url: c.not_crawled.robots[0], why: 'Your robots.txt keeps me out.' } : null); if (!seen) throw new Error(shut && w.check.kind === 'named' ? `I could not open ${shut.url} to look. ${shut.why.replace('Your', 'Its')} Look yourself, and tell me what you see.` : shut ? `I could not open ${shut.url}. ${shut.why}` : 'The page opened, but I could not tell from it. It may be drawn by JavaScript.');
    const today = this.today(), now = this.item(domain, id), done = seen.done === seen.total, fresh = done && now.status !== 'live'; this.put(domain, { ...now, seen: { on: today, at: new Date().toISOString(), ...seen }, ...(fresh ? { status: 'live', live_on: today } : {}) }); if (done && w.check.kind === 'named') for (const l of this.store.read(domain, 'letters.json', []).filter((x) => x.item === id && x.status !== 'won')) this.letter(domain, l.id, 'won'); if (fresh) this.remember(domain, { id: `live-${id}`, kind: 'live', text: `Seen live: ${w.title}.` }); this.judge(domain, id); return { seen, live: done };
  }
  /** Looks whether the people the owner wrote to have added the business. Code only, and a page that will not open stops nothing. */
  async outside(domain, note) {
    const book = this.store.read(domain, 'letters.json', []), out = []; for (const w of this.work(domain).filter((x) => x.check?.kind === 'named' && (x.status === 'approved' || (x.status === 'live' && x.seen?.done !== x.seen?.total) || book.some((l) => l.item === x.id && ['sent', 'replied'].includes(l.status))) && x.status !== 'refused')) try { const { seen, live } = await this.verify(domain, w.id); out.push(`${w.title}: ${live ? 'they name you now' : 'not on their page yet'}`); note('tally', `${w.title}: ${seen.note}`, 'step', { id: w.id }); } catch (e) { note('tally', `${w.title}: ${e.message.slice(0, 200)}`, 'back'); } return out;
  }
  redo(domain, id, words) { const w = this.item(domain, id); if (!NEXT.change.includes(w.status)) throw new Error('That fix can no longer be changed.'); return this.run(domain, 'redo', `Rewrites: ${w.title}`, async (a) => { const next = await a.crew.redo(w, words); this.put(domain, { ...this.item(domain, id), ...next, claims: undefined, objections: undefined, changed: words }); await a.save([{ id: `changed-${id}-${Date.now()}`, kind: 'guidance', text: `The owner asked for a change to "${w.title}": ${words}` }]); if (next.draft && ['content', 'outreach'].includes(w.who)) { const claims = await a.crew.checkDraft(next.draft); this.put(domain, { ...this.item(domain, id), claims }); } return { text: `Done. "${next.title}" is back on your desk, the way you asked.`, orders: [{ id }] }; }, words); }

  /** Puts a finding from a review that was cut short on the desk, without any AI. Its quotes were checked then; that nobody argued against it is said on it. */
  take(domain, n) {
    if (this.current?.domain === domain) throw new Error('I am out on this website now, and I start from these. Wait until I am back.');
    const left = this.store.read(domain, 'left.json'), x = left?.findings?.[+n]; if (!x) throw new Error('That finding is gone.'); const plain = (t) => String(t).replace(/\bq\d+\b/g, (q) => { const y = this.store.site(domain).questions.find((z) => z.id === q); return y ? `"${y.text}"` : 'a question you track'; }), { id, writes, objections, claims, ...rest } = x, old = twin(x, this.work(domain).filter((w) => w.status !== 'live'));
    const rest_of = left.findings.filter((y, i) => i !== +n && !twin(y, [x])), w = old ?? this.put(domain, { ...rest, reason: plain(x.why), sure: 'low', doubt: objections?.[0] ?? 'Nobody has argued against it yet.', objections, claims, unchecked: true, status: 'proposed' }); this.store.write(domain, 'left.json', rest_of.length ? { ...left, findings: rest_of } : null); if (!old) this.remember(domain, { id: w.id, kind: 'order', text: `The owner took it onto the desk (${FAMILY[w.who].job}): ${w.title}. Why: ${w.reason}` }); return { id: w.id, already: !!old };
  }

  // ---- orders and letters
  work(domain) { const site = this.store.read(domain, 'site.json'); return this.store.read(domain, 'work.json', []).map((w) => sighted(w, site)); }
  item(domain, id) { const w = this.work(domain).find((x) => x.id === id); if (!w) throw new Error('There is no such fix.'); return w; }
  put(domain, w, run) {
    const all = this.work(domain), i = all.findIndex((x) => x.id === w.id), next = i >= 0 ? { ...w, touched: new Date().toISOString() } : { ...w, id: `o${1 + Math.max(0, ...all.map((x) => +x.id.slice(1)))}`, at: new Date().toISOString(), run }; if (i >= 0) all[i] = next; else all.push(next); this.store.write(domain, 'work.json', all);
    if (next.letters) { const book = this.store.read(domain, 'letters.json', []).filter((l) => !(l.item === next.id && l.status === 'draft')); let n = Math.max(0, ...book.map((l) => +l.id.slice(1))); for (const l of next.letters) if (!book.some((b) => b.page === l.page)) book.push({ id: `l${++n}`, item: next.id, ...l, status: 'draft', on: this.today() }); this.store.write(domain, 'letters.json', book); }
    return next;
  }
  act(domain, id, what, words = '', by = false) {
    const w = this.item(domain, id), say = String(words ?? '').trim().slice(0, 1500); if (what === 'change') { if (!say) throw new Error('Say what you want changed.'); return this.redo(domain, id, say); }
    if (!NEXT[what]?.includes(w.status)) throw new Error('That does not fit where this fix is now.'); if (what === 'refuse' && !say) throw new Error('Say why. I remember it and will not bring it back.');
    const next = this.put(domain, { ...w, status: TO[what], ...(what === 'refuse' ? { reason_refused: say } : {}), ...(what === 'live' ? { live_on: this.today() } : {}), ...(what === 'approve' ? { approved_on: this.today() } : {}) });
    const text = { approve: `The owner approved: ${w.title}.`, refuse: `The owner refused: ${w.title}. Their reason: ${say}`, live: `The owner says this is live since ${this.today()}: ${w.title}.`, reopen: `The owner reopened: ${w.title}.` }[what]; this.remember(domain, { id: `${what}-${id}`, kind: what, text }); return next;
  }
  async remember(domain, n) { try { const c = await this.connect(); if (c.pinecone) await new Memory({ base: c.pinecone, ...(this.send ? { send: this.send } : {}) }).save(domain, [{ ...n, on: this.today(), text: `${this.today()}. ${n.text}` }]); } catch (e) { this.problem = `Memory did not save: ${e.message.slice(0, 160)}`; } }
  letter(domain, id, status) { if (!(status in LETTER)) throw new Error('Choose what happened to the letter.'); const all = this.store.read(domain, 'letters.json', []), l = all.find((x) => x.id === id); if (!l) throw new Error('There is no such letter.'); Object.assign(l, { status, on: this.today(), ...(status === 'sent' ? { sent_on: this.today() } : {}) }); this.store.write(domain, 'letters.json', all); if (status !== 'draft') this.remember(domain, { id: `letter-${id}`, kind: 'outreach', text: `Outreach to ${l.page}: ${LETTER[status]}.` }); return l; }
  /** Looks for each order on the site itself. What is really there is marked live, whoever put it there. */
  checkLive(domain, f, note) {
    const out = [], today = this.today();
    for (const w of this.work(domain).filter((x) => x.status !== 'refused')) {
      const seen = w.status !== 'live' || !w.seen || w.seen.done < w.seen.total ? found(w, f.c, f.issues) : null, next = { ...w }; if (seen) { next.seen = { on: today, ...seen }; if (w.status !== 'live' && seen.done === seen.total) Object.assign(next, { status: 'live', live_on: today }); out.push(`${w.title}: ${seen.note}`); note('tally', `${w.title}: ${seen.note}`, 'step', { id: w.id }); }
      if (seen) this.put(domain, next);
    } this.judge(domain); return out;
  }

  /** Google's place for the search an order is meant to win: once when it is written, then every week it is live. This is the before and after. */
  async places(domain, demand, note, ids) {
    if (!demand?.dataforseo) return; const today = this.today(), days = (a) => (Date.parse(today) - Date.parse(a)) / 864e5;
    for (const w of this.work(domain).filter((x) => x.search && (ids ? ids.includes(x.id) : x.status === 'live' ? days(x.places_seen?.at(-1)?.on ?? 0) >= 7 : x.status !== 'refused' && !x.places_seen))) try { const place = await demand.place(w.search); this.put(domain, { ...this.item(domain, w.id), places_seen: [...(w.places_seen ?? []), { on: today, place }].slice(-30) }); note('tally', `"${w.search}" on Google: ${place ? `number ${place}` : 'not among the first 50'}. Written down for ${w.title}`, 'step', { id: w.id }); } catch (e) { note('tally', `Could not look up "${w.search}": ${e.message.slice(0, 120)}`, 'back'); if (e.code === 'spent') return; }
  }

  // ---- settings
  change(domain, asked) {
    const set = change('site', pick('site', this.store.read(domain, 'settings.json', {})), asked), site = this.store.site(domain);
    if (asked.questions) { if (!set.questions.length) throw new Error('Keep at least one question.'); let n = Math.max(0, ...[...site.questions, ...(site.retired ?? [])].map((q) => +q.id.slice(1))); const next = set.questions.map((text) => site.questions.find((q) => q.text === text) ?? { id: `q${++n}`, text, why: 'Written by you' }); site.retired = [...(site.retired ?? []), ...site.questions.filter((q) => !next.includes(q))]; site.questions = next; this.store.write(domain, 'site.json', site); }
    delete set.questions; this.store.write(domain, 'settings.json', set); this.recount(domain); return this.settings(domain);
  }
  async changeHouse(asked) {
    const old = this.house(), set = change('house', old, asked); this.store.house(set); if (['run_at', 'run_days', 'zone'].every((k) => old[k] === set[k])) return set;
    const off = set.run_days === 'never'; if (off && old.run_days === 'never') return set; // the clock exists only once the owner has switched it on
    let r; if (off) r = await this.env('automation', 'pause', 'morning'); else { r = await this.env('automation', 'update', 'morning', '--cron', cron(set)); r = r.problem ? await this.env('automation', 'create', 'morning', '--cron', cron(set), '--exec', '--timeout', '3600', '--after', 'sleep_if_woken', '--', 'node', new URL('../scripts/morning.js', import.meta.url).pathname) : await this.env('automation', 'resume', 'morning'); } if (r.problem) { this.store.house({ ...set, run_at: old.run_at, run_days: old.run_days, zone: old.zone }); throw new Error(`The clock could not be changed: ${r.problem}`); } return set;
  }
  mark(domain, { public: open, watching }) { const s = this.store.site(domain); if (typeof open === 'boolean') s.public = open; if (typeof watching === 'boolean') s.watching = watching; return this.store.write(domain, 'site.json', s); }

  /** The scheduled round: first the websites still waiting for their file, then a review of each one she watches.
   *  by is 'clock' when the Sprite's own alarm woke her. With the schedule off, an alarm starts nothing. */
  everyone(by) { if (by === 'clock' && this.house().run_days === 'never') return Promise.resolve((this.result = ['The schedule is off.'])); if (!this.rounds) this.woken = by === 'clock'; return (this.rounds ??= this.goRound().then((x) => (this.result = x)).finally(() => { this.rounds = null; this.woken = false; })); }
  async goRound() {
    const out = [], go = async (domain, start) => { start(); const r = await this.finished; out.push(`${domain}: ${r.problem ?? 'done'}`); }; if (this.current) await this.finished;
    for (const w of this.store.waiting()) if (this.store.read(w.domain, 'site.json')) this.store.waiting(this.store.waiting().filter((x) => x.domain !== w.domain)); else await go(w.domain, () => this.meet(w.domain, w.hint));
    for (const s of this.store.sites().filter((x) => x.watching)) { if (this.store.runs(s.domain).some((r) => r.kind === 'review' && r.reply && this.dayOf(r.started) === this.today())) out.push(`${s.domain}: already reviewed today`); else await go(s.domain, () => this.review(s.domain)); } return out;
  }
  dayOf(at) { return new Intl.DateTimeFormat('en-CA', { timeZone: this.house().zone }).format(new Date(at)); }

  // ---- what each door may see
  may(owner, domain) { const s = this.store.site(domain); if (!owner && !s.public) throw new Error('There is no such file.'); return s; }
  /** The visitors' door is another program, so what is running is read from the files. */
  running(owner) { const r = this.current ?? this.store.sites().map((s) => this.store.runs(s.domain).at(-1)).find((x) => x && !x.ended); if (!r || (!owner && (!SHOWN(r) || !this.store.read(r.domain, 'site.json')?.public))) return null; return { id: r.id, domain: r.domain, kind: r.kind, title: r.title, started: r.started, stopping: owner && this.stopping }; }
  view(owner) {
    const u = owner && this.purse.read(), house = this.house();
    return { owner, today: this.today(), running: this.running(owner), waiting: owner ? this.store.waiting().map((w) => w.domain) : [], problem: owner ? this.problem : null, closed: owner ? this.store.closed()?.why : undefined, resets: resets(), house: owner ? house : { zone: house.zone, run_at: house.run_at, run_days: house.run_days }, ...(owner ? { purse: { today: u.days[this.today()] ?? 0, total: u.total, cap: this.purse.total, left: this.purse.left() }, kitty: ((k) => ({ today: k.days[this.today()] ?? 0, total: k.total, cap: this.kitty.total }))(this.kitty.read()), exa: { total: this.exa.read().total, cap: this.exa.total }, left: { google: this.budget.left('google'), search: this.budget.left('search'), gemini: this.budget.left('gemini') } } : {}),
      sites: this.store.sites().filter((s) => owner || s.public).map((s) => ({ domain: s.domain, name: s.name, public: s.public, watching: s.watching, waiting: this.work(s.domain).filter((w) => w.status === 'proposed').length })) };
  }
  /** What the last walk shows. A walk is megabytes, so it is read and judged once, and again only when there is a newer one. */
  walked(domain) { const at = this.store.changed(domain, 'crawl.json'), had = (this.looked ??= new Map()).get(domain); if (!at || had?.at === at) return at ? had : null; const c = this.store.read(domain, 'crawl.json'), now = { at, health: showHealth(c, inspect(c)), links: showLinks(linkReport(c)) }; this.looked.set(domain, now); return now; }
  open(owner, domain) {
    const s = this.may(owner, domain), set = this.settings(domain), walked = this.walked(domain), hide = ({ reason_refused, changed, letters, ...w }) => (w.who === 'outreach' ? { ...w, draft: undefined, steps: [] } : w), answers = this.store.read(domain, 'answers.json', []);
    return { site: owner ? s : { ...s, guidance: undefined, facts: undefined }, settings: owner ? set : Object.fromEntries(Object.entries(set).filter(([k]) => k.startsWith('team_'))), work: this.work(domain).map((w) => (owner ? w : hide(w))), letters: owner ? this.store.read(domain, 'letters.json', []) : [], left: owner ? ((l) => l && { on: l.on, findings: l.findings.flatMap((x, n) => (twin(x, l.findings.slice(0, n)) ? [] : [{ n, title: x.title, who: x.who, why: x.why, effort: x.effort }])) })(this.store.read(domain, 'left.json')) : null, runs: (owner ? this.store.runs(domain) : this.store.runs(domain).filter(SHOWN).map(plain)).slice(-60), health: walked && { ...walked.health, past: this.store.read(domain, 'health.json', []).slice(-30) }, links: walked?.links ?? null, keywords: this.store.read(domain, 'keywords.json'), cited: this.store.read(domain, 'cited.json'), answers: { latest: answers.at(-1), past: answers.slice(-30).map((h) => ({ date: h.date, tally: tally(h.readings) })) }, rivals: Object.entries(this.store.read(domain, 'rivals.json', {})).map(([name, r]) => ({ name, domain: r.domain, pages: Object.entries(r.pages).map(([url, p]) => ({ url, on: p.on })) })) };
  }
  /** One run, or only what is new in it since the last look. */
  watch(owner, domain, id, since = 0) { if (!(owner && (this.current?.domain === domain || this.store.runs(domain).length))) this.may(owner, domain); const r = this.current?.id === id ? this.current : this.store.run(domain, id); if (!r || (!owner && !SHOWN(r))) throw new Error('There is no such run.'); return { ...(owner ? r : plain(r)), events: r.events.slice(since).map((e) => (owner || e.type !== 'owner' ? e : { ...e, text: 'The owner sent word.' })), total: r.events.length }; }
}
/** What a visitor may see of the log: her own rounds, never a job in the owner's words, and never what it cost. */
const SHOWN = (r) => ['meet', 'review', 'check', 'listen'].includes(r.kind), plain = ({ usd, minds, message, ...r }) => r;
export const words = { STATES, LETTER, SETTINGS: SETTINGS.map(({ read, ...s }) => s), FAMILY };
