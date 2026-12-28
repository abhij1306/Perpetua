// What an owner can change. The page draws its form from this list, and the agents read the same values, so a setting always does something.
import { EXPERTS, FAMILY } from './theme.js'; import { domainOf } from './web.js';
export const GOALS = { ai: 'Get named by AI assistants', search: 'Get found in search', trust: 'Get talked about by others', upkeep: 'Keep the site in good order' };
const lines = (max, each = 200) => (v) => (Array.isArray(v) ? v : String(v ?? '').split('\n')).map((x) => String(x).trim().slice(0, each)).filter(Boolean).slice(0, max);
const words = (max) => (v) => String(v ?? '').trim().slice(0, max), one = (options) => (v) => { if (!(v in options)) throw new Error(`Choose one of: ${Object.keys(options).join(', ')}.`); return v; };
const number = (min, max, whole = true) => (v) => { const n = whole ? Math.round(+v) : +(+v).toFixed(2); if (!Number.isFinite(n) || n < min || n > max) throw new Error(`Choose a number from ${min} to ${max}.`); return n; };
const letters2 = (v) => { const s = String(v ?? '').trim().toLowerCase(); if (!/^[a-z]{2}$/.test(s)) throw new Error('Use a two-letter code, such as us or en.'); return s; };
export const TEAM = { auto: 'When I see a reason', always: 'On every full review', off: 'Never' };
/** scope "site" is kept with one website. scope "house" is for the whole house. */
export const SETTINGS = [
  { key: 'goal', scope: 'site', group: 'Your aim', label: 'What matters most', type: 'choice', options: GOALS, value: 'ai', help: 'Decides which work goes to the top of the pile.', read: one(GOALS) },
  { key: 'goal_words', scope: 'site', group: 'Your aim', label: 'In your own words', type: 'text', value: '', help: 'For example: more sign-ups from agencies in Germany.', read: words(400) },
  { key: 'guidance', scope: 'site', group: 'Your aim', label: 'House rules', type: 'lines', value: [], help: 'One per line. For example: no paid listings.', read: lines(15, 300) },
  { key: 'tone', scope: 'site', group: 'Your aim', label: 'How drafts should sound', type: 'text', value: '', help: 'Empty means: like the rest of your site.', read: words(300) },
  { key: 'questions', scope: 'site', group: 'Your market', label: 'Buyer questions I track', type: 'lines', value: [], help: 'One per line, up to 8. A changed question starts a new count.', read: lines(8) },
  { key: 'rivals', scope: 'site', group: 'Your market', label: 'Competitors', type: 'lines', value: [], help: 'One per line. Add the website after a comma: Acme, acme.com', read: lines(10) },
  { key: 'country', scope: 'site', group: 'Your market', label: 'Country', type: 'short', value: 'us', help: 'Two letters. Where my Google questions are asked from.', read: letters2 },
  { key: 'language', scope: 'site', group: 'Your market', label: 'Language', type: 'short', value: 'en', help: 'Two letters.', read: letters2 },
  ...EXPERTS.map((k) => ({ key: `team_${k}`, scope: 'site', group: 'My specialists', label: FAMILY[k].job, who: k, type: 'choice', options: TEAM, value: 'auto', help: FAMILY[k].line, read: one(TEAM) })),
  { key: 'pages', scope: 'site', group: 'How far I go', label: 'Pages to walk', type: 'number', min: 10, max: 400, value: 150, help: 'On each review.', read: number(10, 400) },
  { key: 'focus', scope: 'site', group: 'How far I go', label: 'Pages that matter most', type: 'lines', value: [], help: 'Addresses, one per line. They are always read, and come first.', read: lines(20, 300) },
  { key: 'ignore', scope: 'site', group: 'How far I go', label: 'Parts to stay out of', type: 'lines', value: [], help: 'The start of the path, one per line, such as /archive', read: (v) => lines(20, 200)(v).map((x) => (x.startsWith('/') ? x : `/${x}`)).filter((x) => x !== '/') },
  { key: 'new_work', scope: 'site', group: 'How far I go', label: 'New orders on each review', type: 'number', min: 1, max: 6, value: 3, help: 'The most I may hand you at once.', read: number(1, 6) },
  { key: 'open_work', scope: 'site', group: 'How far I go', label: 'Orders waiting for you', type: 'number', min: 3, max: 30, value: 10, help: 'When this many are waiting, I stop adding.', read: number(3, 30) },
  { key: 'run_days', scope: 'house', group: 'Schedule and spending', label: 'Full review on a schedule', type: 'choice', options: { never: 'Off, only when you ask', all: 'Every day', work: 'Monday to Friday', monday: 'Mondays only' }, value: 'never', help: 'Off until you switch it on. Every review spends money, up to the daily limit below.', read: one({ all: 1, work: 1, monday: 1, never: 1 }) },
  { key: 'run_at', scope: 'house', group: 'Schedule and spending', label: 'At', type: 'time', value: '07:00', help: 'In the time zone below. Counts only when the schedule is on.', read: (v) => { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new Error('Use a time such as 07:00.'); return v; } },
  { key: 'zone', scope: 'house', group: 'Schedule and spending', label: 'Time zone', type: 'short', value: process.env.TIME_ZONE || 'Asia/Kolkata', help: 'Such as Asia/Kolkata or Europe/Berlin.', read: (v) => { try { new Intl.DateTimeFormat('en', { timeZone: v }); return v; } catch { throw new Error('That time zone is not known. Use a name such as Asia/Kolkata.'); } } },
  { key: 'mind', scope: 'house', group: 'Schedule and spending', label: 'Who does the thinking', type: 'choice', options: { claude: 'Claude first, then free Gemini', gemini: 'Free Gemini first' }, value: 'claude', help: 'Claude judges better and costs money. Gemini is free and has daily limits.', read: one({ claude: 1, gemini: 1 }) },
  { key: 'claude_usd', scope: 'house', group: 'Schedule and spending', label: 'Most to spend on Claude in a day, in dollars', type: 'number', min: 0, max: 15, step: 0.5, value: 4, help: 'I stop before I pass it.', read: number(0, 15, false) },
];
export const pick = (scope, saved = {}) => Object.fromEntries(SETTINGS.filter((s) => s.scope === scope).map((s) => [s.key, saved[s.key] ?? s.value]));
/** Checks a set of changes. Unknown names and bad values are refused, with the reason. */
export function change(scope, now, asked) {
  const out = { ...now }; for (const [k, v] of Object.entries(asked ?? {})) { const s = SETTINGS.find((x) => x.key === k && x.scope === scope); if (!s) throw new Error(`There is no setting called ${k}.`); try { out[k] = s.read(v); } catch (e) { throw new Error(`${s.label}: ${e.message}`); } } return out;
}
/** Competitors as the agents use them. "Acme, acme.com" gives a name and a website. */
export const rivalsOf = (list) => (list ?? []).map((l) => { const [name, site = ''] = String(l).split(/\s*,\s*/); return { name, domain: site ? domainOf(site) : '' }; }).filter((r) => r.name);
/** The Sprite's own clock runs in UTC. */
export function cron({ run_at, run_days, zone }, now = new Date()) {
  const [h, m] = run_at.split(':').map(Number), p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(now).map((x) => [x.type, +x.value])), ahead = Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(now.getTime() / 6e4) * 6e4) / 6e4);
  let t = h * 60 + m - ahead; const shift = Math.floor(t / 1440); t = ((t % 1440) + 1440) % 1440; const days = { all: null, work: [1, 2, 3, 4, 5], monday: [1] }[run_days]; return `${t % 60} ${Math.floor(t / 60)} * * ${days ? days.map((d) => (d + shift + 7) % 7).sort().join(',') : '*'}`;
}
