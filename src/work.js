// The orders on the owner's desk, from a proposal to proof that it is live. What can be checked by looking at the site is checked by code.
import { inspect } from './health.js'; import { linkMap } from './links.js'; import { readable } from './crawl.js'; import { names } from './listen.js';
export const STATES = { proposed: 'Waiting for you', approved: 'Approved, not live yet', live: 'Live', refused: 'Refused' };
export const NEXT = { approve: ['proposed'], refuse: ['proposed', 'approved'], change: ['proposed', 'approved'], live: ['approved', 'proposed'], reopen: ['refused', 'live', 'approved'] };
const WORDS = ['title', 'why', 'reason', 'where', 'steps', 'draft', 'text', 'swaps', 'replaces', 'links', 'before', 'places', 'check', 'claims', 'objections', 'letters'], only = (w) => Object.fromEntries(WORDS.filter((k) => w[k] !== undefined).map((k) => [k, w[k]])), without = (w) => Object.fromEntries(Object.entries(w).filter(([k]) => !WORDS.includes(k)));
/** A new version keeps the one before it, so no rewrite is ever a loss. */
export const reworded = (w, next, words) => ({ ...w, ...next, claims: undefined, objections: undefined, seen: undefined, changed: words, earlier: only(w) });
/** The version before, and the newer one kept in its place. */
export const swapBack = (w) => { if (!w.earlier) throw new Error('There is no earlier version.'); return { ...without(w), ...w.earlier, seen: undefined, earlier: only(w) }; };
export const TO = { approve: 'approved', refuse: 'refused', live: 'live', reopen: 'proposed' };
const flat = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Looks for one order on the site. Returns { done, total, note }, or null when looking cannot tell. */
export function found(item, c, issues = null) {
  const k = item.check; if (!k || !c) return null; const pages = new Map(readable(c).map((p) => [p.url, p])), at = (u) => pages.get(c.alias[u] ?? u);
  const tell = (list, test, what) => { const seen = list.filter((x) => test(x) !== undefined); if (!seen.length) return null; const done = seen.filter(test).length; return { done, total: seen.length, note: `${done} of ${seen.length} ${what}`, left: seen.filter((x) => !test(x)).slice(0, 12).map((x) => x.words ? `The link on "${x.words}"` : x.url) }; };
  if (k.kind === 'links') { const m = linkMap(c); return tell(k.links, (l) => { const p = at(l.from); return p ? p.links.some((x) => x.where === 'body' && m.final(x.to) === m.final(l.to)) : undefined; }, 'links are in place'); }
  if (k.kind === 'meta') return tell(k.pages, (x) => { const p = at(x.url); return p ? (!x.title || flat(p.title) === flat(x.title)) && (!x.description || flat(p.description) === flat(x.description)) : undefined; }, 'pages have the new lines');
  if (k.kind === 'markup') return tell(k.blocks, (x) => { const p = at(x.url); return p ? p.markup.some((m) => m.type.split(', ').includes(x.type)) : undefined; }, 'pages carry the new structured data');
  if (k.kind === 'rules') { const now = new Map((issues ?? inspect(c)).map((i) => [i.rule, new Set(i.pages.map((p) => p.url))])); return tell(k.places, (x) => (now.get(x.rule)?.has(x.url) ? false : at(x.url) || c.pages.some((p) => p.url === x.url) || x.rule === 'no-sitemap' ? true : undefined), 'places are fixed'); }
  if (k.kind === 'named') return tell(k.pages.map((url) => ({ url })), (x) => { const p = at(x.url); return p ? k.names.some((n) => names(p.whole ?? p.text, n)) : undefined; }, k.pages.length > 1 ? 'pages name you' : 'page names you');
  if (k.kind === 'words') { if (!k.lines.length && !k.swaps?.length) return null; const p = at(k.url); if (!p) return k.fresh && c.not_crawled.limit === 0 ? { done: 0, total: 1, note: 'The page is not there yet' } : null; const text = flat(p.whole ?? p.text); if (k.swaps?.length) return swapped(k, text); const n = k.lines.filter((l) => text.includes(flat(l))).length, yes = n >= Math.ceil(k.lines.length / 2); return { done: +yes, total: 1, note: yes ? 'The new words are on the page' : 'The new words are not on the page yet', left: yes ? [] : k.lines.filter((l) => !text.includes(flat(l))).slice(0, 3).map((l) => `Not there yet: "${l}"`) }; }
  return null;
}
/** Words that were to change: the new ones are there, and the old ones are gone. */
const swapped = (k, text) => { const has = (s) => !s || ` ${text} `.includes(` ${flat(s)} `), done = k.swaps.filter((s) => has(s.next) && (flat(s.next).includes(flat(s.now)) || !has(s.now))).length + (k.lines.length ? +(k.lines.filter(has).length >= Math.ceil(k.lines.length / 2)) : 0), total = k.swaps.length + +!!k.lines.length, lost = k.swaps.filter((s) => s.next && !has(s.now) && !has(s.next)).length; return { done, total, note: `${done} of ${total} changes are on the page`, ...(lost ? { moved: lost } : {}), left: [...k.swaps.flatMap((s) => (has(s.next) && (flat(s.next).includes(flat(s.now)) || !has(s.now)) ? [] : [has(s.now) ? `Still there: "${s.now}"` : `Not there yet: "${s.next}"`])), ...k.lines.filter((l) => !has(l)).slice(0, 2).map((l) => `Not there yet: "${l}"`)] }; };
/** The pages one has to open to see whether an order is live. Rules about the whole site need a whole walk. */
export const where = (item) => { const k = item.check; return !k || k.kind === 'rules' ? null : [...new Set({ links: () => k.links.map((l) => l.from), meta: () => k.pages.map((p) => p.url), markup: () => k.blocks.map((b) => b.url), words: () => [k.url], named: () => k.pages }[k.kind]())]; };
/** What a piece of work touches, as short keys. Two pieces that share one are the same job, whoever brought it. */
const door = (u) => { try { const x = new URL(/^https?:/.test(u) ? u : `https://${u}`); return `${x.hostname.replace(/^www\./, '')}${x.pathname.replace(/\/$/, '')}`.toLowerCase(); } catch { return String(u).toLowerCase(); } };
export function touches(x) {
  const k = x.check, own = !k ? [] : { links: () => k.links.map((l) => `link ${door(l.from)} ${door(l.to)}`), meta: () => k.pages.map((p) => `meta ${door(p.url)}`), markup: () => k.blocks.map((b) => `markup ${door(b.url)} ${b.type}`), rules: () => k.places.map((p) => `rule ${p.rule} ${door(p.url)}`), named: () => [], words: () => [...(k.swaps ?? []).map((s) => `words ${door(k.url)} ${flat(s.now)}`), ...k.lines.map((l) => `words ${door(k.url)} ${flat(l)}`)] }[k.kind]();
  return new Set([...own, ...others(x).map((u) => `place ${door(u)}`)]);
}
/** The pages of other people a piece of work wants to get onto. */
const others = (x) => (!['sources', 'outreach'].includes(x.who) ? [] : x.letters?.length ? [...new Set(x.letters.map((l) => l.page))] : (`${x.where}`.match(/https?:\/\/[^\s,;)"']+/g) ?? []).slice(0, 1));
/** A place on somebody else's page is checked by looking whether that page names the business. */
export const sighted = (x, site) => { const pages = x.check || !site ? [] : others(x); return pages.length ? { ...x, check: { kind: 'named', pages, names: [site.name, ...(site.aliases ?? []), site.domain].filter(Boolean) } } : x; };
/** The one in the list that already does this job, if any. */
export const twin = (x, list) => { const mine = touches(x); return mine.size ? list.find((y) => { for (const t of touches(y)) if (mine.has(t)) return true; return false; }) : undefined; };
/** A few longer lines of a draft, enough to recognise it on a page after small edits. */
export const marks = (draft, now = '') => String(draft).split(/\n+|(?<=[.!?])\s+/).map((l) => l.replace(/[#*_`>|[\]]|\(https?:[^)]*\)/g, ' ').trim()).filter((l) => l.split(/\s+/).length >= 7 && !flat(now).includes(flat(l))).slice(0, 10);
