// Asking AI what a buyer would ask, and scoring the answer. The scoring is plain code, so two mornings are always compared the same way.
import { call } from './connectors.js';
import { domainOf, sameSite } from './web.js';
/** A name as a pattern. "Acme AI", "Acme.AI" and "AcmeAI" are the same company. */
const esc = (s) => s.trim().split(/[\s.-]+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[ \\u00a0.-]{0,2}') || '(?!)';
/** Where a name first stands in a text, or -1. A brand that is one ordinary word, such as Profound, does not count when the text writes it small. */
export function whereNamed(text, name) {
  if (!name) return -1; const small = /^\p{L}+$/u.test(name.trim()) && name !== name.toLowerCase();
  for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${esc(name)}(?![\\p{L}\\p{N}])`, 'giu'))) if (!small || m[0] !== m[0].toLowerCase()) return m.index; return -1;
}
export const names = (text, name) => whereNamed(text, name) >= 0;
export function score(answer, site) {
  const said = answer.text.replace(/\]\([^)\s]*\)/g, ']'), at = (n) => whereNamed(said, n); // a name inside a link's address is not a recommendation
  const first = (list) => Math.min(...list.map(at).filter((i) => i >= 0), Infinity), us = first([site.name, ...(site.aliases ?? []), site.domain].filter(Boolean));
  const others = (site.competitors ?? []).filter((c) => at(c) >= 0).sort((a, b) => at(a) - at(b));
  return { named: us < Infinity, named_before_competitors: us < Infinity && us <= first(site.competitors ?? []), cited: answer.sources.some((s) => sameSite(s, site.domain)), competitors: others, source_sites: [...new Set(answer.sources.map(domainOf))].filter(Boolean) };
}
/** Companies an answer named that are neither the site nor a competitor on file. */
export const unknown = (brands, site) => brands.filter((b) => ![site.name, ...(site.aliases ?? []), ...(site.competitors ?? [])].some((k) => names(b, k) || names(k, b))).slice(0, 12);
/** Scores a stored answer again, so a change of names or competitors counts for every day alike. */
export const again = (r, site) => (r.measured && r.answer ? { ...r, ...score({ text: r.answer, sources: r.sources ?? [] }, site), ...(r.brands ? { strangers: unknown(r.brands, site) } : r.strangers ? { strangers: unknown(r.strangers, site) } : {}) } : r);
/** A live answer as words: without its pictures, highlight marks and footnote links. */
const tidy = (s) => String(s ?? '').replace(/\\([[\]().:!+#~=&-])/g, '$1').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/`?\s*\[Highlight (start|end)\]\s*`?/gi, ' ').replace(/\[\[\d+\]\]\([^)]*\)/g, '').replace(/\u2060/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
const pages = (list) => [...new Set(list.map((x) => x?.url).filter(Boolean).map((u) => u.replace(/([?&])utm_[^&#]*&?/g, '$1').replace(/[?&](?=#|$)/, '')))];
/** Live answers differ from one asking to the next, so each question is put twice. Asked from memory, once is enough. */
export const TWICE = +(process.env.LIVE_ASKINGS || 2), LIVE = ['chatgpt', 'google'];
export class Ears {
  constructor({ demand, serpapi, mind, budget, send = call }) { Object.assign(this, { demand, serpapi, mind, budget, send }); }
  get wire() { return !!this.demand?.dataforseo; }
  /** What chatgpt.com itself answers today, and the pages it links to. Collected by DataForSEO, not asked from a model's memory. */
  async chatgpt(question) {
    if (!this.wire) throw new Error('ChatGPT can only be asked through DataForSEO, and it is not connected.');
    const r = await this.demand.ask('ai_optimization/chat_gpt/llm_scraper/live/advanced', { keyword: plainly(question) }, 0.005, 170_000), text = tidy(r?.markdown); if (!text) throw new Error('ChatGPT gave no answer to this question.');
    return { engine: 'chatgpt', live: true, model: r.model, text, sources: pages(r.sources ?? []), brands: [...new Set((r.brand_entities ?? []).map((b) => b.title).filter(Boolean))] };
  }
  /** Google's live AI answer, with the pages it cites. SerpApi's few free questions are only the spare. */
  async google(question, { country = 'us', language = 'en', spare = true, wait = 170_000 } = {}) {
    if (this.wire) try {
      const r = await this.demand.ask('serp/google/ai_mode/live/advanced', { keyword: plainly(question) }, 0.005, wait), it = (r?.items ?? []).filter((i) => i.markdown), text = tidy(it.map((i) => i.markdown).join('\n\n')); if (!text) throw new Error('Google gave no AI answer to this question.');
      return { engine: 'google', live: true, text, sources: pages(it.flatMap((i) => i.references ?? [])) };
    } catch (e) { if (!this.serpapi || !spare) throw e; }
    if (!this.serpapi) throw new Error("Google's AI answers are not connected.");
    this.budget.spend('google');
    const r = await this.send(`${this.serpapi}/search?${new URLSearchParams({ engine: 'google_ai_mode', q: question, gl: country, hl: language, output: 'json' })}`, { ms: 90_000 });
    const text = r.reconstructed_markdown || flat(r.text_blocks); if (!text) throw new Error(r.error || 'Google gave no AI answer to this question.');
    if (/^\s*[-*]\s*:/m.test(text)) throw new Error('This copy of the answer came with names missing, so it says nothing about who was named.');
    return { engine: 'google', live: true, text: tidy(text), sources: [...new Set((r.references ?? []).map((x) => x.link).filter(Boolean))] };
  }
  /** Gemini and Claude without web access: what the model remembers. They cite nothing. */
  async gemini(question) { const r = await this.mind.ask('gemini', question); return { engine: 'gemini memory', live: false, model: r.model, text: r.text, sources: [] }; }
  async claude(question) { const r = await this.mind.ask('claude', question); return { engine: 'claude memory', live: false, model: r.model, text: r.text, sources: [] }; }
  get engines() { return [this.wire && 'chatgpt', (this.wire || this.serpapi) && 'google', this.mind.gemini && 'gemini', this.mind.claude && 'claude'].filter(Boolean); }
  /** Asks every tracked question in the same words. A failed question is not measured, and never counts as "not named". */
  async round(site, questions, note = () => {}, engines = this.engines) {
    const out = [];
    await Promise.all(questions.flatMap((q) => engines.flatMap((e) => Array.from({ length: this.wire && LIVE.includes(e) ? TWICE : 1 }, (_, n) => [e, n + 1])).map(async ([e, time]) => {
      if (time === 1) note('listener', `Asks ${{ chatgpt: 'ChatGPT', google: "Google's AI", gemini: 'Gemini', claude: 'Claude' }[e]}${this.wire && LIVE.includes(e) && TWICE > 1 ? ', twice' : ''}: ${q.text}`, 'step');
      try { const a = await this[e](q.text, { ...site, spare: time === 1 }); out.push({ question: q.id, text: q.text, engine: a.engine, model: a.model, time, measured: true, answer: a.text, sources: a.sources, ...score(a, site), ...(a.brands?.length ? { brands: a.brands.slice(0, 30), strangers: unknown(a.brands, site) } : {}) }); }
      catch (err) { if (err.code === 'stopped') throw err; out.push({ question: q.id, text: q.text, engine: LIVE.includes(e) ? e : `${e} memory`, time, measured: false, why: err.message.slice(0, 200) }); }
    })));
    const order = (r) => questions.findIndex((q) => q.id === r.question); return out.sort((a, b) => order(a) - order(b));
  }
}
/** DataForSEO reads % and + in a question as code. */
const plainly = (q) => String(q).slice(0, 1900).replace(/%/g, '%25').replace(/\+/g, '%2B');
const flat = (b) => (b ?? []).map((x) => [x.snippet, flat(x.list ?? x.text_blocks)].filter(Boolean).join('\n')).join('\n').trim();
/** Names ChatGPT put to buyers that are on nobody's list of competitors yet, most often first. */
export function strangers(readings) { const n = {}; for (const r of readings) for (const s of new Set(r.strangers ?? [])) n[s] = (n[s] ?? 0) + 1; return Object.entries(n).sort((a, b) => b[1] - a[1]).filter(([, k]) => k > 1).slice(0, 10); }
/** Named in how many of the answers that were measured, by engine. */
export function tally(readings) { const t = {}; for (const r of readings.filter((x) => x.measured)) { const e = (t[r.engine] ??= { asked: 0, named: 0, cited: 0, competitors: {} }); e.asked++; e.named += r.named; e.cited += r.cited; for (const c of r.competitors) e.competitors[c] = (e.competitors[c] ?? 0) + 1; } return t; }
