// The map of a website's own links: which pages are buried, which are forgotten, and where a useful link could go. All measured.
import { indexable, readable } from './crawl.js'; import { utility } from './health.js';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), STOP = new Set('a an and are as at be by for from has have how in into is it its of on or our that the their this to vs was we what when where which who why will with you your all any best can do does get new not one out per top use using more most page pages home about'.split(' '));
const GENERIC = /^(click here|here|read more|learn more|more|see more|view|view all|details|this|link|find out more|continue|continue reading|discover|explore|go|open)[\s.>→»]*$/i;
export const wordsOf = (t) => t.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’+#.-]*[\p{L}\p{N}+#]|[\p{L}\p{N}]/gu) ?? [];

export function linkMap(c) {
  const pages = readable(c), ok = new Map(pages.map((p) => [p.url, p])), final = (u) => c.alias[u] ?? u, inn = new Map(pages.map((p) => [p.url, new Map()])), out = new Map();
  for (const p of pages) { const to = new Set(); for (const l of p.links) { const t = final(l.to); if (t === p.url || !ok.has(t)) continue; to.add(t); const seen = inn.get(t).get(p.url) ?? { body: false, texts: [] }; seen.body ||= l.where === 'body'; if (l.text && seen.texts.length < 3) seen.texts.push(l.text); inn.get(t).set(p.url, seen); } out.set(p.url, to); }
  const depth = new Map([[c.home, 0]]), line = [c.home]; while (line.length) { const u = line.shift(); for (const t of out.get(u) ?? []) if (!depth.has(t)) { depth.set(t, depth.get(u) + 1); line.push(t); } }
  let rank = new Map(pages.map((p) => [p.url, 1 / pages.length])); for (let i = 0; i < 25; i++) { const next = new Map(pages.map((p) => [p.url, 0.15 / pages.length])); let lost = 0; for (const p of pages) { const o = out.get(p.url), r = rank.get(p.url); if (!o.size) lost += r; else for (const t of o) next.set(t, next.get(t) + 0.85 * r / o.size); } for (const p of pages) next.set(p.url, next.get(p.url) + 0.85 * lost / pages.length); rank = next; }
  const rows = pages.map((p) => { const from = [...inn.get(p.url)]; return { url: p.url, title: p.title, from: from.length, from_text: from.filter(([, x]) => x.body).length, clicks: depth.get(p.url) ?? null, share: +(rank.get(p.url) * 100).toFixed(2), links_out: out.get(p.url).size, anchors: [...new Set(from.flatMap(([, x]) => x.texts))].slice(0, 6) }; });
  return { rows, inn, out, ok, final };
}
export function linkReport(c) {
  const m = linkMap(c), find = new Set(indexable(c).filter((p) => !utility(p)).map((p) => p.url)), rows = m.rows.filter((r) => find.has(r.url)), complete = c.not_crawled.limit === 0;
  return {
    pages: rows.length, links: [...m.out.values()].reduce((n, s) => n + s.size, 0), complete,
    forgotten: rows.filter((r) => r.from === 0 && r.url !== c.home), // no crawled page links here
    menu_only: rows.filter((r) => r.from > 0 && r.from_text === 0 && r.url !== c.home),
    weak: rows.filter((r) => r.from_text > 0 && r.from_text < 3 && r.url !== c.home).sort((a, b) => a.from_text - b.from_text),
    buried: rows.filter((r) => (r.clicks ?? 0) > 3), dead_ends: rows.filter((r) => r.links_out === 0),
    vague: [...m.ok.values()].flatMap((p) => p.links.filter((l) => l.where === 'body' && GENERIC.test(l.text) && m.ok.has(m.final(l.to))).map((l) => ({ from: p.url, to: m.final(l.to), text: l.text }))).filter((x, i, a) => a.findIndex((y) => y.from === x.from && y.to === x.to) === i),
    strongest: [...rows].sort((a, b) => b.share - a.share).slice(0, 8),
  };
}
const brandless = (t, brand) => t.split(/\s*[|–—·•:]\s*|\s+-\s+/).filter((x) => x && !brand.some((b) => x.toLowerCase() === b.toLowerCase()));
/** Short phrases that name what a page is about, taken from its own title and main heading. */
export function phrases(p, brand = []) {
  const skip = new Set(brand.flatMap((b) => wordsOf(b))), found = new Map();
  for (const part of [p.title, p.headings?.find((h) => h.level === 1)?.text ?? '', decodeURIComponent(new URL(p.url).pathname.split('/').pop() ?? '').replace(/[-_]+/g, ' ')].flatMap((t) => brandless(t, brand))) {
    const w = wordsOf(part); for (let n = Math.min(5, w.length); n >= 2; n--) for (let i = 0; i + n <= w.length; i++) { const g = w.slice(i, i + n); if (STOP.has(g[0]) || /^\d/.test(g[0]) || STOP.has(g.at(-1)) || g.filter((x) => !STOP.has(x) && !skip.has(x) && !/^\d+$/.test(x)).length < 2) continue; found.set(g.join(' '), Math.max(found.get(g.join(' ')) ?? 0, n)); }
  }
  return [...found.keys()];
}
const sentences = (text) => text.split(/\n+|(?<=[.!?])\s+(?=\p{Lu})/u).map((s) => s.trim()).filter((s) => s.length > 40 && s.length < 500 && /[.!?:;]$/.test(s));
/**
 * Places where a page already talks about another page without linking to it: the exact sentence and the words to link.
 * Pages with few links into them come first.
 */
