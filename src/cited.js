// The pages behind the AI answers that left this business out: who runs each one, who it names, and whether a newcomer could get onto it. Plain code opens and counts them, no AI.
import { names } from './listen.js'; import { domainOf, sameSite } from './web.js';
const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** True when the page belongs to one of these companies. Matched on the first word of the name. */
export const ownedBy = (url, companies) => { const host = plain(domainOf(url)); return companies.find((c) => { const k = plain(c.split(/\s+/)[0]), whole = plain(c); return (whole.length >= 4 && host.includes(whole)) || (k.length >= 5 && host.startsWith(k)); }); };
/** One address for a page, however the assistant wrote it. Only the parts of a query that choose the page are kept. */
export function oneAddress(raw) { const u = new URL(raw); u.hash = ''; for (const k of [...u.searchParams.keys()]) if (!/^(v|id|p|q|page|article|story_fbid)$/i.test(k)) u.searchParams.delete(k); return u.href.replace(/\?$/, ''); }
const NOT_PAGES = /^((www\.)?(chatgpt|openai|google|bing)\.com|gemini\.google\.com)$/;
export async function cited(web, readings, site, { most = 24, note = () => {} } = {}) {
  const pages = new Map(), rivals = site.competitors ?? [], others = [...new Set(readings.flatMap((r) => r.brands ?? r.strangers ?? []))].filter((b) => ![site.name, ...(site.aliases ?? [])].some((n) => names(b, n)));
  for (const r of readings.filter((x) => x.measured && !x.named)) for (const url of new Set(r.sources.flatMap((s) => { try { return [oneAddress(s)]; } catch { return []; } }))) {
    if (sameSite(url, site.domain) || NOT_PAGES.test(new URL(url).hostname)) continue; const key = url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
    if (!pages.has(key)) pages.set(key, { url, questions: [], answers: 0, engines: [] }); const p = pages.get(key); p.answers++; if (!p.questions.includes(r.question)) p.questions.push(r.question); if (r.engine && !p.engines.includes(r.engine)) p.engines.push(r.engine);
  }
  // a company's front page or product page is about that company alone, so nobody else can get onto it
  const all = [...pages.values()].map((p) => { const by = ownedBy(p.url, [...rivals, ...others]), path = new URL(p.url).pathname, front = path === '/' || (by && path.split('/').filter(Boolean).length < 2 && !/best|top|tools|vs|versus|alternatives|compar|list|guide/i.test(path)); return { ...p, owner: ownedBy(p.url, rivals) ?? (front ? by ?? domainOf(p.url) : null), ...(!front && by && !ownedBy(p.url, rivals) ? { vendor: by } : {}) }; }).sort((a, b) => !!a.owner - !!b.owner || b.answers - a.answers || b.questions.length - a.questions.length);
  const open = all.filter((p) => !p.owner).slice(0, most); if (open.length) note('sources', `Opens the ${open.length} pages AI cited where you were left out`);
  await Promise.all(open.map(async (p) => {
    try { const r = await web.read({ url: p.url }), text = web.text(p.url); if (r.status || text.length < 200) p.why = r.note ?? 'Too little text to read.'; else { p.opened = true; p.named = [site.name, ...(site.aliases ?? []), site.domain].some((n) => names(text, n)); p.competitors = rivals.filter((c) => names(text, c)); p.names = p.competitors.length + others.filter((b) => !rivals.some((c) => names(b, c) || names(c, b)) && names(text, b)).length; } }
    catch (e) { p.why = e.message.slice(0, 120); }
  }));
  return [...open, ...all.filter((p) => p.owner).slice(0, 12)];
}
/** Pages that compare businesses like this one, and leave this one out: the places worth getting onto. */
export const missingFrom = (pages) => pages.filter((p) => !p.owner && p.opened && !p.named && p.names >= 2).sort((a, b) => b.answers - a.answers || b.names - a.names);
