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
