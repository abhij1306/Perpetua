// Ties everything together for one Sprite: connectors, files, and one job at a time.
import { join } from 'node:path'; import { execFile } from 'node:child_process';
import { discover } from './connectors.js'; import { Budget } from './budget.js'; import { Mind } from './mind.js'; import { Web, domainOf } from './web.js'; import { Ears } from './listen.js'; import { Memory } from './memory.js'; import { Auntie } from './auntie.js'; import { Store } from './store.js';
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
    job.done = (async () => work(await this.auntie(note), note))().catch((e) => { job.problem = e.message.slice(0, 400); console.error(e); }).finally(() => { awake('--release'); this.last = job; this.job = null; });
    return job;
  }
  meet(address, hint = '') {
    const domain = domainOf(address); this.store.dir(domain); if (this.store.read(domain, 'site.json')) throw new Error('Auntie already knows that website.');
    return this.run(domain, 'meeting', async (a) => { const site = await a.meet(domain, String(hint).slice(0, 500)); this.store.write(domain, 'site.json', { ...site, public: false, watching: true, guidance: [], met: this.today() }); });
  }
  fixes(domain) { return this.store.reports(domain).filter((r) => r.action === 'fix'); }
  morning(domain) {
    const site = this.store.site(domain), date = this.today();
    return this.run(domain, 'morning', async (a) => { const r = await a.morning(site, { date, history: this.store.history(domain).filter((h) => h.date !== date), fixes: this.fixes(domain).filter((f) => f.date !== date) }); this.store.add(domain, { ...r, log: this.job.log }); });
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
    const out = []; for (const s of this.store.sites().filter((x) => x.watching)) {
      if (this.store.reports(s.domain).some((r) => r.date === this.today())) { out.push(`${s.domain}: already done today`); continue; }
      if (this.budget.left('gemini') < 60 || this.budget.left('search') < 8) { out.push(`${s.domain}: skipped, today's free allowance is too low`); continue; }
      const job = this.morning(s.domain); await job.done; out.push(`${s.domain}: ${job.problem ?? 'done'}`);
    } return out;
  }
  view(owner) {
    const show = (j) => j && (owner || this.store.read(j.domain, 'site.json')?.public) ? { domain: j.domain, kind: j.kind, started: j.started, log: j.log, problem: j.problem } : null;
    return { owner, today: this.today(), rounds: !!this.rounds, result: owner ? this.result : undefined, job: show(this.job), last: show(this.last), left: owner ? { google: this.budget.left('google'), search: this.budget.left('search'), gemini: this.budget.left('gemini') } : undefined,
      sites: this.store.sites().filter((s) => owner || s.public).map((s) => ({ ...s, reports: this.store.reports(s.domain).slice(-30).map((r) => (owner ? r : { ...r, reason: undefined, remembered: undefined })) , guidance: owner ? s.guidance : undefined })) };
  }
}
