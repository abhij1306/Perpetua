// Run by a Sprite automation. It asks the desk for the morning round and waits, so the Sprite stays awake only as long as needed.
const at = `http://localhost:${process.env.OWNER_PORT || 3000}`;
for (let n = 0; ; n++) try { await fetch(`${at}/health`); break; } catch (e) { if (n > 30) throw e; await new Promise((r) => setTimeout(r, 1000)); }
const call = async (path, body) => (await fetch(at + path, { ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), signal: AbortSignal.timeout(30_000) })).json();
const start = await call('/api/everyone', { by: 'clock' }); if (start.error) throw new Error(start.error);
let v; do { await new Promise((r) => setTimeout(r, 5000)); v = await call('/api/rounds'); } while (v.rounds);
console.log((v.result ?? []).join('\n') || 'No website to look after yet.');
