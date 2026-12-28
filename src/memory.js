// Long memory in Pinecone, searched by meaning. Each website has its own namespace, so nothing learned for one business reaches another.
import { call } from './connectors.js';
const MODEL = 'llama-text-embed-v2', DIM = 1024, H = { 'x-pinecone-api-version': '2025-10' };
export class Memory {
  constructor({ base, index = 'perpetua', send = call }) { Object.assign(this, { base, index, send, ready: null }); }
  open() {
    return (this.ready ??= (async () => {
      const look = () => this.send(`${this.base}/indexes/${this.index}`, { headers: H }).catch((e) => { if (e.status === 404) return null; throw e; });
      let ix = await look(); if (!ix) await this.send(`${this.base}/indexes`, { headers: H, body: { name: this.index, dimension: DIM, metric: 'cosine', spec: { serverless: { cloud: 'aws', region: 'us-east-1' } } } });
      for (let n = 0; n < 30 && !ix?.status?.ready; n++) { await new Promise((r) => setTimeout(r, 1000)); ix = await look(); }
      if (!ix?.status?.ready) throw new Error('The memory did not open in time.'); return `${this.base}/indexes/${this.index}`;
    })().catch((e) => { this.ready = null; throw e; }));
  }
  async embed(texts, input_type) { return (await this.send(`${this.base}/embed`, { headers: H, body: { model: MODEL, parameters: { input_type, truncate: 'END', dimension: DIM }, inputs: texts.map((text) => ({ text })) } })).data.map((x) => x.values); }
  async save(site, notes) { if (!notes.length) return; const host = await this.open(), v = await this.embed(notes.map((n) => n.text), 'passage'); await this.send(`${host}/vectors/upsert`, { headers: H, body: { namespace: site, vectors: notes.map((n, i) => ({ id: n.id, values: v[i], metadata: { text: n.sealed ?? n.text.slice(0, 1500), kind: n.kind, on: n.on } })) } }); }
  /** Erases one namespace for good. A namespace that never existed is already gone. */
  async forget(site) { const host = await this.open(); await this.send(`${host}/vectors/delete`, { headers: H, body: { namespace: site, deleteAll: true } }).catch((e) => { if (e.status !== 404) throw e; }); }
  async find(site, question, k = 6) { const host = await this.open(), [vector] = await this.embed([question], 'query'), r = await this.send(`${host}/query`, { headers: H, body: { namespace: site, vector, topK: k, includeMetadata: true } }); return (r.matches ?? []).filter((m) => m.score > 0.1).map((m) => m.metadata); }
}
