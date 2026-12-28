// Walks one website the way a crawler does and writes down what is really on each page. No AI: every number here was measured.
import { createHash } from 'node:crypto';
import { get, textFrom, decode, sameSite } from './web.js';
import { allowed } from './access.js';

const SKIP = /\.(?:png|jpe?g|gif|webp|svg|ico|css|js|mjs|json|xml|pdf|zip|gz|mp[34]|webm|woff2?|ttf|dmg|exe|csv|txt)$/i;
const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m ? decode(m[1] ?? m[2] ?? m[3] ?? '').trim() : undefined; };
const metaOf = (html, name) => { for (const m of html.matchAll(/<meta\b[^>]*>/gi)) if ((attr(m[0], 'name') ?? attr(m[0], 'property') ?? '').toLowerCase() === name) return attr(m[0], 'content'); };
const flat = (html) => textFrom(html).replace(/\s+/g, ' ').trim();

/** One address for one page: no fragment, no tracking tags, no doubled slash at the end. */
export function tidy(raw, base) {
  try {
    const u = new URL(raw, base); if (!/^https?:$/.test(u.protocol)) return null; u.hash = ''; u.protocol = 'https:';
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|source$)/i.test(k)) u.searchParams.delete(k);
    u.searchParams.sort(); if (u.pathname !== '/') u.pathname = u.pathname.replace(/\/+$/, ''); return u.href;
  } catch { return null; }
}

