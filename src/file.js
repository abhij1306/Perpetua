// The case file for one run: what has been measured today, shared by everyone, measured once.
import { crawl } from './crawl.js'; import { inspect, summary } from './health.js'; import { linkReport, linkMap } from './links.js'; import { index, searchOwn } from './coverage.js'; import { cited } from './cited.js'; import { domainOf } from './web.js'; import { rivalsOf } from './settings.js';
const once = (o, k, f) => (o[k] ??= f().catch((e) => { delete o[k]; throw e; }));
export class CaseFile {
  constructor({ site, set, web, ears, note, demand, saved = {}, keep = () => {}, walk = crawl }) { Object.assign(this, { site, set, web, ears, note, demand, saved, keep, walk, doing: {} }); this.rivals = rivalsOf(set.rivals); }
  /** For the plain-code parts that look for names in a text. */
  get who() { return { ...this.site, competitors: this.rivals.map((r) => r.name), country: this.set.country, language: this.set.language }; }
  crawl() { return once(this.doing, 'crawl', async () => {
    const fresh = this.saved.crawl && Date.now() - Date.parse(this.saved.crawl.at) < 6 * 36e5 ? this.saved.crawl : null; if (fresh) this.note('site', `Uses today's walk of ${fresh.pages.length} pages`);
    const c = fresh ?? await this.walk(this.site.domain, { max: this.set.pages, ignore: this.set.ignore, focus: this.set.focus, note: this.note });
    for (const p of c.pages) if (p.text !== undefined) this.web.keep(p.url, `${p.title}\n${p.description}\n${p.headings.map((h) => h.text).join('\n')}\n${p.text}`);
    this.c = c; this.issues = inspect(c); this.health = summary(c, this.issues); this.ix = index(c); if (!fresh) { this.keep('crawl', c); this.note('site', `Walked ${c.pages.length} pages. ${this.issues.length ? `Found ${this.issues.length} kinds of problem` : 'Found nothing wrong'}`); } return c;
  }); }
  async links() { const c = await this.crawl(); return (this.linked ??= linkReport(c)); }
  async linkRows() { const c = await this.crawl(); return (this.rows ??= linkMap(c)); }
  async own(question, most) { const c = await this.crawl(); return searchOwn(c, question, most, this.ix); }
  /** Asks the tracked questions, then opens the pages behind the lost answers. */
  answers(engines) { return once(this.doing, 'answers', async () => {
    const had = this.saved.answers, all = engines ?? this.ears.engines, only = had ? all?.filter((e) => !had.some((r) => r.engine.startsWith(e))) : engines, more = had && !only?.length ? [] : await this.ears.round(this.who, this.site.questions, this.note, only), readings = [...(had ?? []), ...more]; if (had) this.note('listener', 'Uses the answers collected earlier today'); if (more.length && readings.some((r) => r.measured)) this.keep('answers', readings);
    for (const r of readings.filter((x) => x.measured)) this.web.keep(`answer:${r.question}:${r.engine}`, r.answer);
    this.readings = readings; const kept = this.saved.cited; if (had && !more.length && kept?.date === this.site.today) { this.cited = kept.pages; return readings; } this.cited = await cited(this.web, readings, this.who, { note: this.note }); this.keep('cited', { date: this.site.today, pages: this.cited }); return readings;
  }); }
  /** Keyword research outlives a run: each search, the page that should answer it, and how things stand. */
  get map() { return this.mapped ?? this.saved.keywords; }
  setMap(rows) { const fresh = new Set(rows.map((r) => r.search)), old = (this.map?.rows ?? []).filter((r) => !fresh.has(r.search)); this.mapped = { date: this.site.today, volumes: rows.some((r) => r.volume != null) || old.some((r) => r.volume != null), rows: [...rows, ...old].slice(0, 60) }; this.keep('keywords', this.mapped); return this.mapped; }
  /** What changed on competitors' main pages since they were last read. */
  async neighbours() { return once(this.doing, 'rivals', async () => {
    const before = this.saved.rivals ?? {}, next = { ...before }, out = [];
    await Promise.all(this.rivals.slice(0, 6).map(async (r) => {
      const domain = r.domain || before[r.name]?.domain || await this.locate(r.name); if (!domain) { out.push({ name: r.name, note: 'Its website could not be found. Add it in the settings.' }); return; }
      const old = before[r.name]?.pages ?? {}, pages = {}, seen = {};
      const look = async (url) => { const p = await this.web.read({ url }); if (!p.status && p.text.length > 200) { pages[url] = { on: this.site.today, lines: this.web.text(url).split('\n').map((l) => l.trim()).filter((l) => l.length > 25).slice(0, 300) }; seen[url] = p; } return p; };
      try { const home = await look(`https://${domain}/`), price = home.links?.find((l) => /pricing|plans|price/i.test(l)); if (price) await look(price).catch(() => {}); } catch (e) { out.push({ name: r.name, domain, note: `Did not open: ${e.message.slice(0, 80)}` }); return; }
      const changes = Object.entries(pages).filter(([u]) => old[u]).map(([url, p]) => { const a = new Set(old[url].lines), b = new Set(p.lines); return { url, since: old[url].on, added: p.lines.filter((l) => !a.has(l)).slice(0, 12), removed: old[url].lines.filter((l) => !b.has(l)).slice(0, 12) }; }).filter((x) => x.added.length + x.removed.length);
      next[r.name] = { domain, pages: { ...old, ...pages } }; out.push({ name: r.name, domain, first_time: !Object.keys(old).length, read: Object.keys(seen), changes });
    })); this.keep('rivals', next); this.note('rivals', `Read ${out.filter((x) => x.read).length} competitors' pages`); return out;
  }); }
  async locate(name) { try { const key = name.toLowerCase().replace(/[^a-z0-9]/g, ''), hits = await this.web.search({ query: `${name} official website ${this.site.what}` }); return hits.map((h) => domainOf(h.url)).find((d) => key.length > 2 && d.replace(/[^a-z0-9]/g, '').startsWith(key)) ?? null; } catch { return null; } }
}
