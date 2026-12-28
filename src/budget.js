// Daily caps, so the free allowances last the whole month. Counted before each call, so failed tries count too.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const cap = (name, usual) => +(process.env[name] || usual);
export const CAPS = { google: cap('GOOGLE_A_DAY', 6), search: cap('SEARCHES_A_DAY', 25), gemini: cap('GEMINI_A_DAY', 220) };
/** SerpApi's free month is shared with visitors, so the owner's side also has an end to it, whatever the day. */
export const EVER = { google: cap('GOOGLE_IN_ALL', 70) };
/** Google starts a new free day at midnight in California, so the counts do too. */
const PT = 'America/Los_Angeles', pacific = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: PT }).format(d);
export function resets(now = new Date()) { const day = pacific(now); let t = Math.ceil(now.getTime() / 9e5) * 9e5; while (pacific(new Date(t)) === day) t += 9e5; return new Date(t).toISOString(); }
export class Budget {
  constructor(file, { caps = CAPS, ever = EVER, today = () => pacific() } = {}) { Object.assign(this, { file, caps, ever, today }); }
  read() { let all; try { const u = JSON.parse(readFileSync(this.file, 'utf8')); all = u.all; if (u.day === this.today()) return u; } catch { /* first use today */ } return { day: this.today(), ...(all && { all }) }; }
  left(kind) { const u = this.read(); return Math.max(0, Math.min(this.caps[kind] - (u[kind] ?? 0), (this.ever[kind] ?? Infinity) - (u.all?.[kind] ?? 0))); }
  spend(kind) {
    const u = this.read(); if (this.left(kind) < 1) throw Object.assign(new Error((u[kind] ?? 0) >= this.caps[kind] ? `Today's ${kind} allowance is used up (${this.caps[kind]}).` : `The ${kind} allowance is used up (${this.ever[kind]} in all).`), { code: kind === 'gemini' ? 'budget' : 'spent' });
    u[kind] = (u[kind] ?? 0) + 1; if (this.ever[kind]) u.all = { ...u.all, [kind]: (u.all?.[kind] ?? 0) + 1 }; mkdirSync(dirname(this.file), { recursive: true }); writeFileSync(this.file, JSON.stringify(u));
  }
}
