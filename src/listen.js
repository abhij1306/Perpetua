// Asking AI what a buyer would ask, and scoring the answer. The scoring is plain code, so two mornings are always compared the same way.
import { call } from './connectors.js';
import { domainOf, sameSite } from './web.js';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const names = (text, name) => !!name && new RegExp(`(?<![\\p{L}\\p{N}])${esc(name)}(?![\\p{L}\\p{N}])`, 'iu').test(text);
export function score(answer, site) {
  const at = (n) => { const m = new RegExp(`(?<![\\p{L}\\p{N}])${esc(n)}(?![\\p{L}\\p{N}])`, 'iu').exec(answer.text); return m ? m.index : -1; };
  const first = (list) => Math.min(...list.map(at).filter((i) => i >= 0), Infinity), us = first([site.name, ...(site.aliases ?? []), site.domain].filter(Boolean));
  const others = (site.competitors ?? []).filter((c) => at(c) >= 0).sort((a, b) => at(a) - at(b));
  return { named: us < Infinity, named_before_competitors: us < Infinity && us <= first(site.competitors ?? []), cited: answer.sources.some((s) => sameSite(s, site.domain)), competitors: others, source_sites: [...new Set(answer.sources.map(domainOf))].filter(Boolean) };
}
export class Ears {
  constructor({ serpapi, mind, budget, send = call }) { Object.assign(this, { serpapi, mind, budget, send }); }
  /** Google's live AI answer, with the pages it cites. */
  async google(question, { country = 'us', language = 'en' } = {}) {
    if (!this.serpapi) throw new Error("Google's AI answers are not connected.");
    this.budget.spend('google');
    const r = await this.send(`${this.serpapi}/search?${new URLSearchParams({ engine: 'google_ai_mode', q: question, gl: country, hl: language, output: 'json' })}`, { ms: 90_000 });
    const text = r.reconstructed_markdown || flat(r.text_blocks); if (!text) throw new Error(r.error || 'Google gave no AI answer to this question.');
    return { engine: 'google', live: true, text, sources: [...new Set((r.references ?? []).map((x) => x.link).filter(Boolean))] };
  }
  /** Gemini and Claude without web access: what the model remembers. They cite nothing. */
  async gemini(question) { const r = await this.mind.ask('gemini', question); return { engine: 'gemini memory', live: false, model: r.model, text: r.text, sources: [] }; }
  async claude(question) { const r = await this.mind.ask('claude', question); return { engine: 'claude memory', live: false, model: r.model, text: r.text, sources: [] }; }
  get engines() { return [this.serpapi && 'google', this.mind.gemini && 'gemini', this.mind.claude && 'claude'].filter(Boolean); }
  /** Asks every tracked question in the same words. A failed question is not measured, and never counts as "not named". */
  async round(site, questions, note = () => {}) {
    const out = [], { engines } = this;
    for (const q of questions) await Promise.all(engines.map(async (e) => {
      note('listener', `Asks ${{ google: "Google's AI", gemini: 'Gemini', claude: 'Claude' }[e]}: ${q.text}`, 'step');
      try { const a = await this[e](q.text, site); out.push({ question: q.id, text: q.text, engine: a.engine, model: a.model, measured: true, answer: a.text, sources: a.sources, ...score(a, site) }); }
      catch (err) { if (err.code === 'stopped') throw err; out.push({ question: q.id, text: q.text, engine: e === 'google' ? e : `${e} memory`, measured: false, why: err.message.slice(0, 200) }); }
    }));
    return out;
  }
}
const flat = (b) => (b ?? []).map((x) => [x.snippet, flat(x.list ?? x.text_blocks)].filter(Boolean).join('\n')).join('\n').trim();
/** Named in how many of the answers that were measured, by engine. */
export function tally(readings) { const t = {}; for (const r of readings.filter((x) => x.measured)) { const e = (t[r.engine] ??= { asked: 0, named: 0, cited: 0, competitors: {} }); e.asked++; e.named += r.named; e.cited += r.cited; for (const c of r.competitors) e.competitors[c] = (e.competitors[c] ?? 0) + 1; } return t; }
