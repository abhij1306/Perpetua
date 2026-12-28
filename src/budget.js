// Daily caps, so the free allowances last the whole month. Counted before each call, so failed tries count too.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const cap = (name, usual) => +(process.env[name] || usual);
export const CAPS = { google: cap('GOOGLE_A_DAY', 12), search: cap('SEARCHES_A_DAY', 25), gemini: cap('GEMINI_A_DAY', 220) };
/** Google starts a new free day at midnight in California, so the counts do too. */
const PT = 'America/Los_Angeles', pacific = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: PT }).format(d);
export function resets(now = new Date()) { const day = pacific(now); let t = Math.ceil(now.getTime() / 9e5) * 9e5; while (pacific(new Date(t)) === day) t += 9e5; return new Date(t).toISOString(); }
export class Budget {
  constructor(file, { caps = CAPS, today = () => pacific() } = {}) { Object.assign(this, { file, caps, today }); }
  read() { try { const u = JSON.parse(readFileSync(this.file, 'utf8')); if (u.day === this.today()) return u; } catch { /* first use today */ } return { day: this.today() }; }
  left(kind) { return Math.max(0, this.caps[kind] - (this.read()[kind] ?? 0)); }
  spend(kind) {
    const u = this.read(); if ((u[kind] ?? 0) >= this.caps[kind]) throw Object.assign(new Error(`Today's ${kind} allowance is used up (${this.caps[kind]}).`), { code: kind === 'gemini' ? 'budget' : 'spent' });
    u[kind] = (u[kind] ?? 0) + 1; mkdirSync(dirname(this.file), { recursive: true }); writeFileSync(this.file, JSON.stringify(u));
  }
}
