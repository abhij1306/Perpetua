// Signing in is a choice. It lets a visitor's notes follow them to another device, and everything works without it.
// WorkOS AuthKit asks for the email and the password; this program never sees them. The exchange uses a one-time proof (PKCE) instead of a secret.
// The key to an account's notes is kept with the account at WorkOS, the locked notes are kept here, and the connector that joins the two adds its own credential outside this Sprite.
import { join } from 'node:path'; import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'; import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync, readdirSync, statSync, utimesSync } from 'node:fs';
const API = 'https://api.workos.com', DAY = 864e5, DAYS = 60, fresh = () => randomBytes(32).toString('base64url'), sha = (t) => createHash('sha256').update(t).digest(), short = (t) => sha(t).toString('hex').slice(0, 24);
const jar = (header) => Object.fromEntries(String(header ?? '').split(/;\s*/).filter((x) => x.includes('=')).map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)])), cookie = (name, value, seconds) => `__Host-${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
export class SignIn {
  /** Off until data/sign-in.json names the client and this page's address: { "client": "client_…", "home": "https://…" }. */
  constructor({ root, regulars, connect, web = fetch, now = () => Date.now() }) { Object.assign(this, { file: join(root, 'sign-in.json'), dir: join(root, 'signed-in'), owners: join(root, 'signed-in-owners.json'), regulars, connect, web, now }); regulars.gone = (name) => this.gone(name); }
  set() { try { const s = JSON.parse(readFileSync(this.file, 'utf8')); return /^client_\w+$/.test(s.client) && /^https?:\/\/[^/]+$/.test(s.home) ? s : null; } catch { return null; } }
  map() { try { return JSON.parse(readFileSync(this.owners, 'utf8')); } catch { return {}; } }
  own(change) { const m = this.map(); change(m); writeFileSync(`${this.owners}.new`, JSON.stringify(m), { mode: 0o600 }); renameSync(`${this.owners}.new`, this.owners); }
  /** Off to WorkOS. The proof stays in a cookie of the browser that asked, so nobody else can finish this sign-in. */
  leave() {
    const s = this.set(); if (!s) throw new Error('Signing in is not set up.'); const state = fresh(), proof = fresh(), to = new URL(`${s.api ?? API}/user_management/authorize`);
    to.search = new URLSearchParams({ response_type: 'code', client_id: s.client, redirect_uri: `${s.home}/callback`, provider: 'authkit', state, code_challenge: sha(proof).toString('base64url'), code_challenge_method: 'S256' }); return { to: to.href, cookies: [cookie('way', `${state}.${proof}`, 900)] };
  }
  /** Back from WorkOS: one code, good once, for the browser that left. */
  async arrive(q, cookies) {
    const s = this.set(), [state, proof] = (jar(cookies)['__Host-way'] ?? '').split('.'), said = q.get('state') ?? ''; if (!s || !proof || said.length !== state.length || !timingSafeEqual(Buffer.from(said), Buffer.from(state)) || !q.get('code')) throw new Error('That sign-in was not started here.');
    const r = await this.web(`${s.api ?? API}/user_management/authenticate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_id: s.client, grant_type: 'authorization_code', code: q.get('code'), code_verifier: proof }), signal: AbortSignal.timeout(20_000) }); if (!r.ok) throw new Error(`WorkOS answered ${r.status}`);
    const { user, access_token } = await r.json(), full = await this.workos(`users/${user.id}`); let token = full.metadata?.notes_key, rec = null; try { rec = token && this.map()[this.regulars.keys(token).name] === user.id ? this.regulars.open(token) : null; } catch { rec = null; }
    if (!rec) { // a new account, or one whose notes are gone: a new key, so that nothing still waiting to be erased can touch the new notes
      token = fresh(); const { name } = this.regulars.keys(token); this.own((m) => { for (const [n, u] of Object.entries(m)) if (u === user.id) delete m[n]; }); await this.workos(`users/${user.id}`, 'PUT', { metadata: { notes_key: token } }); this.regulars.put(token, { since: new Date(this.now()).toISOString().slice(0, 10), sites: {} }); this.own((m) => { m[name] = user.id; });
    }
    let sid; try { sid = JSON.parse(Buffer.from(access_token.split('.')[1], 'base64url')).sid; } catch { sid = undefined; }
    const id = `${short(user.id)}.${fresh()}`; this.save(id, { token, user: user.id, email: user.email, sid }); return { cookies: [cookie('way', '', 0), cookie('in', id, DAYS * 86400)] };
  }
  path(id) { const [who, secret] = id.split('.'); return join(this.dir, `${who}.${short(secret)}`); }
  save(id, x) { mkdirSync(this.dir, { recursive: true, mode: 0o700 }); for (const f of readdirSync(this.dir)) { const at = statSync(join(this.dir, f), { throwIfNoEntry: false }); if (at && this.now() - at.mtimeMs > DAYS * DAY) rmSync(join(this.dir, f), { force: true }); } const secret = id.split('.')[1]; writeFileSync(this.path(id), this.regulars.seal(this.regulars.keys(secret).lock, JSON.stringify(x)), { mode: 0o600 }); }
  /** Who this browser is signed in as, or null. */
  who(cookies) {
    const id = jar(cookies)['__Host-in']; if (!/^[0-9a-f]{24}\.[\w-]{43}$/.test(id ?? '')) return null; const f = this.path(id);
    try { const age = this.now() - statSync(f).mtimeMs; if (age > DAYS * DAY) { rmSync(f, { force: true }); return null; } const x = JSON.parse(this.regulars.unseal(this.regulars.keys(id.split('.')[1]).lock, readFileSync(f, 'utf8'))); if (this.map()[this.regulars.keys(x.token).name] !== x.user) return null; if (age > DAY) utimesSync(f, new Date(this.now()), new Date(this.now())); return { ...x, id }; } catch { return null; }
  }
  async out(cookies) { const x = this.who(cookies); if (x) { rmSync(this.path(x.id), { force: true }); if (x.sid) await this.workos('sessions/revoke', 'POST', { session_id: x.sid }).catch(() => {}); } return { cookies: [cookie('in', '', 0)] }; }
  /** Part of "Forget me": every device is signed out at once. */
  close(user) { const mine = `${short(user)}.`; let all = []; try { all = readdirSync(this.dir); } catch { return; } for (const f of all) if (f.startsWith(mine)) rmSync(join(this.dir, f), { force: true }); }
  /** The other part: the account at WorkOS goes too, and the key with it. The caller tries again if this fails. */
  async gone(name) { const user = this.map()[name]; if (!user) return; this.close(user); await this.workos(`users/${user}`, 'DELETE'); this.own((m) => { delete m[name]; }); }
  async workos(path, method = 'GET', body) { const base = (await this.connect()).workos; if (!base) throw new Error('WorkOS is not connected.'); const r = await this.web(`${base}/user_management/${path}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20_000) }); if (!r.ok && !(method === 'DELETE' && r.status === 404)) throw new Error(`WorkOS answered ${r.status}`); return method === 'DELETE' ? null : r.json().catch(() => ({})); }
}
