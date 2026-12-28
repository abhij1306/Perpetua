// What Claude costs, counted from the tokens each reply reports. The most a call could cost is set aside before it is sent, so a cap cannot be passed.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs'; import { dirname } from 'node:path';
// US dollars for a million tokens: read, written, read from cache. Writing to the cache costs a quarter more than reading.
export const PRICES = { 'claude-opus-5-6': [4, 20, 0.2], 'claude-sonnet-5-6': [2, 10, 0.1], 'claude-haiku-5-5': [0.5, 2.5, 0.05] }; // Haiku costs less for short prompts; the higher price is counted
export class Purse {
  constructor(file, { total = +(process.env.CLAUDE_TOTAL_USD || 40), aDay = () => 4, today = () => new Date().toISOString().slice(0, 10) } = {}) { Object.assign(this, { file, total, aDay, today, held: 0 }); }
  read() { try { return JSON.parse(readFileSync(this.file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return { total: 0, days: {}, models: {} }; throw e; } } // a damaged file stops spending
  left() { const u = this.read(); return Math.max(0, Math.min(this.total - u.total, this.aDay() - (u.days[this.today()] ?? 0)) - this.held); }
  hold(model, body, reserve = 0) {
    const p = PRICES[model]; if (!p) throw new Error(`No price is known for ${model}.`);
    const most = (JSON.stringify(body).length / 2.5 * p[0] * 1.25 + body.max_tokens * p[1]) / 1e6; if (most > this.left() - reserve) throw Object.assign(new Error("Today's Claude budget is used up."), { code: 'budget' });
    this.held += most; let open = true; return (usage) => { if (!open) return 0; open = false; this.held -= most; return usage === undefined ? this.add(model, most) : usage ? this.add(model, cost(model, usage)) : 0; };
  }
  add(model, usd) { const u = this.read(), d = this.today(); u.total += usd; u.days[d] = (u.days[d] ?? 0) + usd; u.models[model] = (u.models[model] ?? 0) + usd; mkdirSync(dirname(this.file), { recursive: true }); writeFileSync(`${this.file}.new`, JSON.stringify(u)); renameSync(`${this.file}.new`, this.file); return usd; }
}
export const cost = (model, u) => { const [i, o, r] = PRICES[model]; return ((u.input_tokens ?? 0) * i + (u.cache_creation_input_tokens ?? 0) * i * 1.25 + (u.cache_read_input_tokens ?? 0) * r + (u.output_tokens ?? 0) * o) / 1e6; };
