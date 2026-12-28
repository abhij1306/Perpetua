'use strict';
const $ = (i) => document.getElementById(i), esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const link = (u, t) => (/^https?:/i.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener nofollow">${esc(t ?? u)}</a>` : esc(t ?? u));
let v, at = location.hash.slice(1), day = null, last = '';
const said = (t) => esc(String(t ?? '').replace(/\s*\((?:q\d+(?:,\s*|\s+and\s+)?)+\)/g, ''));
const nice = (d) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const who = (k) => v.family[k]?.name ?? k;
async function post(path, body) { const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json(); if (!r.ok) alertish(j.error); await load(); return r.ok; }
function alertish(t) { $('askt').textContent = 'Auntie says no'; $('askp').textContent = t; $('askw').hidden = true; $('ask').showModal(); }
function words(title, text, hint = '') { $('askt').textContent = title; $('askp').textContent = text; $('askw').hidden = false; $('askw').value = hint; $('ask').showModal(); return new Promise((ok) => ($('ask').onclose = () => ok($('ask').returnValue === 'yes' ? $('askw').value.trim() : null))); }
const log = (l) => `<ul class="log">${l.map((x) => `<li><b>${esc(who(x.who))}</b><span>${esc(x.text)}</span></li>`).join('')}</ul>`;
const question = (s, id) => [...s.questions, ...(s.retired ?? [])].find((q) => q.id === id)?.text ?? id;
const ENGINE = { google: "Google's AI, live", 'gemini memory': 'Gemini, from memory' };

function score(s, r) {
  const engines = Object.keys(r.tally).sort((a) => (a === 'google' ? -1 : 1));
  return `<section><h2>This morning's gossip</h2>${engines.map((e) => { const t = r.tally[e], rows = [[s.name, t.named, 1], ...Object.entries(t.competitors).sort((a, b) => b[1] - a[1]).slice(0, 5)]; return `<div style="margin:16px 0"><h3>${esc(ENGINE[e] ?? e)}</h3><p class="note">Named in how many of ${t.asked} answers</p>${rows.map(([n, c, us]) => `<div class="bar${us ? ' us' : ''}"><span>${esc(n)}</span><i class="${c ? '' : 'z'}" style="width:${(c / t.asked) * 100}%"></i><b>${c} of ${t.asked}</b></div>`).join('')}</div>`; }).join('')}
  ${r.unfair_questions?.length ? `<p><b>Questions worth swapping:</b> ${r.unfair_questions.map((q) => `“${esc(question(s, q.id))}” ${esc(q.why)}`).join(' ')}${v.owner ? ' You can change them below.' : ''}</p>` : ''}
  <details><summary>Every question and answer</summary>${r.readings.map((x) => `<div><b>${esc(x.text)}</b><br><span class="note">${esc(ENGINE[x.engine] ?? x.engine)}</span> ${x.measured ? `<span class="${x.named ? 'yes' : 'no'}">${x.named ? 'Named you' : 'Did not name you'}${x.cited ? ', and linked your site' : ''}</span><details><summary>Read the answer</summary><div class="draft">${esc(x.answer)}</div>${x.sources.length ? `<p class="note">Sources: ${x.sources.map((u) => link(u, new URL(u).hostname)).join(', ')}</p>` : ''}</details>` : `<span class="note">Not measured: ${esc(x.why)}</span>`}</div><hr>`).join('')}</details>
  <p class="note">AI answers change from one day to the next. One morning is a small sample.</p></section>`;
}
const NAMES = (l) => l.map(esc).join(', ');
function guests(s, r) {
  const all = r.pages ?? []; if (!all.length) return '';
  return `<section><h2>Whose word does AI take?</h2><p class="note">Pages Google's AI cited when it left you out. She opened each one and looked for your name.</p><ul class="pages">${all.map((p) => `<li>${link(p.url, p.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 70))}<br>${p.owner ? `<span class="note">Belongs to ${esc(p.owner)}.</span>` : !p.opened ? `<span class="note">Could not be read.</span>` : `<span class="${p.named ? 'yes' : 'no'}">${p.named ? 'You are on it' : 'You are not on it'}</span>${p.competitors.length ? `, ${NAMES(p.competitors)} ${p.competitors.length > 1 ? 'are' : 'is'}` : ''}`}</li>`).join('')}</ul></section>`;
}
const STATUS = { waiting: 'Waiting for you', approved: 'Approved, not live yet', live: 'Live', refused: 'Refused', nothing: 'Nothing to do today' };
function fix(s, r) {
  if (r.action !== 'fix') return `<section><span class="tag">${STATUS.nothing}</span><h2 style="margin-top:10px">${esc(r.title)}</h2><p>${said(r.why)}</p></section>`;
  const loose = (r.claims ?? []).filter((c) => !c.supported), busy = v.job ? 'disabled' : '';
  return `<section><span class="tag">${STATUS[r.status]}</span><h2 style="margin-top:10px">${esc(r.title)}</h2><p>${said(r.why)}</p>
  <div class="two"><div><h3>What to do</h3><ol>${r.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol><p class="note">Where: ${esc(r.where)}${r.effort ? `. About ${esc(r.effort.replace(/^about /i, ''))}.` : ''}</p></div><div><h3>How sure she is: ${esc(r.sure)}</h3><p>${said(r.doubt)}</p><p class="note">Meant to help with: ${r.target_questions.map((q) => esc(question(s, q))).join('; ')}</p></div></div>
  <h3>The proof</h3>${r.evidence.map((e) => `<div>${esc(e.claim)}<blockquote>“${esc(e.quote)}”<br><span class="note">${e.url.startsWith('answer:') ? "From this morning's AI answers" : link(e.url)}</span></blockquote></div>`).join('')}
  <h3>The words, ready to use</h3><div class="draft" id="draft">${esc(r.draft)}</div><div class="row"><button id="copy">Copy</button></div>
  ${loose.length ? `<p><b>Check these yourself.</b> No page she read backs them up:</p><ul>${loose.map((c) => `<li>${esc(c.claim)}</li>`).join('')}</ul>` : `<p class="note" style="margin-top:10px">Every claim in it was found on a page.</p>`}${r.missing?.length ? `<p><b>Only you can add:</b> ${r.missing.map(esc).join('; ')}</p>` : ''}
  ${v.owner ? `<div class="row">${r.status === 'waiting' ? `<button class="go" data-a="approve" ${busy}>Approve</button><button data-a="change" ${busy}>Change it</button><button data-a="refuse" ${busy}>Not this one</button>` : r.status === 'approved' ? `<button class="go" data-a="live" ${busy}>It's live now</button><button data-a="refuse" ${busy}>Changed my mind</button>` : ''}</div>` : ''}
  ${r.objections?.length ? `<details><summary>What the family argued about</summary><p>${esc(who('facts'))} sent an earlier version back. She answered these before showing it to you:</p><ul>${r.objections.map((o) => `<li>${esc(o)}</li>`).join('')}</ul></details>` : ''}
  ${r.turned_down?.length ? `<details><summary>What she decided against</summary><ul>${r.turned_down.map((t) => `<li><b>${esc(t.idea)}</b>: ${esc(t.why)}</li>`).join('')}</ul></details>` : ''}</section>`;
}
function settings(s) {
  return `<details class="card"><summary>What Auntie knows about ${esc(s.name)}</summary><p>${esc(s.what)}</p><p><b>Buyers:</b> ${esc(s.audience)}</p><p><b>The neighbours' children, always getting picked:</b> ${s.competitors.map(esc).join(', ')}</p><ul>${s.facts.map((f) => `<li>${esc(f.fact)} ${link(f.url, 'source')}</li>`).join('')}</ul>
  ${v.owner ? `<label for="qs">The questions she asks every morning, one per line, up to 5</label><textarea id="qs" rows="6">${esc(s.questions.map((q) => q.text).join('\n'))}</textarea><p class="note">A question you change starts a new count.</p><label for="gs">Your standing wishes, one per line</label><textarea id="gs" rows="3" placeholder="No directories. Keep the tone formal.">${esc((s.guidance ?? []).join('\n'))}</textarea>
  <div class="row"><button class="go" id="save">Save</button><button id="watch">${s.watching ? 'Pause her mornings' : 'Start her mornings'}</button><button id="open">${s.public ? 'Make private' : 'Let anyone see this'}</button></div>` : `<ul>${s.questions.map((q) => `<li>${esc(q.text)}</li>`).join('')}</ul>`}</details>`;
}
function draw() {
  const s = v.sites.find((x) => x.domain === at) ?? v.sites[0], r = s && (s.reports.find((x) => x.date === day) ?? s.reports.at(-1)), out = [];
  const tired = v.owner && v.left.gemini < 90;
  if (v.job) out.push(`<div class="card"><h2>${v.job.kind === 'meeting' ? `Getting to know ${esc(v.job.domain)}` : `Busy with ${esc(v.job.domain)}`}</h2>${log(v.job.log)}</div>`);
  else if (v.owner && tired && (v.waiting.length || (s && r?.date !== v.today))) out.push(`<div class="card"><h2>Auntie is out of free AI calls</h2><p>${esc(v.waiting[0] ?? s.domain)} is saved, with everything she collected. The free limit resets at ${new Date(v.resets).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}, and she carries on by herself soon after. You don't need to enter it again.</p></div>`);
  else if (v.last?.problem && v.owner) out.push(`<div class="card"><h2>That did not work</h2><p>${esc(v.last.problem)}</p></div>`);
  if (s) {
    const pick = v.sites.length > 1 ? `<select id="pick" aria-label="Website">${v.sites.map((x) => `<option ${x === s ? 'selected' : ''} value="${esc(x.domain)}">${esc(x.name)}</option>`).join('')}</select>` : '', days = s.reports.length > 1 ? `<select id="day" aria-label="Morning">${[...s.reports].reverse().map((x) => `<option value="${x.date}" ${x === r ? 'selected' : ''}>${nice(x.date)}</option>`).join('')}</select>` : '';
    out.push(`<article class="card"><h2>${esc(s.name)}</h2><p class="note">${esc(s.domain)}${r ? `, ${nice(r.date)}` : ''}</p>${pick || days ? `<div class="row">${pick}${days}</div>` : ''}
    ${r ? `<p class="say">“${said(r.say)}”</p>${fix(s, r)}${guests(s, r)}${score(s, r)}${r.checks.length ? `<section><h2>Did the last ones work?</h2>${r.checks.map((c) => `<p><b>${esc(c.title)}</b><br><span class="tag">${esc(c.verdict)}</span> ${esc(c.why)}</p>`).join('')}</section>` : ''}<details><summary>Who did what this morning</summary>${log(r.log ?? [])}</details>` : `<p class="say">She has met ${esc(s.name)}. Her first morning has not happened yet.</p>`}
    ${v.owner && !v.job && !tired && r?.date !== v.today ? `<div class="row"><button class="go" id="go">Send Auntie now</button></div>` : ''}</article>`, settings(s));
  }
  if (v.owner && !v.job) out.push(`<${s ? 'details' : 'div'} class="card">${s ? '<summary>Introduce another business</summary>' : '<h2>Introduce your business</h2>'}<form id="meet"><label for="address">Website</label><input id="address" required placeholder="yourshop.com" autocapitalize="off"><label for="hint">Anything she should know (you can leave this empty)</label><input id="hint"><div class="row"><button class="go">Meet Auntie</button></div></form><p class="note">She reads the site herself and works out your buyers, your competitors and the questions to ask. Left today: ${v.left.google} live Google AI answers, ${v.left.search} searches, ${v.left.gemini} AI calls.</p></${s ? 'details' : 'div'}>`);
  if (!out.length) out.push('<div class="card"><h2>No report to show yet</h2><p>The owner has not opened one to visitors.</p></div>');
  $('main').innerHTML = out.join('');
  const on = (i, f) => { const e = $(i); if (e) e.onclick = f; }; for (const [i, f] of [['pick', (x) => { at = x; day = null; history.replaceState(null, '', `#${x}`); }], ['day', (x) => { day = x; }]]) if ($(i)) $(i).onchange = (e) => { f(e.target.value); draw(); };
  on('go', () => post('/api/morning', { domain: s.domain })); on('copy', async (e) => { await navigator.clipboard.writeText(r.draft); e.target.textContent = 'Copied'; });
  on('save', () => post('/api/edit', { domain: s.domain, questions: $('qs').value.split('\n'), guidance: $('gs').value.split('\n') })); on('watch', () => post('/api/edit', { domain: s.domain, watching: !s.watching })); on('open', () => post('/api/edit', { domain: s.domain, public: !s.public }));
  if ($('meet')) $('meet').onsubmit = (e) => { e.preventDefault(); at = $('address').value; post('/api/meet', { address: $('address').value, hint: $('hint').value }); };
  for (const b of document.querySelectorAll('[data-a]')) b.onclick = async () => { const a = b.dataset.a; let w = ''; if (a === 'change') w = await words('What should change?', 'She will have it written again, and remember what you like.'); if (a === 'refuse') w = await words('Why not?', 'She remembers your reason and will not bring this one back.'); if (a === 'live') w = await words('Where is it live?', 'Paste the address if there is one. Her count starts today.'); if (w === null) return; post('/api/answer', { domain: s.domain, id: r.id, answer: a, words: w }); };
}
async function load() {
  try { v = await (await fetch('/api/view')).json(); } catch { return; }
  const now = JSON.stringify(v), typing = $('ask').open || ['TEXTAREA', 'INPUT'].includes(document.activeElement?.tagName); if (now !== last && !typing) { last = now; const y = scrollY, open = [...document.querySelectorAll('details')].map((d) => d.open); draw(); if (open.length === document.querySelectorAll('details').length) document.querySelectorAll('details').forEach((d, i) => { d.open = open[i]; }); for (const l of document.querySelectorAll('.card>.log')) l.scrollTop = 1e6; scrollTo(0, y); }
}
load(); setInterval(() => document.hidden || load(), 4000);
