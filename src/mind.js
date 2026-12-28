// The agents' mind: Gemini, through a Sprites connector. It is always a real model or no answer: there is no scripted fallback.
import { call } from './connectors.js';
const list = (v, d) => (v || d).split(',');
export const LEAD = list(process.env.LEAD_MODELS, 'gemini-3.5-flash,gemini-3-flash-preview,gemini-3.5-flash-lite');
export const CREW = list(process.env.CREW_MODELS, 'gemini-3.5-flash-lite,gemini-3.1-flash-lite');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Mind {
  constructor({ base, budget, send = call, pause = sleep }) { Object.assign(this, { base, budget, send, pause, spent: new Set(), rest: {} }); }
  /** One model reply. Models are tried in order, and one that hits its limit rests or is done for the day. */
  async reply(models, body) {
    let last;
    for (let n = 0; n < 14; n++) {
      const open = models.filter((m) => !this.spent.has(m));
      if (!open.length) throw Object.assign(new Error(`No free Gemini model has allowance left today. ${last?.message ?? ''}`), { code: 'quota' });
      const model = open.find((m) => (this.rest[m] ?? 0) <= Date.now());
      if (!model) { await this.pause(Math.max(250, Math.min(...open.map((m) => this.rest[m])) - Date.now())); continue; }
      this.budget.spend('gemini');
      try {
        const r = await this.send(`${this.base}/v1beta/models/${model}:generateContent`, { body, ms: models === LEAD ? 60_000 : 40_000 }), content = r.candidates?.[0]?.content;
        if (!content?.parts?.length) throw Object.assign(new Error(`${model} gave an empty reply`), { status: 500 });
        return { model, content };
      } catch (e) {
        last = e; if (e.code === 'budget') throw e;
        if (e.status === 429) { if (/PerDay|per day|limit: 0/i.test(e.message)) this.spent.add(model); else this.rest[model] = Date.now() + 1000 * Math.min(60, +(/retry in ([\d.]+)s/i.exec(e.message)?.[1] ?? 20) + 1); }
        else if ([403, 404].includes(e.status)) this.spent.add(model);
        else if (e.status >= 500 || /Timeout|Abort/.test(e.name)) this.rest[model] = Date.now() + 8000;
        else throw e;
      }
    }
    throw new Error(`The AI models are too busy. ${last?.message ?? ''}`);
  }
  async ask(models, prompt) { const { content, model } = await this.reply(models, { contents: [{ role: 'user', parts: [{ text: prompt }] }] }); return { model, text: textOf(content) }; }

  /**
   * An agent's working loop: it thinks, picks tools, reads what they return, and goes on until it calls the `finish` tool.
   * tools: [{ name, description, parameters, run }]. `finish.run` may throw to send the work back with the reason.
   */
  async work({ models = CREW, role, task, tools, finish, steps = 8, onStep = () => {}, onModel = () => {} }) {
    const all = [...tools, finish], contents = [{ role: 'user', parts: [{ text: task }] }];
    for (let n = 0; n < steps; n++) {
      const last = n >= steps - 2, use = last ? [finish] : all;
      const { content, model } = await this.reply(models, { systemInstruction: { parts: [{ text: role }] }, contents, tools: [{ functionDeclarations: use.map(({ name, description, parameters }) => ({ name, description, parameters })) }], toolConfig: { functionCallingConfig: { mode: 'ANY' } }, ...(models === LEAD ? { generationConfig: { thinkingConfig: { thinkingLevel: 'high' } } } : {}) });
      contents.push(content); onModel(model);
      const calls = content.parts.filter((p) => p.functionCall).map((p) => p.functionCall);
      if (!calls.length) { contents.push({ role: 'user', parts: [{ text: `Use a tool, or call ${finish.name}.` }] }); continue; }
      let done; const back = await Promise.all(calls.map(async (c) => {
        const tool = use.find((t) => t.name === c.name); let result;
        try {
          if (!tool) throw new Error(`There is no tool called ${c.name} now. Call ${finish.name}.`);
          onStep(c.name, c.args ?? {}); result = await tool.run(c.args ?? {}); if (tool === finish) done = { value: result };
        } catch (e) { if (['quota', 'fatal'].includes(e.code)) throw e; result = { problem: e.message }; onStep('problem', { tool: c.name, why: e.message.slice(0, 200) }); }
        return { functionResponse: { name: c.name, ...(c.id ? { id: c.id } : {}), response: { result } } };
      }));
      if (done) return done.value;
      contents.push({ role: 'user', parts: back });
    }
    throw new Error('The agent ran out of steps without a finished answer.');
  }
}
export const textOf = (c) => c.parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('');
