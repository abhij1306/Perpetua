// Results: compares answers from before a fix went live with answers after it. Sums only, no opinions.
const DAY = 864e5, days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const share = (rows) => { const m = rows.filter((r) => r.measured); return { named: m.filter((r) => r.named).length, of: m.length, rate: m.length ? m.filter((r) => r.named).length / m.length : null }; };
/** history: [{ date, readings }], oldest first. Uses the last 3 days she asked before the fix went live, and the last 3 since. */
export function compare(fix, history, today) {
  const age = days(fix.live_on, today), before = history.filter((h) => h.date <= fix.live_on).slice(-3), after = history.filter((h) => h.date > fix.live_on).slice(-3);
  const engines = [...new Set(history.flatMap((h) => h.readings.map((r) => r.engine)))], hit = (r) => (fix.questions ?? []).includes(r.question);
  const rows = engines.map((engine) => { const pick = (set, aim) => share(set.flatMap((h) => h.readings).filter((r) => r.engine === engine && hit(r) === aim)); return { engine, target: { before: pick(before, true), after: pick(after, true) }, others: { before: pick(before, false), after: pick(after, false) } }; });
  const aim = (set) => { const l = set.flatMap((h) => h.readings).filter((r) => hit(r)), live = l.filter((r) => ['chatgpt', 'google'].includes(r.engine)); return share(live.some((r) => r.measured) ? live : l); }, was = aim(before), is = aim(after), few = before.length < 2 || after.length < 2 || was.of < 3 || is.of < 3;
  let verdict = 'too early', why = `Live for ${age} day${age === 1 ? '' : 's'}. Assistants need time to notice, so the first verdict comes after 7 days.`;
  if (age >= 7 && few) { verdict = 'not enough readings'; why = `A fair comparison needs answers from at least 2 days before and 2 days after. There are ${before.length} and ${after.length}.`; }
  else if (age >= 7) {
    // live answers are pooled, but only from the assistants that were asked both before and after
    const both = (r) => r.target.before.of && r.target.after.of, fair = rows.filter((r) => ['chatgpt', 'google'].includes(r.engine) && both(r)), sum = (side, when) => { const l = fair.map((r) => r[side][when]), of = l.reduce((n, x) => n + x.of, 0), named = l.reduce((n, x) => n + x.named, 0); return { named, of, rate: of ? named / of : null }; };
    const live = fair.length ? { target: { before: sum('target', 'before'), after: sum('target', 'after') }, others: { before: sum('others', 'before'), after: sum('others', 'after') } } : rows.find(both) ?? rows[0], move = (x) => (x.before.rate === null || x.after.rate === null ? null : x.after.rate - x.before.rate), a = move(live?.target ?? { before: {}, after: {} }), b = move(live?.others ?? { before: {}, after: {} }) ?? 0;
    if (a === null) { verdict = 'not measured'; why = 'The questions this fix was meant for have no readings.'; }
    else if (Math.abs(a) < 0.34) { verdict = age >= 28 ? 'no change' : 'no change yet'; why = 'The answers moved less than they normally do from one day to the next.'; }
    else if (Math.sign(a) === Math.sign(b) && Math.abs(b) >= Math.abs(a) - 0.15) { verdict = 'unclear'; why = 'The questions this fix was not meant for moved just as much, so something else is going on.'; }
    else { verdict = a > 0 ? 'moved up' : 'moved down'; why = 'The questions it was meant for moved, and the others did not move as much. This does not prove the fix was the cause.'; }
  }
  return { id: fix.id, title: fix.title, live_on: fix.live_on, age, rows, verdict, why, was: { named: was.named, of: was.of }, is: { named: is.named, of: is.of } };
}
