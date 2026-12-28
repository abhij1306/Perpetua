// Daily caps, so the free allowances last the whole month. Counted before each call, so failed tries count too.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const cap = (name, usual) => +(process.env[name] || usual);
export const CAPS = { google: cap('GOOGLE_A_DAY', 8), search: cap('SEARCHES_A_DAY', 25), gemini: cap('GEMINI_A_DAY', 220) };
export class Budget {
  constructor(file, { caps = CAPS, today = () => new Date().toISOString().slice(0, 10) } = {}) { Object.assign(this, { file, caps, today }); }
  read() { try { const u = JSON.parse(readFileSync(this.file, 'utf8')); if (u.day === this.today()) return u; } catch { /* first use today */ } return { day: this.today() }; }
  left(kind) { return Math.max(0, this.caps[kind] - (this.read()[kind] ?? 0)); }
  spend(kind) {
    const u = this.read(); if ((u[kind] ?? 0) >= this.caps[kind]) throw Object.assign(new Error(`Today's ${kind} allowance is used up (${this.caps[kind]}).`), { code: 'budget' });
    u[kind] = (u[kind] ?? 0) + 1; mkdirSync(dirname(this.file), { recursive: true }); writeFileSync(this.file, JSON.stringify(u));
  }
}
