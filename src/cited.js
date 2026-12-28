// The pages Google's AI cited in answers that left this business out: who each one mentions. Plain code opens and counts them, no AI.
import { names } from './listen.js'; import { domainOf, sameSite } from './web.js';
const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** True when the page belongs to a competitor, so nobody else can get onto it. Matched on the first word of the name. */
export const ownedBy = (url, competitors) => { const host = plain(domainOf(url)); return competitors.find((c) => { const k = plain(c.split(/\s+/)[0]), whole = plain(c); return (whole.length >= 4 && host.includes(whole)) || (k.length >= 5 && host.startsWith(k)); }); };
export async function cited(web, readings, site, { most = 8, note = () => {} } = {}) {
  const pages = new Map();
  for (const r of readings.filter((x) => x.measured && !x.named)) for (const u of r.sources) { const url = u.replace(/#.*$/, ''); if (sameSite(url, site.domain)) continue; if (!pages.has(url)) pages.set(url, { url, questions: [] }); if (!pages.get(url).questions.includes(r.question)) pages.get(url).questions.push(r.question); }
  const all = [...pages.values()].map((p) => ({ ...p, owner: ownedBy(p.url, site.competitors ?? []) ?? null })).sort((a, b) => !!a.owner - !!b.owner || b.questions.length - a.questions.length).slice(0, most);
  if (all.length) note('sources', `Opens the ${all.length} pages Google's AI cited where you were left out`);
  await Promise.all(all.map(async (p) => {
    if (p.owner) return;
    try { const r = await web.read({ url: p.url }), text = web.text(p.url); if (r.status || text.length < 200) p.why = r.note ?? 'Too little text to read.'; else { p.opened = true; p.named = [site.name, ...(site.aliases ?? []), site.domain].some((n) => names(text, n)); p.competitors = (site.competitors ?? []).filter((c) => names(text, c)); } }
    catch (e) { p.why = e.message.slice(0, 120); }
  }));
  return all;
}
