// Ties everything together for one Sprite: connectors, files, and one job at a time.
import { join } from 'node:path'; import { execFile } from 'node:child_process';
import { discover } from './connectors.js'; import { Budget, resets } from './budget.js'; import { Mind } from './mind.js'; import { Web, domainOf } from './web.js'; import { Ears } from './listen.js'; import { Memory } from './memory.js'; import { Auntie } from './auntie.js'; import { Store } from './store.js';
/** A Sprite sleeps after 30 quiet seconds, even in the middle of a job. This holds it awake, and lets go when the job ends. */
const awake = (...args) => execFile('sprite-env', ['keep-awake', ...args], () => {});
export class Desk {
  constructor({ root = process.env.DATA_DIR || 'data', zone = process.env.TIME_ZONE || 'Asia/Kolkata', connect = discover } = {}) { Object.assign(this, { store: new Store(root), budget: new Budget(join(root, 'budget.json')), zone, connect, job: null, last: null }); }
  today() { return new Intl.DateTimeFormat('en-CA', { timeZone: this.zone }).format(new Date()); }
  async auntie(note) {
    const c = await this.connect(); if (!c.gemini) throw new Error('Auntie has no mind yet: connect Gemini to this Sprite.');
    const mind = new Mind({ base: c.gemini, budget: this.budget });
    return new Auntie({ mind, web: new Web({ tavily: c.tavily, budget: this.budget }), ears: new Ears({ serpapi: c.serpapi, mind, budget: this.budget }), memory: c.pinecone ? new Memory({ base: c.pinecone }) : null, note });
  }
  /** Runs one job at a time and keeps its log, so a person can watch the work as it happens. */
  run(domain, kind, work) {
    if (this.job) throw new Error('Auntie is busy. Try again when she is done.');
    const job = (this.job = { domain, kind, started: new Date().toISOString(), log: [] }), note = (who, text) => job.log.push({ at: new Date().toISOString(), who, text: String(text).slice(0, 700) }); awake('--for', '15m');
    job.done = (async () => work(await this.auntie(note), note))().catch((e) => { job.problem = e.message.slice(0, 400); job.later = ['budget', 'quota'].includes(e.code); console.error(e); }).finally(() => { awake('--release'); this.last = job; this.job = null; });
    return job;
  }
  /** A morning needs about 100 AI calls. Starting with too few would only waste them. */
  enough(need) { if (this.budget.left('gemini') < need) throw Object.assign(new Error("Today's free AI calls are used up."), { code: 'budget' }); }
  waiting(change) { const all = this.store.waiting(); if (!change) return all; const next = change(all); this.store.waiting(next); return next; }
  meet(address, hint = '') {
    const domain = domainOf(address); this.store.dir(domain); if (this.store.read(domain, 'site.json')) throw new Error('Auntie already knows that website.');
    const forget = () => this.waiting((all) => all.filter((w) => w.domain !== domain)); this.waiting((all) => [...all.filter((w) => w.domain !== domain), { domain, hint: String(hint).slice(0, 500) }]);
    return this.run(domain, 'meeting', async (a) => { try { this.enough(20); const site = await a.meet(domain, String(hint).slice(0, 500)); this.store.write(domain, 'site.json', { ...site, public: false, watching: true, guidance: [], met: this.today() }); forget(); } catch (e) { if (!['budget', 'quota'].includes(e.code)) forget(); throw e; } });
  }
  fixes(domain) { return this.store.reports(domain).filter((r) => r.action === 'fix'); }
  morning(domain) {
    const site = this.store.site(domain), date = this.today();
    const begun = this.store.read(domain, 'today.json'), heard = begun?.date === date && site.questions.every((q) => begun.readings.some((x) => x.question === q.id && x.text === q.text)) ? begun.readings : undefined;
    return this.run(domain, 'morning', async (a) => { this.enough(90); const r = await a.morning(site, { date, heard, keep: (readings) => this.store.write(domain, 'today.json', { date, readings }), history: this.store.history(domain).filter((h) => h.date !== date), fixes: this.fixes(domain).filter((f) => f.date !== date) }); this.store.add(domain, { ...r, log: this.job.log }); });
  }
  answer(domain, id, answer, words = '') {
    const site = this.store.site(domain), fix = this.fixes(domain).find((f) => f.id === id), say = String(words).trim().slice(0, 1000); if (!fix) throw new Error('That fix does not exist.');
    const from = { approve: ['waiting'], refuse: ['waiting', 'approved'], change: ['waiting'], live: ['approved'] }[answer]; if (!from?.includes(fix.status)) throw new Error('That does not fit where this fix is now.');
    if (['refuse', 'change'].includes(answer) && !say) throw new Error('Tell Auntie why, so she can learn from it.');
    if (answer !== 'change') this.store.update(domain, id, { approve: { status: 'approved', approved_on: this.today() }, refuse: { status: 'refused', reason: say }, live: { status: 'live', live_on: this.today(), live_url: say } }[answer]);
    return this.run(domain, answer, async (a) => { const next = await a.hear(site, fix, { answer, words: say }); if (answer === 'change') this.store.update(domain, id, { ...next, reason: say }); });
  }
  edit(domain, { questions, guidance, watching, public: open }) {
    const site = this.store.site(domain);
    if (Array.isArray(questions)) { let n = Math.max(0, ...[...site.questions, ...(site.retired ?? [])].map((q) => +q.id.slice(1))); const next = questions.slice(0, 5).map((t, i) => { const text = String(t).trim().slice(0, 200), old = site.questions.find((q) => q.text === text); return old ?? { id: `q${++n}`, text, why: 'Written by the owner' }; }).filter((q) => q.text); if (!next.length) throw new Error('Keep at least one question.'); site.retired = [...(site.retired ?? []), ...site.questions.filter((q) => !next.includes(q))]; site.questions = next; }
    if (Array.isArray(guidance)) site.guidance = guidance.map((g) => String(g).trim().slice(0, 300)).filter(Boolean).slice(0, 12);
    if (typeof watching === 'boolean') site.watching = watching; if (typeof open === 'boolean') site.public = open;
    this.store.write(domain, 'site.json', site); return site;
  }
  /** The daily run. One website after another, while the free allowance lasts. */
  everyone() { return (this.rounds ??= this.goRound().then((result) => (this.result = result)).finally(() => { this.rounds = null; })); }
  async goRound() {
    const out = [];
    for (const w of this.waiting()) { if (this.store.read(w.domain, 'site.json')) { this.waiting((all) => all.filter((x) => x.domain !== w.domain)); continue; } const job = this.meet(w.domain, w.hint); await job.done; if (job.problem) out.push(`${w.domain}: ${job.problem}`); }
    for (const s of this.store.sites().filter((x) => x.watching)) {
      if (this.store.reports(s.domain).some((r) => r.date === this.today())) { out.push(`${s.domain}: already done today`); continue; }
      if (this.budget.left('gemini') < 90 || this.budget.left('search') < 8) { out.push(`${s.domain}: skipped, today's free allowance is too low`); continue; }
      const job = this.morning(s.domain); await job.done; out.push(`${s.domain}: ${job.problem ?? 'done'}`);
    } return out;
  }
  view(owner) {
    const show = (j) => j && (owner || this.store.read(j.domain, 'site.json')?.public) ? { domain: j.domain, kind: j.kind, started: j.started, log: j.log, problem: j.problem, later: j.later } : null;
    return { owner, today: this.today(), resets: resets(), waiting: owner ? this.waiting().map((w) => w.domain) : undefined, rounds: !!this.rounds, result: owner ? this.result : undefined, job: show(this.job), last: show(this.last), left: owner ? { google: this.budget.left('google'), search: this.budget.left('search'), gemini: this.budget.left('gemini') } : undefined,
      sites: this.store.sites().filter((s) => owner || s.public).map((s) => ({ ...s, reports: this.store.reports(s.domain).slice(-30).map((r) => (owner ? r : { ...r, reason: undefined, remembered: undefined })) , guidance: owner ? s.guidance : undefined })) };
  }
}
