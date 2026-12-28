// What the page draws for a site's health and links, cut to a size a browser likes.
import { summary } from './health.js';
export const showHealth = (c, issues, past = []) => ({ at: c.at, now: summary(c, issues), issues: issues.map((i) => ({ ...i, pages: i.pages.slice(0, 60), all: i.pages.length })), past });
const short = (l) => l.slice(0, 40);
export const showLinks = (l) => ({ pages: l.pages, links: l.links, complete: l.complete, forgotten: short(l.forgotten), menu_only: short(l.menu_only), weak: short(l.weak), buried: short(l.buried), strongest: l.strongest.slice(0, 10), counts: { forgotten: l.forgotten.length, menu_only: l.menu_only.length, weak: l.weak.length, buried: l.buried.length, vague: l.vague.length } });
