// What nobody can know: why an AI said something, and what it will say next. Code looks for such sentences, so no draft or answer rests on one.
const AI = "(?:AI(?: (?:assistants?|tools?|engines?|answers?|models?|search(?: engines?)?))?|ChatGPT|Gemini|Google(?:'s AI)?|search engines?|assistants?|crawlers? of AI)", DOES = '(?:leaves?|left|overlooks?|overlooked|skips?|skipped|omits?|omitted|miss(?:es|ed)?|ignores?|ignored|recommends?|recommended|favou?rs?|favou?red|prefers?|preferred|chooses?|chose|picks?|picked|names?|named|sends?|sent|cites?|cited|quotes?|quoted|rel(?:y|ies|ied))', WHY = '(?:because|since|due to|as (?:your|the|its|this) (?:site|page|website))';
const CAUSE = [new RegExp(`\\b${AI}\\b[^.!?\\n]{0,40}\\b${DOES}\\b[^.!?\\n]*\\b${WHY}\\b`, 'i'), new RegExp(`^\\W*${WHY}\\b[^.!?\\n]*,[^.!?\\n]*\\b${AI}\\b[^.!?\\n]{0,40}\\b${DOES}\\b`, 'i'), new RegExp(`\\b${AI}\\b[^.!?\\n]{0,90}\\brel(?:y|ies) on\\b`, 'i')];
const PROMISE = [new RegExp(`\\b(?:will|ensures?|guarantees?|makes? sure)\\b[^.!?\\n]*\\b(?:be|is|are|get|gets) (?:named|cited|recommended|quoted|included|ranked)\\b`, 'i'), new RegExp(`\\b(?:will|ensures?|guarantees?) (?:that )?(?:help |make |let |get )?${AI} (?:to )?(?:cites?|names?|recommends?|quotes?|includes?)\\b`, 'i')];
const GUESS = /\b(may|might|could|perhaps|probably|guess|i think|nobody (?:can|knows)|(?:cannot|can't|don't|do not) (?:say|know|tell))\b/i, NOT = /\b(no|not|neither|nor|never|cannot|can't|won't|don't|doesn't|nobody|nothing)\b/i;
const sentences = (t) => String(t ?? '').match(/[^.!?\n]+(?:[.!?](?!\s|$)[^.!?\n]*)*[.!?]*\s*|\n+/g) ?? [], beyond = (s) => !GUESS.test(s) && (CAUSE.some((r) => r.test(s)) || (!NOT.test(s) && PROMISE.some((r) => r.test(s))));
/** The sentences that claim more than anybody can know. */
export const overreach = (text) => sentences(text).filter(beyond).map((s) => s.trim());
/** The same text without them. */
export const sober = (text) => sentences(text).filter((s) => !beyond(s)).join('').trim();
export const TOO_FAR = (list) => `Nobody can know this: ${list.map((s) => `"${s}"`).join(' ')} Say what was seen instead (who was named, how many times, what the page says), and call a guess a guess.`;

/** Sentences that say an AI named, or did not name, the brand when the count says otherwise. readings: [{ engine, named }], label: engine -> name. */
const NAMED = '(?:nam|mention|recommend|list|suggest)(?:e|ed|es|s|ing)?', brandNear = (s, brand) => s.toLowerCase().includes(brand.toLowerCase()) || /\byou(?:r (?:site|brand|business|shop|company))?\b/i.test(s);
export function miscounts(text, readings, brand, label = (e) => e) {
  if (!readings.length || !brand) return []; const yes = readings.filter((r) => r.named), no = readings.filter((r) => !r.named);
  return String(text).replace(/\*\*/g, '').split(/(?<=[.!?])\s+|\n+/).filter((s) => brandNear(s, brand)).filter((s) => {
    const who = `(?:${brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|you)\\b`;
    if (yes.length && new RegExp(`\\b(?:neither|none|no ai|nobody|not one)\\b[^,;]*\\b${NAMED}\\s+${who}`, 'i').test(s)) return true;
    if (no.length && readings.length > 1 && new RegExp(`\\b(?:both|all)\\b[^,;]*\\b${NAMED}\\s+${who}`, 'i').test(s)) return true;
    return readings.some((r) => { const e = (label(r.engine) ?? r.engine).split(/['’]/)[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), not = new RegExp(`${e}[^,;]{0,40}(?:\\bnot\\b|n['’]t|\\bnever\\b)\\s+${NAMED}\\s+${who}`, 'i').test(s); return r.named ? not : !not && new RegExp(`${e}(?:['’]s AI)?(?: \\w+)?\\s+${NAMED}\\s+${who}`, 'i').test(s); });
  });
}
