// Reading the open web. Every page an agent reads is kept for the morning, so quotes can be checked against it later.
import { lookup } from 'node:dns/promises'; import dns from 'node:dns'; import http from 'node:http'; import https from 'node:https'; import zlib from 'node:zlib';
import { isIP } from 'node:net';
import { call } from './connectors.js';
const UA = 'Perpetua/0.2 (AEO agent; reads public pages)';
const inside = (ip) => /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|2[3-5]\d)\./.test(ip.replace(/^::ffff:/i, '')) || /^(::1?$|f[cd]|fe[89ab]|ff)/i.test(ip);

/** Only public web addresses. Agents choose what to open, so this Sprite's own services must be out of reach. */
export async function publicUrl(raw, find = lookup) {
  const u = new URL(/^https?:/i.test(raw) ? raw : `https://${raw}`), host = u.hostname.replace(/^\[|\]$/g, '');
  if (!/^https?:$/.test(u.protocol) || u.username || (u.port && !['80', '443'].includes(u.port))) throw new Error('Only ordinary web addresses can be opened.');
  if (!host.includes('.') && !isIP(host) || /\.(internal|local|localhost)$/i.test(host)) throw new Error('That address is not on the public web.');
  const ips = isIP(host) ? [host] : (await find(host, { all: true })).map((x) => x.address);
  if (!ips.length || ips.some(inside)) throw new Error('That address is not on the public web.');
  return u;
}
/** Checks the address again at the moment of connecting, so a name can't point somewhere else after it was checked. */
const guarded = (host, o, done) => dns.lookup(host, { ...o, all: true }, (e, list) => { if (e) return done(e); if (!list.length || list.some((x) => inside(x.address))) return done(new Error('That address is not on the public web.')); o.all ? done(null, list) : done(null, list[0].address, list[0].family); });
function open1(u, headers, ms, max) {
  return new Promise((ok, no) => {
    const proxied = !!process.env.NODE_USE_ENV_PROXY, req = (u.protocol === 'http:' ? http : https).get(u, { headers: { ...headers, 'accept-encoding': 'gzip, br' }, ...(proxied ? {} : { lookup: guarded }) }, (res) => {
      const enc = res.headers['content-encoding'], out = enc === 'br' ? res.pipe(zlib.createBrotliDecompress()) : enc === 'gzip' ? res.pipe(zlib.createGunzip()) : res; let size = 0; const parts = [], end = () => { clearTimeout(clock); ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }); req.destroy(); };
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) return end(); out.on('data', (c) => { size += c.length; if (size > max) return end(); parts.push(c); }).on('end', end).on('error', no); res.on('error', no);
    }), clock = setTimeout(() => req.destroy(new Error('The page took too long.')), ms); req.on('error', (e) => { clearTimeout(clock); no(e); });
  });
}
export async function get(raw, { hops = 5, agent = UA, max = 3_000_000 } = {}) {
  let u = await publicUrl(raw), first = 0; const began = Date.now(), via = [];
  for (let n = 0; n <= hops; n++) {
    const res = await open1(u, { 'user-agent': agent, accept: 'text/html,text/plain,*/*' }, 20_000, max);
    const to = res.headers.location; first ||= res.status;
    if (res.status >= 300 && res.status < 400 && to) { via.push(u.href); u = await publicUrl(new URL(to, u).href); continue; }
    return { url: u.href, status: res.status, type: res.headers['content-type'] ?? '', html: res.body.toString('utf8'), first, via, ms: Date.now() - began, header_robots: res.headers['x-robots-tag'] ?? '' };
  }
  throw new Error('Too many redirects.');
}
const names = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', copy: '©', reg: '®', trade: '™' };
export const decode = (s) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => { try { return e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : names[e] ?? m; } catch { return m; } });
export function textFrom(html) {
  return decode(html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<(\/?(p|div|li|h[1-6]|tr|section|article|br|ul|ol|table|header|footer|main|nav|dt|dd|button|a))\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t\r\f\v]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n').trim();
}
/** One name for a page, however its address was written. */
export const same = (url) => String(url).replace(/#.*$/, '').replace(/^http:/i, 'https:').replace(/^https:\/\/www\./i, 'https://').replace(/\/$/, '');
export const domainOf = (u) => { try { return new URL(/^https?:/i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
export const sameSite = (url, domain) => { const d = domainOf(url); return d === domain || d.endsWith(`.${domain}`); };

/** Stands between two extracts of a page, so that no quote can run from one into the next. */
const GAP = 'zzgapzz';
export class Web {
  constructor({ exa, purse, tavily, budget, fetchPage = get, send = call }) { Object.assign(this, { exa, purse, tavily, budget, fetchPage, send, seen: new Map() }); }
  keep(url, text) { const k = same(url); this.seen.set(k, `${this.seen.get(k) ?? ''}\n${text}`); }
  text(url) { return this.seen.get(same(url)) ?? ''; }
  /** Exa first: side by side it found the pages that take suggestions and competitors' own price pages, where Tavily found articles about them. */
  async search({ query, site }) {
    if (!this.exa && !this.tavily) throw new Error('Web search is not connected.');
    if (this.exa) try { const l = await this.viaExa(query, site); if (l.length || !this.tavily) return l; } catch (e) { if (!this.tavily) throw e; }
    this.budget.spend('search');
    const r = await this.send(`${this.tavily}/search`, { body: { query: String(query).slice(0, 380), max_results: 6, search_depth: 'basic', ...(site ? { include_domains: [domainOf(site)] } : {}) } });
    return (r.results ?? []).map((x) => { this.keep(x.url, `${x.title}\n${x.content}`); return { title: x.title, url: x.url, text: (x.content ?? '').slice(0, 500) }; });
  }
  async viaExa(query, site, most = 8) {
    const settle = this.purse.hold(0.007), r = await this.send(`${this.exa}/search`, { body: { query: String(query).slice(0, 380), type: 'auto', numResults: most, contents: { highlights: true }, ...(site ? { includeDomains: [domainOf(site)] } : {}) } }); settle(r.costDollars?.total);
    return (r.results ?? []).map((x) => { const bits = (x.highlights ?? []).flatMap((h) => h.split(/\s*(?:\.{3}|…)\s*/)).filter(Boolean); this.keep(x.url, [x.title, ...bits].join(`\n${GAP}\n`)); return { title: x.title, url: x.url, ...(x.publishedDate ? { published: x.publishedDate.slice(0, 10) } : {}), text: bits.join(' ... ').slice(0, 900) }; });
  }
  async read({ url, from = 0 }) {
    const p = await this.fetchPage(url), text = /html|text|json|xml/.test(p.type) ? textFrom(p.html) : '';
    if (p.status >= 400) return { url: p.url, status: p.status, note: 'The page did not open.' };
    this.keep(p.url, text); if (p.url !== url) this.keep(url, text);
    const at = Math.max(0, +from || 0), links = at ? undefined : [...new Set([...p.html.matchAll(/<a\b[^>]*href=["']([^"'#]+)/gi)].map((m) => { try { return new URL(decode(m[1]), p.url).href; } catch { return ''; } }).filter((u) => u.startsWith('http') && sameSite(u, domainOf(p.url))))].slice(0, 40);
    return { url: p.url, text: text.slice(at, at + 7000), ...(text.length > at + 7000 ? { more_from: at + 7000 } : {}), ...(text.length < 200 ? { note: 'Almost no text in the HTML. An AI crawler that does not run JavaScript would see this too.' } : {}), links };
  }
  /** Looks for words in every page opened this morning, and returns the exact text around them. */
  find(words) {
    const keys = String(words).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [], out = [];
    for (const [url, text] of this.seen) if (/^https?:/.test(url)) for (const line of text.split('\n')) { const l = line.toLowerCase(), hits = keys.filter((k) => l.includes(k)).length; if (keys.length && hits / keys.length >= 0.5) out.push({ url, text: line.trim().slice(0, 400), hits }); }
    return out.sort((a, b) => b.hits - a.hits).slice(0, 8).map(({ url, text }) => ({ url, text }));
  }
  /** True when this quote really is on a page that was opened this morning. With "..." in it, every piece must be there. */
  saw(url, quote) {
const flat = (s) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), parts = String(quote ?? '').split(/\s*(?:\.{3}|…)\s*/).map(flat).filter(Boolean);
    const page = this.seen.get(same(url)), text = page && flat(page); return !!text && parts.length > 0 && parts.every((q) => (q.length >= 6 || parts.length > 1) && text.includes(q)) && parts.join('').length >= 6;
  }
}
