// The agents' mind: Claude or Gemini, through a Sprites connector. It is always a real model or no answer: there is no scripted fallback.
import { call } from './connectors.js';
const list = (v, d) => (v || d).split(',');
/** Who thinks at each rank. Judgement gets the strongest model, routine work the cheapest. */
export const CLAUDE = { lead: process.env.CLAUDE_LEAD || 'claude-sonnet-5-6', expert: process.env.CLAUDE_EXPERT || 'claude-sonnet-5-6', clerk: process.env.CLAUDE_CLERK || 'claude-haiku-5-5' };
const STRONG = list(process.env.LEAD_MODELS, 'gemini-3.5-flash,gemini-3-flash-preview,gemini-3.5-flash-lite'), LIGHT = list(process.env.CREW_MODELS, 'gemini-3.5-flash-lite,gemini-3.1-flash-lite');
export const GEMINI = { lead: STRONG, expert: LIGHT, clerk: LIGHT };
const EFFORT = { lead: 'medium', expert: 'medium', clerk: 'low' }, ROOM = { lead: 12_000, expert: 9000, clerk: 6000 }, WORTH = { lead: 0.6, expert: 0.3, clerk: 0.08 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Gemini takes only words in an enum, so a list of numbers becomes a range. */
export const plainer = (s) => (Array.isArray(s) ? s.map(plainer) : s && typeof s === 'object' ? (s.type === 'integer' && s.enum ? (({ enum: e, ...x }) => ({ ...x, minimum: Math.min(...e), maximum: Math.max(...e) }))(s) : Object.fromEntries(Object.entries(s).map(([k, v]) => [k, plainer(v)]))) : s);
/** Some models write a line break as two characters. A text made only of those is put right before anyone reads it. */
export const unbroken = (v) => (Array.isArray(v) ? v.map(unbroken) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unbroken(x)])) : typeof v === 'string' && /\\n/.test(v) && !v.includes('\n') && !/^\s*[{[<]/.test(v) ? v.replace(/\\n/g, '\n') : v);
export class Stopped extends Error { constructor() { super('Stopped by the owner.'); this.code = 'stopped'; } }

/** What is wrong with a tool's input, in words the model can act on. */
export function misfit(schema, v, at = 'input') {
  if (!schema?.type) return null; const kind = Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;
  if (schema.type === 'integer' ? !Number.isInteger(v) : schema.type !== kind) return `${at} must be ${/^[aeio]/.test(schema.type) ? 'an' : 'a'} ${schema.type}`;
  if (schema.enum && !schema.enum.includes(v)) return `${at} must be one of ${schema.enum.join(', ')}`;
  if (kind === 'array') for (const [i, x] of v.entries()) { const m = misfit(schema.items, x, `${at}[${i}]`); if (m) return m; }
  if (kind === 'object') { for (const k of schema.required ?? []) if (v[k] === undefined) return `${at}.${k} is missing`; for (const [k, s] of Object.entries(schema.properties ?? {})) if (v[k] !== undefined) { const m = misfit(s, v[k], `${at}.${k}`); if (m) return m; } }
  return null;
}

export class Mind {
  constructor({ claude, gemini, budget, purse, prefer = 'claude', reserve = 0.4, send = call, pause = sleep, stopped = () => false, onClosed = () => {} }) { Object.assign(this, { claude, gemini, budget, purse, prefer, reserve, send, pause, stopped, onClosed, closed: null, spent: new Set(), rest: {}, used: {} }); }
  /** Money kept back for the end of a run: the lead's decision, and the checks (`last`) without which nothing reaches the owner. */
  kept(rank, last) { return rank === 'lead' || last ? 0 : this.reserve; }
  /** Which mind takes a new piece of work. Claude only starts what its budget can finish. */
  choose(rank, last) {
    const c = this.claude && !this.closed && this.purse && this.purse.left() - this.kept(rank, last) >= (last ? 0.1 : WORTH[rank]); if (this.prefer === 'claude' && c) return 'claude';
    if (this.gemini && (this.budget?.left('gemini') ?? 1) > 0) return 'gemini'; if (c) return 'claude';
    throw Object.assign(new Error(this.closed ? `${this.closed} Free Gemini has nothing left today either.` : this.claude || this.gemini ? "Today's allowance for thinking is used up." : 'Perpetua has no mind yet: connect Claude or Gemini to this Sprite.'), { code: 'budget' });
  }
  count(model) { this.used[model] = (this.used[model] ?? 0) + 1; }
  async askClaude(rank, body, last) {
    const model = CLAUDE[rank], full = { model, max_tokens: ROOM[rank], thinking: { type: 'adaptive', display: 'summarized' }, output_config: { effort: EFFORT[rank] }, cache_control: { type: 'ephemeral' }, ...body };
    for (let n = 0; ; n++) {
      if (this.stopped()) throw new Stopped(); const settle = this.purse.hold(model, full, this.kept(rank, last));
      try {
        const r = await this.send(`${this.claude}/v1/messages`, { body: full, headers: { 'anthropic-version': '2023-06-01' }, ms: 240_000 }); settle(r.usage ?? undefined); this.count(model);
        if (r.stop_reason === 'refusal') throw Object.assign(new Error('Claude declined this request.'), { status: 422 }); return r;
      } catch (e) { settle(e.status ? null : undefined); // no status means the reply was lost, so the full amount is counted
        if (/usage limits|credit balance|billing/i.test(e.message)) { const until = /access on ([\d-]+) at ([\d:]+) UTC/.exec(e.message); if (!this.closed) this.onClosed((this.closed = `The Claude account has reached its own spending limit${until ? `, and opens again on ${until[1]} at ${until[2]} UTC` : ''}.`)); throw Object.assign(new Error(this.closed), { code: 'closed' }); }
        if (n < 3 && (e.status === 429 || e.status >= 500)) { await this.pause(4000 * 2 ** n); continue; } throw e; }
    }
  }
  async askGemini(rank, body) {
    let last; const models = GEMINI[rank];
    for (let n = 0; n < 14; n++) {
      if (this.stopped()) throw new Stopped(); const open = models.filter((m) => !this.spent.has(m));
      if (!open.length) throw Object.assign(new Error(`No free Gemini model has allowance left today. ${last?.message ?? ''}`), { code: 'quota' });
      const model = open.find((m) => (this.rest[m] ?? 0) <= Date.now());
      if (!model) { await this.pause(Math.max(250, Math.min(...open.map((m) => this.rest[m])) - Date.now())); continue; }
      this.budget.spend('gemini');
      try {
        const r = await this.send(`${this.gemini}/v1beta/models/${model}:generateContent`, { body: rank === 'lead' ? { ...body, generationConfig: { thinkingConfig: { thinkingLevel: 'high' } } } : body, ms: 60_000 }), content = r.candidates?.[0]?.content;
        if (!content?.parts?.length) throw Object.assign(new Error(`${model} gave an empty reply`), { status: 500 }); this.count(model); return { model, content };
      } catch (e) {
        last = e; if (e.code === 'budget') throw e;
        if (e.status === 429) { if (/PerDay|per day|limit: 0/i.test(e.message)) this.spent.add(model); else this.rest[model] = Date.now() + 1000 * Math.min(60, +(/retry in ([\d.]+)s/i.exec(e.message)?.[1] ?? 20) + 1); }
        else if ([403, 404].includes(e.status)) this.spent.add(model); else if (e.status >= 500 || /Timeout|Abort/.test(e.name)) this.rest[model] = Date.now() + 8000; else throw e;
      }
    }
    throw new Error(`The AI models are too busy. ${last?.message ?? ''}`);
  }
  /** One plain question to one named assistant, the way a buyer would ask it. */
  async ask(who, prompt) {
    if (who === 'claude') { const r = await this.askClaude('expert', { messages: [{ role: 'user', content: prompt }], cache_control: undefined }); return { model: r.model, text: r.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim() }; }
    const { content, model } = await this.askGemini('clerk', { contents: [{ role: 'user', parts: [{ text: prompt }] }] }); return { model, text: content.parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('\n').trim() };
  }
  /** Keeps one conversation going in the form its model expects. Nothing said is ever edited, only added to. */
  talk(kind, rank, role, task, tools, thought, last) {
    if (kind === 'claude') {
      const messages = [{ role: 'user', content: task }], defs = tools.map(({ name, description, parameters }) => ({ name, description, input_schema: parameters }));
      return {
        next: async () => { const r = await this.askClaude(rank, { system: role, tools: defs, messages }, last); messages.push({ role: 'assistant', content: r.content }); for (const b of r.content) if (b.type === 'thinking' && b.thinking) thought(b.thinking); return { calls: r.stop_reason === 'max_tokens' ? [] : r.content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, args: b.input ?? {} })), all: r.content.filter((b) => b.type === 'tool_use'), text: r.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n') }; },
        answer: (turn, back, more) => { const by = new Map(back.map((b) => [b.id, b])); messages.push({ role: 'user', content: [...turn.all.map((t) => { const b = by.get(t.id); return { type: 'tool_result', tool_use_id: t.id, content: b ? (typeof b.result === 'string' ? b.result : JSON.stringify(b.result)) : 'Cut off before it ran. Send it again, shorter.', ...(b?.bad || !b ? { is_error: true } : {}) }; }), ...(more ? [{ type: 'text', text: more }] : [])] }); },
      };
    }
    const contents = [{ role: 'user', parts: [{ text: task }] }], defs = tools.map(({ name, description, parameters }) => ({ name, description, ...(Object.keys(parameters.properties ?? {}).length ? { parameters: plainer(parameters) } : {}) }));
    return {
      next: async () => { const { content } = await this.askGemini(rank, { systemInstruction: { parts: [{ text: role }] }, contents, tools: [{ functionDeclarations: defs }], toolConfig: { functionCallingConfig: { mode: 'ANY' } } }); contents.push(content); return { calls: content.parts.filter((p) => p.functionCall).map((p) => ({ id: p.functionCall.id, name: p.functionCall.name, args: p.functionCall.args ?? {} })), text: '' }; },
      answer: (turn, back, more) => contents.push({ role: 'user', parts: [...back.map((b) => ({ functionResponse: { name: b.name, ...(b.id ? { id: b.id } : {}), response: { result: b.result } } })), ...(more ? [{ text: more }] : [])] }),
    };
  }
  /**
   * An agent's working loop: it thinks, picks tools, reads what they return, and goes on until it calls the `finish` tool.
   * tools: [{ name, description, parameters, run }]. `finish.run` may throw to send the work back with the reason.
   * `aside` can hand it something new to hear between steps, such as a word from the owner.
   */
  async work(job) {
    const at = { step: 0 }; try { return await this.loop(job, at); } catch (e) { if (e.code !== 'closed' || !this.gemini || (job.rank === 'lead' && at.step > 0)) throw e; return this.loop(job, at); } // Claude shut mid-way: Gemini starts the errand again
  }
  async loop({ last, rank = 'expert', role, task, tools, finish, steps = 10, onStep = () => {}, onThought = () => {}, aside = () => '' }, at) {
    const all = [...tools, finish], talk = this.talk(this.choose(rank, last), rank, role, task, all, onThought, last);
    for (let n = 0; n < steps; n++) {
      at.step = n; const turn = await talk.next(), left = steps - n - 1; let done;
      const back = await Promise.all(turn.calls.map(async (c) => {
        c.args = unbroken(c.args);
        const tool = all.find((t) => t.name === c.name);
        try {
          if (this.stopped()) throw new Stopped(); if (!tool) throw new Error(`There is no tool called ${c.name}.`); if (left < 2 && tool !== finish && n > steps - 3) throw new Error(`No time left for that. Call ${finish.name} now with what you have.`);
          const wrong = misfit(tool.parameters, c.args); if (wrong) throw new Error(`${wrong}.`);
          onStep(c.name, c.args); const result = await tool.run(c.args); if (tool === finish) done = { value: result }; return { ...c, result: result ?? 'Done.' };
        } catch (e) { if (['quota', 'budget', 'stopped', 'closed'].includes(e.code)) throw e; onStep('problem', { tool: c.name, why: e.message.slice(0, 300) }); return { ...c, result: { problem: e.message }, bad: true }; }
      }));
      if (done) return done.value; const word = aside();
      talk.answer(turn, back, [word, !turn.calls.length ? `Use a tool, or call ${finish.name} to finish.` : '', left === 3 ? `Three steps are left. Finish with ${finish.name} soon.` : ''].filter(Boolean).join('\n\n'));
    }
    throw new Error('The agent ran out of steps without a finished answer.');
  }
}
