// One folder of plain JSON files for each website, and one for the house.
import { readFileSync, writeFileSync, renameSync, mkdirSync, readdirSync, existsSync, rmSync, statSync } from 'node:fs'; import { join, dirname } from 'node:path';
const read = (f, or) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : or);
const write = (f, value) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(`${f}.new`, JSON.stringify(value)); renameSync(`${f}.new`, f); return value; };
const RUN = /^\d{8}-\d{6}-[a-z]+$/;
export class Store {
  constructor(root = 'data') { this.root = root; }
  dir(domain) { if (!/^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(domain ?? '') || domain.includes('..')) throw new Error('That is not a website address.'); return join(this.root, 'sites', domain); }
  read(domain, file, or) { return read(join(this.dir(domain), file), or); }
  write(domain, file, value) { return write(join(this.dir(domain), file), value); }
  changed(domain, file) { try { return statSync(join(this.dir(domain), file)).mtimeMs; } catch { return 0; } }
  house(next) { const f = join(this.root, 'house.json'); return next ? write(f, next) : read(f, {}); }
  /** Why Claude can't be used at the moment, or nothing. */
  closed(next) { const f = join(this.root, 'closed.json'); return next === undefined ? read(f, null) : write(f, next); }
  waiting(next) { const f = join(this.root, 'waiting.json'); return next ? write(f, next) : read(f, []); }
  sites() { const d = join(this.root, 'sites'); return existsSync(d) ? readdirSync(d).map((x) => this.read(x, 'site.json')).filter(Boolean) : []; }
  site(domain) { const s = this.read(domain, 'site.json'); if (!s) throw new Error('There is no file on that website yet.'); return s; }
  /** Runs: what happened, step by step. The newest 60 of each website are kept. */
  run(domain, id, value) { if (!RUN.test(id ?? '')) throw new Error('There is no such run.'); return value ? this.write(domain, `runs/${id}.json`, value) : this.read(domain, `runs/${id}.json`); }
  runIds(domain) { const d = join(this.dir(domain), 'runs'); return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort() : []; }
  runs(domain) { return this.read(domain, 'runs.json', []); }
  /** Keeps the short list beside the full files, so the list opens fast. */
  file(domain, run) { const { events, ...short } = run; this.run(domain, run.id, run); const all = [...this.runs(domain).filter((r) => r.id !== run.id), short].sort((a, b) => a.id.localeCompare(b.id)); for (const old of all.splice(0, Math.max(0, all.length - 60))) rmSync(join(this.dir(domain), 'runs', `${old.id}.json`), { force: true }); this.write(domain, 'runs.json', all); }
}