/** Everything the family needs to know about a page, read from its HTML. */
export function readPage(html, url) {
  const clean = html.replace(/<!--[\s\S]*?-->/g, ' '), frame = [];
  const body = (/<body\b[^>]*>([\s\S]*)/i.exec(clean)?.[1] ?? clean).replace(/<(header|nav|footer|aside)\b[\s\S]*?<\/\1>/gi, (x) => { frame.push(x); return '\n'; });
  const linksIn = (part, where) => [...part.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map((m) => ({ href: attr(m[1], 'href'), text: (flat(m[2]) || attr(m[1], 'aria-label') || attr(/<img\b[^>]*>/i.exec(m[2])?.[0] ?? '', 'alt') || '').slice(0, 120), nofollow: /nofollow/i.test(attr(m[1], 'rel') ?? ''), where })).filter((l) => l.href && !/^(#|mailto:|tel:|javascript:|data:)|\/cdn-cgi\//i.test(l.href)).map(({ href, ...l }) => ({ to: tidy(href, url), ...l })).filter((l) => l.to);
  const markup = [], broken = [];
  for (const m of clean.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) try { const v = JSON.parse(m[1]); for (const x of [v].flat()) markup.push(...(x?.['@graph'] ?? [x])); } catch (e) { broken.push(e.message.slice(0, 120)); }
  const images = [...clean.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]), text = textFrom(body), canonical = [...clean.matchAll(/<link\b[^>]*>/gi)].find((m) => /^canonical$/i.test(attr(m[0], 'rel') ?? ''))?.[0];
  return {
    title: flat(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(clean)?.[1] ?? ''), description: metaOf(clean, 'description') ?? '', robots: (metaOf(clean, 'robots') ?? '').toLowerCase(), canonical: canonical ? tidy(attr(canonical, 'href') ?? '', url) : null,
    lang: attr(/<html\b[^>]*>/i.exec(clean)?.[0] ?? '', 'lang') ?? '', headings: [...clean.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => ({ level: +m[1], text: flat(m[2]).slice(0, 160) })).slice(0, 80),
    text: text.slice(0, 24_000), words: text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length, links: [...linksIn(body, 'body'), ...frame.flatMap((f) => linksIn(f, 'menu'))].slice(0, 3000),
    markup: markup.filter(Boolean).map((x) => ({ type: [x['@type']].flat().join(', '), keys: Object.keys(x).slice(0, 40), name: typeof x.name === 'string' ? x.name.slice(0, 120) : undefined })).slice(0, 30), broken_markup: broken,
    images: images.length, images_without_alt: images.filter((t) => attr(t, 'alt') === undefined).length, og: !!metaOf(clean, 'og:title'), scripts: (clean.match(/<script\b/gi) ?? []).length,
    dates: [...new Set([...clean.matchAll(/"date(?:Published|Modified)"\s*:\s*"([^"]+)/g)].map((m) => m[1]).concat([...clean.matchAll(/<time\b[^>]*datetime=["']([^"']+)/gi)].map((m) => m[1])))].slice(0, 4), author: /"author"\s*:|rel=["']author|class=["'][^"']*\b(author|byline)\b/i.test(clean),
  };
}

async function sitemaps(origin, robots, open) {
  const start = [...robots.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map((m) => m[1]), queue = start.length ? start : [`${origin}/sitemap.xml`], done = new Set(), urls = new Set(), problems = [];
  while (queue.length && done.size < 12 && urls.size < 3000) {
    const at = queue.shift(); if (done.has(at)) continue; done.add(at);
    try {
      const r = await open(at); if (r.status !== 200 || !/<(urlset|sitemapindex)\b/i.test(r.html)) { problems.push(`${at} answered ${r.status} without a sitemap in it`); continue; }
      const locs = [...r.html.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map((m) => decode(m[1]));
      if (/<sitemapindex\b/i.test(r.html)) queue.push(...locs); else for (const l of locs) { const t = tidy(l); if (t) urls.add(t); }
    } catch (e) { problems.push(`${at}: ${e.message.slice(0, 100)}`); }
  }
  return { found: urls.size > 0, files: [...done], urls: [...urls], problems };
}

/**
 * Crawls up to `max` pages, a few at a time, and keeps to robots.txt.
 * The home page and what it links to come first, then the sitemap, then everything deeper.
 */
export async function crawl(domain, { max = 80, ignore = [], focus = [], open = get, note = () => {}, atOnce = 4 } = {}) {
  const home = await open(`https://${domain}/`), root = tidy(home.url), origin = new URL(home.url).origin; let robots = '', robotsState = 'missing';
  try { const r = await open(`${origin}/robots.txt`); if (r.status === 200 && !/<html/i.test(r.html.slice(0, 400))) { robots = r.html; robotsState = 'read'; } else if (r.status >= 500) robotsState = 'unreadable'; } catch { robotsState = 'unreadable'; }
  const map = await sitemaps(origin, robots, open), pages = new Map(), alias = new Map(), queued = new Set(), lines = [[], [], [], []], left = { robots: [], limit: 0 };
  const wanted = (u) => u && sameSite(u, domain) && !SKIP.test(new URL(u).pathname) && !ignore.some((x) => new URL(u).pathname.startsWith(x));
  const add = (u, line) => { if (!wanted(u) || queued.has(u)) return; queued.add(u); lines[new URL(u).host.replace(/^www\./, '') === new URL(origin).host.replace(/^www\./, '') || focus.length && line === 0 ? line : 3].push(u); };
  // Every host has its own robots.txt and its own sitemap, so a subdomain is never judged by the main site's rules.
  const hosts = new Map([[origin, Promise.resolve(robots)]]), rulesOf = (u) => { const at = new URL(u).origin; if (!hosts.has(at)) hosts.set(at, open(`${at}/robots.txt`).then(async (r) => { const t = r.status === 200 && !/<html/i.test(r.html.slice(0, 400)) ? r.html : '', more = await sitemaps(at, t, open).catch(() => null); if (more?.found) { map.files.push(...more.files); for (const x of more.urls) if (!map.urls.includes(x)) { map.urls.push(x); add(x, 1); } } return t; }, () => '')); return hosts.get(at); };
  const texts = { [origin]: robots }, visit = async (u) => { const rules = await rulesOf(u); texts[new URL(u).origin] = rules; if (!allowed(rules, 'Perpetua', new URL(u).pathname)) { left.robots.push(u); return; } keep(u, await open(u)); };
  const keep = (asked, r) => {
    const url = tidy(r.url); alias.set(asked, url); if (pages.has(url)) return;
    const p = { url, status: r.status, first_status: r.first ?? r.status, hops: r.via?.length ?? 0, ms: r.ms ?? 0, bytes: r.html.length };
    if (!sameSite(url, domain)) { pages.set(asked, { ...p, url: asked, left_site: url }); return; }
    if (r.status < 400 && /html/i.test(r.type)) { Object.assign(p, readPage(r.html, url)); p.noindex = /noindex|none/.test(p.robots) || /noindex/i.test(r.header_robots ?? ''); p.print = createHash('sha1').update(p.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')).digest('hex').slice(0, 16); }
    else if (r.status < 400) p.other = r.type;
    pages.set(url, p); for (const l of p.links ?? []) if (!l.nofollow) add(l.to, url === root ? 0 : 2);
  };
  queued.add(root); keep(root, home); for (const f of focus) add(tidy(f, origin), 0); for (const u of map.urls) add(u, 1);
  note('site', `Finds ${map.urls.length ? `${map.urls.length} pages in the sitemap` : 'no sitemap'} and starts walking the site`);
  let busy = 0, turn = 0; const failed = [];
  await new Promise((finish) => {
    const next = () => {
      while (busy < atOnce && pages.size + failed.length + busy < max) {
        const line = lines[0].length ? lines[0] : lines[turn++ % 2 ? 1 : 2].length ? lines[(turn - 1) % 2 ? 1 : 2] : lines[1].length ? lines[1] : lines[2].length ? lines[2] : lines[3]; const u = line.shift(); if (!u) break; if (alias.has(u) || pages.has(u)) continue;
        busy++; visit(u).catch((e) => failed.push({ url: u, why: e.message.slice(0, 120) })).finally(() => { busy--; if ((pages.size + failed.length) % 25 === 0) note('site', `Has walked through ${pages.size + failed.length} pages`); next(); });
      }
      if (!busy) finish();
    };
    next();
  });
  left.limit = lines.flat().length;
  return { domain, home: root, origin, at: new Date().toISOString(), robots, robots_of: texts, robots_state: robotsState, sitemap: map, pages: [...pages.values()], alias: Object.fromEntries([...alias].filter(([a, b]) => a !== b)), failed, not_crawled: left };
}
/** Opens a few pages of one website, with the same manners and the same reading as the full walk. */
export async function glance(urls, domain, open = get) { // without a domain, any public page
  const rules = new Map(), alias = {}, pages = new Map(), failed = [], shut = [], rulesOf = (at) => { if (!rules.has(at)) rules.set(at, open(`${at}/robots.txt`).then((r) => (r.status === 200 && !/<html/i.test(r.html.slice(0, 400)) ? r.html : ''), () => '')); return rules.get(at); };
  await Promise.all([...new Set(urls.map((u) => tidy(u)))].filter((u) => u && (!domain || sameSite(u, domain))).slice(0, 20).map(async (u) => { try {
    if (!allowed(await rulesOf(new URL(u).origin), 'Perpetua', new URL(u).pathname)) { shut.push(u); return; } const r = await open(u), url = tidy(r.url); if (url !== u) alias[u] = url;
    if (r.status >= 400) failed.push({ url: u, why: `It answered ${r.status}.` }); else if (/html/i.test(r.type) && (!domain || sameSite(url, domain))) pages.set(url, { url, status: r.status, ...readPage(r.html, url), whole: textFrom(r.html) });
  } catch (e) { failed.push({ url: u, why: e.message.slice(0, 120) }); } }));
  return { pages: [...pages.values()], alias, failed, not_crawled: { limit: 0, robots: shut } };
}
/** Pages a buyer or a search engine should find: they open, and they do not ask to be left out. */
export const readable = (c) => c.pages.filter((p) => p.status === 200 && p.text !== undefined && !p.left_site);
export const indexable = (c) => readable(c).filter((p) => !p.noindex && (!p.canonical || p.canonical === p.url));
