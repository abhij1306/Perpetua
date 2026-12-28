// What people type into Google. Everything comes from DataForSEO's records of Google. Nothing here is guessed.
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs'; import { dirname } from 'node:path';
import { call } from './connectors.js'; import { sameSite } from './web.js';
export const plain = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}.+#&]+/gu, ' ').trim(), DAYS = 14 * 864e5;
const figure = (i) => ({ search: i.keyword, volume: i.keyword_info?.search_volume ?? null, cpc: i.keyword_info?.cpc ?? null, ads: i.keyword_info?.competition_level ?? null, difficulty: i.keyword_properties?.keyword_difficulty ?? null, intent: i.search_intent_info?.main_intent ?? null });
/** DataForSEO's own small purse, in dollars: a cap for each day and one for good. The most a call can cost is set aside first. */
export class Kitty {
  constructor(file, { aDay = +(process.env.DATAFORSEO_A_DAY_USD || 0.5), total = +(process.env.DATAFORSEO_TOTAL_USD || 5), name, today = () => new Date().toISOString().slice(0, 10) } = {}) { Object.assign(this, { file, aDay, total, today, name }); }
  read() { return existsSync(this.file) ? JSON.parse(readFileSync(this.file, 'utf8')) : { total: 0, days: {} }; }
  add(usd, u = this.read(), day = this.today()) { u.total += usd; u.days[day] = (u.days[day] ?? 0) + usd; mkdirSync(dirname(this.file), { recursive: true }); writeFileSync(`${this.file}.new`, JSON.stringify(u)); renameSync(`${this.file}.new`, this.file); }
  left() { const u = this.read(); return Math.max(0, Math.min(this.aDay - (u.days[this.today()] ?? 0), this.total - u.total)); }
  hold(most) { const u = this.read(), day = this.today(); if ((u.days[day] ?? 0) + most > this.aDay || u.total + most > this.total) throw Object.assign(new Error(this.name === 'exa' ? 'The budget for web searches is used up for now.' : 'The DataForSEO budget is used up for now.'), { code: 'spent' }); this.add(most); return (cost) => { if (Number.isFinite(cost)) this.add(cost - most, undefined, day); }; }
}
export class Demand {
  constructor({ dataforseo, kitty, send = call, saved, keep = () => {}, country = 'us', language = 'en', domain, now = Date.now }) { Object.assign(this, { dataforseo, kitty, send, saved: saved ?? {}, keep, country, language, domain, now, known: new Map() }); for (const x of Object.values(this.saved)) if (this.fresh(x)) this.learn(x); }
  fresh(x) { return x && this.now() - x.at < DAYS && x.market === `${this.country}/${this.language}`; }
  /** Every search seen with its source, so an expert can't bring back one it made up. Figures are kept beside it. */
  learn(x) { for (const s of [x.asked, ...(x.searches ?? [])].filter(Boolean)) { const k = plain(s); this.known.set(k, { search: s, ...this.known.get(k), ...(x.rank !== undefined && k === plain(x.asked) ? { rank: x.rank } : {}) }); } for (const f of x.figures ?? []) this.known.set(plain(f.search), { ...this.known.get(plain(f.search)), ...f }); }
  has(search) { return this.known.get(plain(search)); }
  async once(key, get) { const old = this.saved[key]; if (this.fresh(old)) return old; const x = { ...(await get()), at: this.now(), market: `${this.country}/${this.language}` }; this.saved[key] = x; for (const [k, v] of Object.entries(this.saved)) if (!this.fresh(v)) delete this.saved[k]; this.learn(x); this.keep('searches', this.saved); return x; }
  /** DataForSEO Labs. One task costs about $0.012 and $0.00012 for each search it returns. */
  async labs(path, body, most) { return ((await this.ask(`dataforseo_labs/google/${path}/live`, body, 0.015 + 0.00012 * most))?.items ?? []); }
  async ask(path, body, most, ms = 90_000) { // a call that is given up on still counts as paid
    if (!this.dataforseo) throw new Error('This needs DataForSEO, and it is not connected.'); const settle = this.kitty.hold(most), where = { location_name: new Intl.DisplayNames(['en'], { type: 'region' }).of(this.country.toUpperCase()), language_code: this.language };
    const r = await this.send(`${this.dataforseo}/v3/${path}`, { body: [{ ...body, ...where }], ms }); settle(r.cost); const t = r.tasks?.[0]; if (t?.status_code !== 20000) throw new Error(`DataForSEO: ${t?.status_message ?? r.status_message ?? 'no answer'}`); return t.result?.[0];
  }
  /** Real searches that contain a seed, most searched first. DataForSEO's looser "ideas" were tried and are mostly noise. */
  async ideas(seeds, most = 40) {
    const list = [...new Set(seeds.map(plain))].filter(Boolean), got = await Promise.allSettled(list.map((s) => this.once(`around:${s}:${most}`, async () => ({ figures: (await this.labs('keyword_suggestions', { keyword: s, limit: most, include_seed_keyword: true, order_by: ['keyword_info.search_volume,desc'] }, most)).map(figure) })))), good = got.filter((g) => g.status === 'fulfilled');
    if (!good.length) throw got[0]?.reason ?? new Error('Give at least one seed.'); const all = new Map(); for (const g of good) for (const x of g.value.figures) { const k = plain(x.search).split(' ').map((w) => (w.length > 3 ? w.replace(/(?<!s)s$/, '') : w)).join(' '); if ((all.get(k)?.volume ?? -1) < (x.volume ?? 0)) all.set(k, x); } return { found: Object.fromEntries(list.map((s, i) => [s, got[i].status === 'fulfilled' ? got[i].value.figures.length : got[i].reason.message])), figures: [...all.values()].sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0)) };
  }
  /** What this website is already found for, with its place on Google. */
  ranked() { return this.once('ranked', async () => ({ figures: (await this.labs('ranked_keywords', { target: this.domain, limit: 60, order_by: ['keyword_data.keyword_info.search_volume,desc'] }, 60)).map((i) => ({ ...figure(i.keyword_data), rank: i.ranked_serp_element?.serp_item?.rank_group ?? null, url: i.ranked_serp_element?.serp_item?.url ?? null })) })); }
  /** The first page of Google today for one search: who is on it, and where this website stands. */
  page(q) { return this.once(`page:${plain(q)}`, async () => { const items = (await this.ask('serp/google/organic/live/advanced', { keyword: q, depth: 10 }, 0.006))?.items ?? [], top = items.filter((i) => i.type === 'organic').slice(0, 10).map((o) => ({ place: o.rank_group, title: o.title, url: o.url })), words = (type) => (items.find((i) => i.type === type)?.items ?? []).map((x) => x.title ?? x).filter((x) => typeof x === 'string').slice(0, 8); return { asked: q, top, rank: top.find((o) => sameSite(o.url, this.domain))?.place ?? null, ai_answer: items.some((i) => i.type === 'ai_overview'), questions: words('people_also_ask'), searches: words('related_searches') }; }); }
  /** Searches a competitor is on Google's first two pages for and this website is not found for at all. */
  gap(rival, name = rival) { return this.once(`gap:${rival}`, async () => { const own = plain(name).split(' ')[0], brand = rival.split('.')[0]; return { figures: (await this.labs('domain_intersection', { target1: rival, target2: this.domain, intersections: false, limit: 60, filters: [['first_domain_serp_element.rank_group', '<=', 20]], order_by: ['keyword_data.keyword_info.search_volume,desc'] }, 60)).map((i) => ({ ...figure(i.keyword_data), rival_place: i.first_domain_serp_element?.rank_group ?? null, rival_page: i.first_domain_serp_element?.url ?? null })).filter((x) => !plain(x.search).includes(brand) && !(own.length > 3 && plain(x.search).includes(own))).slice(0, 40) }; }); }
  /** This website's place among Google's first 50 for one search, today. Never from the cache: it is what later proof is measured against. */
  async place(q) { const items = (await this.ask('serp/google/organic/live/advanced', { keyword: q, depth: 50 }, 0.02))?.items ?? []; if (!items.length) throw new Error('Google showed no results.'); return items.find((i) => i.type === 'organic' && sameSite(i.url, this.domain))?.rank_group ?? null; }
  /** Volumes for searches found elsewhere. Asked once for all of them. */
  async volumes(searches) {
    const need = [...new Set(searches.map(plain))].filter((s) => s.length <= 80 && s.split(' ').length <= 10 && this.known.get(s)?.volume === undefined).slice(0, 60); if (!this.dataforseo || !need.length) return;
    await this.once(`volumes:${need.join('|')}`, async () => { const got = (await this.labs('keyword_overview', { keywords: need }, need.length)).map(figure), by = new Map(got.map((g) => [plain(g.search), g])); return { figures: need.map((s) => by.get(s) ?? { search: this.known.get(s)?.search ?? s, volume: null }) }; });
  }
}
export const STATE = { covered: 'Has its page', weak: 'Page is thin', split: 'Pages compete', missing: 'No page yet' };
/** The map as the other specialists read it. */
export function mapText(m) { return m?.rows?.length ? `What people search for, and which page should answer (keyword research, ${m.date}). ${m.volumes ? 'Volume is searches a month, from DataForSEO.' : 'No search volumes are available, so never state one.'}\n${m.rows.map((r) => `- "${r.search}": ${STATE[r.state]}${r.pages.length ? `, ${r.pages.join(' and ')}` : ''}${r.volume != null ? `, ${r.volume} a month` : ''}${r.difficulty != null ? `, difficulty ${r.difficulty} of 100` : ''}${r.rank ? `, number ${r.rank} on Google` : r.rank === null ? ', not on the first page of Google' : ''}. ${r.why}`).join('\n')}` : 'No keyword research has been done yet.'; }
