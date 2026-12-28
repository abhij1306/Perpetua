// What the Site Inspector measures: can AI reach this page, and are the words really in it? Plain code, so the facts are never guessed.
import { get, textFrom } from './web.js';
export const BOTS = [['Googlebot', 'search'], ['Bingbot', 'search'], ['OAI-SearchBot', 'AI search'], ['Claude-SearchBot', 'AI search'], ['PerplexityBot', 'AI search'], ['ChatGPT-User', 'opens pages for a user'], ['Claude-User', 'opens pages for a user'], ['GPTBot', 'training'], ['ClaudeBot', 'training'], ['Google-Extended', 'training']];
/** The longest matching rule wins, and Allow wins a tie, as in RFC 9309. */
export function allowed(robots, bot, path) {
  const groups = []; let g = null, open = false;
  for (const line of robots.split(/\r?\n/)) {
    const m = /^\s*([\w-]+)\s*:\s*([^#]*)/.exec(line); if (!m) continue; const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') { if (!open) { g = { agents: [], rules: [] }; groups.push(g); } g.agents.push(v.toLowerCase()); open = true; }
    else if (k === 'allow' || k === 'disallow') { open = false; if (g && v) g.rules.push({ ok: k === 'allow', v }); }
  }
  const own = groups.filter((x) => x.agents.includes(bot.toLowerCase())), use = own.length ? own : groups.filter((x) => x.agents.includes('*'));
  const hit = use.flatMap((x) => x.rules).filter((r) => new RegExp('^' + r.v.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$$/, '$').replace(/\$(?!$)/g, '\\$')).test(path)).sort((a, b) => b.v.length - a.v.length || b.ok - a.ok)[0];
  return hit ? hit.ok : true;
}
export async function checkAccess(url, open = get) {
  const page = await open(url), u = new URL(page.url); let robots = '', robotsNote = 'read';
  try { const r = await open(`${u.origin}/robots.txt`); if (r.status === 200 && !/<html/i.test(r.html.slice(0, 400))) robots = r.html; else robotsNote = r.status >= 500 ? 'could not be read' : 'there is none, so nothing is blocked by it'; } catch { robotsNote = 'could not be read'; }
  const h = page.html, text = textFrom(h), ld = [...h.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => { try { return JSON.parse(m[1]); } catch { return null; } });
  const meta = (n) => new RegExp(`<meta[^>]+(?:name|property)=["']${n}["'][^>]*>`, 'i').exec(h)?.[0].match(/content=["']([^"']*)/i)?.[1];
  const types = ld.filter(Boolean).flat().flatMap((x) => x['@graph'] ?? [x]).flatMap((x) => x?.['@type'] ?? []);
  return {
    url: page.url, status: page.status, robots_txt: robotsNote,
    crawlers: BOTS.map(([bot, use]) => ({ bot, use, allowed: allowed(robots, bot, u.pathname) })),
    noindex: /noindex/i.test(meta('robots') ?? ''), title: textFrom(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(h)?.[1] ?? ''), description: meta('description') ?? null,
    words_in_html: text.split(/\s+/).filter(Boolean).length, headings: [...h.matchAll(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].slice(0, 25).map((m) => `H${m[1]} ${textFrom(m[2]).replace(/\n/g, ' ')}`),
    markup_types: [...new Set(types)], broken_markup: ld.filter((x) => !x).length, dates: [...new Set([...h.matchAll(/"date(?:Published|Modified)"\s*:\s*"([^"]+)/g)].map((m) => m[1]))].slice(0, 4),
    note: 'robots.txt shows permission only. A firewall can still turn a crawler away, and that cannot be seen from here.',
  };
}
