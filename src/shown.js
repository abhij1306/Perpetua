// What a stranger may see of a file the owner made public: what was measured, the fixes, and the work as it went. Never the letters or whom they are for, the owner's words, or anything about money.
const QUIET = ['outreach', 'writer'], MONEY = /budget|allowance|spending|purse|\$\s?\d/i, MAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const clean = (v) => (typeof v === 'string' ? v.replace(MAIL, 'an email address') : Array.isArray(v) ? v.map(clean) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v);
/** Only her own rounds are shown, never a job in the owner's words. */
export const SHOWN = (r) => ['meet', 'review', 'check', 'listen'].includes(r.kind);
const SHORT = 'I stopped early here. The day\'s allowance was used up.';
export const run = ({ id, domain, kind, title, started, ended, reply, problem, orders, show, woken }) => clean({ id, domain, kind, title, started, ended, reply, orders, show, woken, ...(problem ? { problem: MONEY.test(problem) ? SHORT : 'This one was cut short.' } : {}) });
/** One line of the log, or nothing. The owner's word and every answer to it stay between the two of them. */
export function line(e, heard = false) {
  const base = { n: e.n, at: e.at, who: e.who, type: e.type, ...(e.errand ? { errand: e.errand } : {}) }, to = (text) => ({ ...base, text });
  if (['thought', 'back', 'say', 'ask', 'owner'].includes(e.type)) return null;
  if (QUIET.includes(e.who)) return { sent: to('Prepare what to write to another website. Letters stay with the owner.'), report: to('It is written. The owner decides whether it goes out.'), gave_up: to('Came back without a letter.') }[e.type] ?? null;
  if (e.who === 'sources' && ['sent', 'report', 'finding'].includes(e.type)) return e.type === 'finding' ? null : to(e.type === 'sent' ? 'Read the pages AI quoted, and see which ones a newcomer could get onto.' : 'I read them. What is worth doing stands among the fixes.');
  if (['sceptic', 'facts'].includes(e.who) && e.type !== 'finding') return { sent: to(e.who === 'facts' ? 'Checks every claim in the draft.' : 'Looks for the reason not to do it.'), report: to('Checked. What it objected to stands on the fix.') }[e.type] ?? null;
  if (e.type === 'problem' || e.type === 'gave_up') return to(MONEY.test(e.text) ? SHORT : 'This one was cut short.');
  if (e.who === 'perpetua' && e.type === 'step') { if (/^(Makes a note|Changes settings|Changes order)/.test(e.text)) return null; if (/^Goes through the old files/.test(e.text)) return to('Goes through her old notes'); }
  if (e.type === 'plan' && heard) return null; if (e.type === 'reply') return clean({ ...base, text: e.text, orders: e.orders, show: e.show });
  if (MONEY.test(e.text) && ['sent', 'step'].includes(e.type)) return to(e.type === 'sent' ? 'Look at the part I give you.' : 'Goes on with what is left');
  const { asks, changes, question, options, proof, next, ...rest } = e; return clean(rest);
}
export const lines = (events) => { let heard = false; return events.map((e) => { if (e.type === 'owner') heard = true; return line(e, heard); }).filter(Boolean); };
/** A fix without what was said about it. Of a letter only the title and why it is worth writing. */
export function fix(w) {
  if (w.status === 'refused') return null; const { reason_refused, changed, letters, earlier, run: from, finding, unchecked, claims, ...rest } = w;
  if (w.who === 'outreach') return clean({ id: w.id, who: w.who, title: w.title, why: w.why, reason: w.reason, status: w.status, effort: w.effort, impact: w.impact, at: w.at, questions: w.questions, where: '', steps: [], doubt: w.doubt }); return clean(rest);
}
