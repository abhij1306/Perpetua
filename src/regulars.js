// Visitors who asked to be remembered. No account is needed: the browser holds a long random key, and only that key opens what is kept. Who signs in keeps the key with their account instead (src/signin.js).
// The file is named by a hash of the key and locked with it, so nobody else can read it, not even whoever runs this Sprite. After sixty days without a visit it is gone.
import { join } from 'node:path'; import { createHash, hkdfSync, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'; import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync, readdirSync, statSync } from 'node:fs';
const DAYS = 60, MOST = 500, last = (l, n) => l.slice(-n), cut = (t, n) => String(t ?? '').slice(0, n);
export class Regulars {
  constructor({ root, memory = async () => null, now = () => Date.now() }) { Object.assign(this, { dir: join(root, 'regulars'), owed: join(root, 'regulars-to-erase.json'), memory, now }); }
  keys(token) { if (!/^[A-Za-z0-9_-]{32,64}$/.test(String(token ?? ''))) throw new Error('That key is not one of mine.'); return { name: createHash('sha256').update(`name ${token}`).digest('hex').slice(0, 40), lock: Buffer.from(hkdfSync('sha256', token, 'perpetua', 'regulars', 32)) }; }
  seal(lock, text) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', lock, iv), body = Buffer.concat([c.update(text, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64'); }
  unseal(lock, sealed) { const b = Buffer.from(sealed, 'base64'), d = createDecipheriv('aes-256-gcm', lock, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); }
  /** What is kept for this key, or null. */
  open(token) { const { name, lock } = this.keys(token), f = join(this.dir, name); let raw; try { if (this.now() - statSync(f).mtimeMs > DAYS * 864e5) { this.forget(token).catch(() => {}); return null; } raw = readFileSync(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } return JSON.parse(this.unseal(lock, raw)); }
  put(token, rec) {
    const { name, lock } = this.keys(token), f = join(this.dir, name); mkdirSync(this.dir, { recursive: true, mode: 0o700 }); const all = readdirSync(this.dir); for (const x of all) { const at = statSync(join(this.dir, x), { throwIfNoEntry: false }); if (at && this.now() - at.mtimeMs > DAYS * 864e5) { rmSync(join(this.dir, x), { force: true }); this.owe(x); } }
    if (!all.includes(name) && all.length >= MOST) throw new Error('My memory for visitors is full. Everything else still works.'); writeFileSync(`${f}.new`, this.seal(lock, JSON.stringify(rec)), { mode: 0o600 }); renameSync(`${f}.new`, f); return rec;
  }
  /** Adds one finished inquiry: what was asked, who was named, what was wrong, what she wrote for them. */
  async visit(token, run) {
    const rec = this.open(token) ?? { since: run.started.slice(0, 10), sites: {} }, d = run.domain, f = run.file, old = rec.sites[d] ?? { visits: [], advice: [], talk: [] }, r = f.answers.latest?.readings ?? [];
    if (!rec.sites[d] && Object.keys(rec.sites).length >= 10) throw new Error('I keep ten websites for one visitor. Forget one first.');
    const v = { run: run.id, on: run.started.slice(0, 10), heard: r.map((x) => ({ engine: x.engine, named: x.named, names: x.competitors.slice(0, 8), measured: !/memory$/.test(x.engine) })), problems: f.health.issues.map((i) => ({ rule: i.rule, title: i.title, pages: i.all ?? i.pages.length })), pages: f.health.now.pages };
    rec.sites[d] = { ...old, name: f.site.name, ...(run.card ? { card: run.card } : {}), question: r[0]?.text ?? old.question, visits: last([...old.visits.filter((x) => x.run !== run.id), v], 12), advice: last([...old.advice, ...(run.wrote ?? []).filter((w) => !old.advice.some((x) => x.words === w.words)).map((w) => ({ on: v.on, page: w.page, words: cut(w.words, 2500) }))], 20), talk: last([...old.talk.filter((t) => t.run !== run.id), ...(run.talk ?? []).map((t) => ({ run: run.id, on: v.on, ...(t.mine ? { mine: true } : {}), text: cut(t.text, 900) }))], 24) };
    this.put(token, rec); await this.learn(token, d, run).catch(() => {}); return rec;
  }
  /** The talk also goes to the long memory, where it is found by meaning. The words are locked there too. */
  async learn(token, domain, run) {
    const m = await this.memory(); if (!m) return; const { name, lock } = this.keys(token), t = run.talk ?? [], pairs = []; for (let i = 0; i + 1 < t.length; i += 2) if (!run.learned || i >= run.learned) pairs.push([i, `About ${domain}. They asked: ${t[i].text}\nI said: ${t[i + 1].text}`]);
    if (!pairs.length) return; await m.save(`visitor-${name}`, pairs.map(([i, text]) => ({ id: `${run.id}-${i}`, kind: 'talk', on: run.started.slice(0, 10), text, sealed: this.seal(lock, cut(text, 1500)) }))); run.learned = t.length;
  }
  /** The notes of one key move to another, and the first key's are erased. Nothing is erased before the new copy is written. */
  async move(from, to) {
    if (from === to) return this.open(to); const a = this.open(from), b = this.open(to) ?? { since: a?.since, sites: {} }; if (!a) return b; const both = (x, y, id) => [...x, ...y.filter((n) => !x.some((o) => id(o) === id(n)))], on = (l) => l.sort((x, y) => x.on.localeCompare(y.on));
    for (const [d, s] of Object.entries(a.sites)) { const t = b.sites[d], newer = t && t.visits.at(-1)?.on > s.visits.at(-1)?.on ? t : s; b.sites[d] = t ? { ...t, ...newer, visits: last(on(both(t.visits, s.visits, (v) => v.run)), 12), advice: last(on(both(t.advice, s.advice, (w) => w.words)), 20), talk: last(on(both(t.talk, s.talk, (x) => `${x.run} ${x.text}`)), 24) } : s; }
    if (a.since < b.since) b.since = a.since; this.put(to, b); for (const [d, s] of Object.entries(a.sites)) for (const id of new Set(s.talk.map((t) => t.run))) { const talk = s.talk.filter((t) => t.run === id); await this.learn(to, d, { id, started: talk[0].on, talk }).catch(() => {}); } await this.forget(from); return b;
  }
  async recall(token, words, k = 4) { const m = await this.memory(); if (!m) return []; const { name, lock } = this.keys(token); return (await m.find(`visitor-${name}`, words, k)).flatMap((x) => { try { return [{ on: x.on, text: this.unseal(lock, x.text) }]; } catch { return []; } }); }
  used(token, domain, n, yes) { const rec = this.open(token), a = rec?.sites[domain]?.advice[n]; if (!a) throw new Error('I have no such words on file.'); a.used = !!yes; return this.put(token, rec); }
  owe(name) { const l = this.debts(); if (!l.includes(name)) { mkdirSync(join(this.dir, '..'), { recursive: true }); writeFileSync(this.owed, JSON.stringify([...l, name])); } }
  debts() { try { return JSON.parse(readFileSync(this.owed, 'utf8')); } catch { return []; } }
  /** Everything goes: the file at once, the long memory right after. What could not be reached is tried again on the next visit by anybody. */
  async forget(token) { const { name } = this.keys(token); rmSync(join(this.dir, name), { force: true }); this.owe(name); return { all: await this.settle() }; }
  async settle() { const l = this.debts(); if (!l.length) return true; const m = await this.memory().catch(() => null), left = []; for (const n of l) { const did = await Promise.allSettled([this.gone?.(n), m ? m.forget(`visitor-${n}`) : Promise.reject(new Error('closed'))]); if (did.some((x) => x.status === 'rejected')) left.push(n); } writeFileSync(this.owed, JSON.stringify(left)); return !left.length; }
}
