// The orders on the owner's desk, from a proposal to proof that it is live. What can be checked by looking at the site is checked by code.
import { inspect } from './health.js'; import { linkMap } from './links.js'; import { readable } from './crawl.js';
export const STATES = { proposed: 'Waiting for you', approved: 'Approved, not live yet', live: 'Live', refused: 'Refused' };
export const NEXT = { approve: ['proposed'], refuse: ['proposed', 'approved'], change: ['proposed', 'approved'], live: ['approved', 'proposed'], reopen: ['refused', 'live'] };
export const TO = { approve: 'approved', refuse: 'refused', live: 'live', reopen: 'proposed' };
const flat = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Looks for one order on the site. Returns { done, total, note }, or null when looking cannot tell. */
export function found(item, c, issues = null) {
  const k = item.check; if (!k || !c) return null; const pages = new Map(readable(c).map((p) => [p.url, p])), at = (u) => pages.get(c.alias[u] ?? u);
  const tell = (list, test, what) => { const seen = list.filter((x) => test(x) !== undefined); if (!seen.length) return null; const done = seen.filter(test).length; return { done, total: seen.length, note: `${done} of ${seen.length} ${what}` }; };
  if (k.kind === 'links') { const m = linkMap(c); return tell(k.links, (l) => { const p = at(l.from); return p ? p.links.some((x) => x.where === 'body' && m.final(x.to) === m.final(l.to)) : undefined; }, 'links are in place'); }
  if (k.kind === 'meta') return tell(k.pages, (x) => { const p = at(x.url); return p ? (!x.title || flat(p.title) === flat(x.title)) && (!x.description || flat(p.description) === flat(x.description)) : undefined; }, 'pages have the new lines');
  if (k.kind === 'markup') return tell(k.blocks, (x) => { const p = at(x.url); return p ? p.markup.some((m) => m.type.split(', ').includes(x.type)) : undefined; }, 'pages carry the new structured data');
  if (k.kind === 'rules') { const now = new Map((issues ?? inspect(c)).map((i) => [i.rule, new Set(i.pages.map((p) => p.url))])); return tell(k.places, (x) => (now.get(x.rule)?.has(x.url) ? false : at(x.url) || c.pages.some((p) => p.url === x.url) || x.rule === 'no-sitemap' ? true : undefined), 'places are fixed'); }
  if (k.kind === 'words') { if (!k.lines.length && !k.swaps?.length) return null; const p = at(k.url); if (!p) return k.fresh && c.not_crawled.limit === 0 ? { done: 0, total: 1, note: 'The page is not there yet' } : null; const text = flat(p.text); if (k.swaps?.length) return swapped(k, text); const n = k.lines.filter((l) => text.includes(flat(l))).length, yes = n >= Math.ceil(k.lines.length / 2); return { done: +yes, total: 1, note: yes ? 'The new words are on the page' : 'The new words are not on the page yet' }; }
  return null;
}
/** Words that were to change: the new ones are there, and the old ones are gone. */
const swapped = (k, text) => { const has = (s) => !s || ` ${text} `.includes(` ${flat(s)} `), done = k.swaps.filter((s) => has(s.next) && (flat(s.next).includes(flat(s.now)) || !has(s.now))).length + (k.lines.length ? +(k.lines.filter(has).length >= Math.ceil(k.lines.length / 2)) : 0), total = k.swaps.length + +!!k.lines.length; return { done, total, note: `${done} of ${total} changes are on the page` }; };
/** A few longer lines of a draft, enough to recognise it on a page after small edits. */
export const marks = (draft, now = '') => String(draft).split(/\n+|(?<=[.!?])\s+/).map((l) => l.replace(/[#*_`>|[\]]|\(https?:[^)]*\)/g, ' ').trim()).filter((l) => l.split(/\s+/).length >= 7 && !flat(now).includes(flat(l))).slice(0, 10);
