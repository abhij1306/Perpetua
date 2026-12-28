import test from 'node:test'; import assert from 'node:assert/strict'; import { miscounts } from '../src/honest.js';
const label = (e) => ({ chatgpt: 'ChatGPT', google: "Google's AI" })[e], one = [{ engine: 'chatgpt', named: false }, { engine: 'google', named: true }], off = (t, r = one) => miscounts(t, r, 'Oakley', label).length;
test('what she says about who was named must agree with the count', () => {
  for (const t of ['Short answer: neither AI named Oakley for this question.', "Google's AI did not name you.", 'Google doesn’t mention Oakley.', 'ChatGPT names Oakley.', 'Both AIs recommend you.', 'None of them mentioned your site.'.replace('your site', 'you')]) assert.equal(off(t), 1, t);
  for (const t of ["Google's AI named you, ChatGPT did not.", 'ChatGPT did not name Oakley.', 'ChatGPT named Pine & Co.', 'Neither AI named a price.', 'Your page never mentions phones.', 'Google named Oakley next to Pine & Co.', 'ChatGPT did not name you, Google did.']) assert.equal(off(t), 0, t);
  assert.equal(off('Neither AI named Oakley.', [{ engine: 'chatgpt', named: false }, { engine: 'google', named: false }]), 0); assert.equal(off('Neither named you.', []), 0);
});