export function linkSpots(c, { brand = [], to, most = 40 } = {}) {
  const m = linkMap(c), idx = indexable(c).filter((p) => !utility(p) && p.url !== c.home), usual = new Map(), of = new Map(idx.map((p) => [p.url, phrases(p, brand)])), row = new Map(m.rows.map((r) => [r.url, r]));
  for (const list of of.values()) for (const x of list) usual.set(x, (usual.get(x) ?? 0) + 1);
  const lines = new Map(readable(c).map((p) => [p.url, sentences(p.text)])), spots = [];
  for (const t of idx) {
    if (to && t.url !== to) continue; const own = of.get(t.url).filter((x) => usual.get(x) <= 2).sort((a, b) => b.split(' ').length - a.split(' ').length);
    for (const s of readable(c)) {
      if (s.url === t.url || utility(s) || m.out.get(s.url)?.has(t.url) && s.links.some((l) => l.where === 'body' && m.final(l.to) === t.url)) continue;
      const linked = s.links.map((l) => l.text.toLowerCase()); let hit = null;
      for (const x of own) { const re = new RegExp(`(?<![\\p{L}\\p{N}])${x.split(' ').map(esc).join('[\\s-]+')}(?:s|es)?(?![\\p{L}\\p{N}])`, 'iu'); for (const line of lines.get(s.url)) { const f = re.exec(line); if (f && !linked.some((a) => a.includes(f[0].toLowerCase()))) { hit = { words: f[0], sentence: line }; break; } } if (hit) break; }
      if (hit) spots.push({ from: s.url, to: t.url, to_title: t.title, ...hit, already: row.get(t.url)?.from_text ?? 0, score: hit.words.split(' ').length * 2 + 6 / (1 + (row.get(t.url)?.from_text ?? 0)) + Math.min(3, row.get(s.url)?.share ?? 0) });
    }
  }
  const per = new Map(); return spots.sort((a, b) => b.score - a.score).filter((x) => { const n = per.get(x.to) ?? 0; per.set(x.to, n + 1); return n < 4; }).slice(0, most).map(({ score, ...x }) => x);
}
/** Is this suggested link real? The words are in a sentence on the page, the target opens, and there is no such link yet. */
export function checkLink(c, { from, to, words, sentence }) {
  const m = linkMap(c), a = m.ok.get(m.final(from)), b = m.ok.get(m.final(to)), flat = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!a) return `${from} was not among the pages crawled today.`; if (!b) return `${to} was not among the pages crawled today.`; if (a === b) return 'A page cannot link to itself.';
  if (!flat(sentence).includes(flat(words))) return `"${words}" is not in the sentence you gave.`; if (!flat(a.text).includes(flat(sentence))) return `That sentence is not on ${from}. Copy it exactly.`;
  if (a.links.some((l) => l.where === 'body' && m.final(l.to) === b.url)) return `${from} already links to ${to} in its text.`; return null;
}
