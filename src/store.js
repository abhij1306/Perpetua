// One folder of plain JSON files for each website.
import { readFileSync, writeFileSync, renameSync, mkdirSync, readdirSync, existsSync } from 'node:fs'; import { join } from 'node:path';
export class Store {
  constructor(root = 'data') { this.root = root; }
  dir(domain) { if (!/^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(domain) || domain.includes('..')) throw new Error('That is not a website address.'); return join(this.root, 'sites', domain); }
  read(domain, file, or) { const f = join(this.dir(domain), file); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : or; }
  write(domain, file, value) { const f = join(this.dir(domain), file); mkdirSync(this.dir(domain), { recursive: true }); writeFileSync(`${f}.new`, JSON.stringify(value, null, 1)); renameSync(`${f}.new`, f); }
  waiting(next) { const f = join(this.root, 'waiting.json'); if (next) { mkdirSync(this.root, { recursive: true }); writeFileSync(f, JSON.stringify(next)); } return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : []; }
  sites() { const d = join(this.root, 'sites'); return existsSync(d) ? readdirSync(d).map((x) => this.read(x, 'site.json')).filter(Boolean) : []; }
  site(domain) { const s = this.read(domain, 'site.json'); if (!s) throw new Error('Auntie does not know that website yet.'); return s; }
  reports(domain) { return this.read(domain, 'reports.json', []); }
  history(domain) { return this.reports(domain).map(({ date, readings }) => ({ date, readings })); }
  add(domain, report) { this.write(domain, 'reports.json', [...this.reports(domain).filter((r) => r.date !== report.date), report].sort((a, b) => a.date.localeCompare(b.date))); }
  update(domain, id, change) { const all = this.reports(domain), r = all.find((x) => x.id === id); if (!r) throw new Error('That report does not exist.'); Object.assign(r, change); this.write(domain, 'reports.json', all); return r; }
}
