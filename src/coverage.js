// Which of the site's own pages answers a question, found by plain word search. An agent then reads the best ones and judges.
import { indexable } from './crawl.js'; import { wordsOf } from './links.js';
const STOP = new Set('a an and are as at be by for from has have how i in is it its me my of on or our that the their this to was we what when where which who why will with you your should can do does best good need well work works across'.split(' ')), root = (w) => w.replace(/(ies)$/, 'y').replace(/(sses|shes|ches|xes)$/, (m) => m.slice(0, -2)).replace(/([^s])s$/, '$1').replace(/(ing|ed)$/, '').replace(/([a-z]{2}[^aeiou])e$/, '$1');
const said = (t) => new Map(wordsOf(t).filter((w) => !STOP.has(w)).map((w) => [root(w), w])), terms = (t) => wordsOf(t).filter((w) => !STOP.has(w)).map(root);
export function index(c) {
  const docs = indexable(c).filter((p) => !/\/(html-)?sitemap\/?$/i.test(p.url)).map((p) => { const count = new Map(), all = [...terms(p.text), ...Array(4).fill(terms(p.title)).flat(), ...Array(2).fill(terms(p.headings.map((h) => h.text).join(' '))).flat()]; for (const w of all) count.set(w, (count.get(w) ?? 0) + 1); return { p, count, len: all.length || 1 }; });
  const df = new Map(); for (const d of docs) for (const w of d.count.keys()) df.set(w, (df.get(w) ?? 0) + 1); const mean = docs.reduce((n, d) => n + d.len, 0) / (docs.length || 1);
  return { docs, idf: (w) => Math.log(1 + (docs.length - (df.get(w) ?? 0) + 0.5) / ((df.get(w) ?? 0) + 0.5)), mean };
}
/** The pages that say most about these words, with the passage that comes closest. */
export function searchOwn(c, question, most = 4, ix = index(c)) {
  const asked = said(question), q = [...asked.keys()]; return ix.docs.map((d) => ({ d, score: q.reduce((n, w) => { const f = d.count.get(w) ?? 0; return n + ix.idf(w) * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.len / ix.mean)); }, 0) })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, most).map(({ d }) => {
    let best = '', top = -1; for (const line of d.p.text.split('\n')) { if (line.length < 30) continue; const t = new Set(terms(line)), n = q.filter((w) => t.has(w)).length / q.length; if (n > top) { top = n; best = line; } }
    return { url: d.p.url, title: d.p.title, words: d.p.words, passage: best.slice(0, 500), words_missing: q.filter((w) => !d.count.has(w)).map((w) => asked.get(w)) };
  });
}
