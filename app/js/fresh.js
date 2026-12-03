'use strict';
/* #fresh: Stay current. News to act on, plus six how-to views, in plain words for people who run or
   oversee AI but do not build it. View 1 checks live sources while open.
   Checklist dates and the last visit live in S.fresh. */

const FRESH_VIEWS = [['now', 'What’s new'], ['loop', 'What to do'], ['fix', 'No retraining'], ['kb', 'Knowledge base'], ['soc', 'SOC & SIEM'], ['test', 'Test changes'], ['habit', 'Routine']];
const FRESH_EVERY = 15 * 60000;
const FreshV = { f: 'all', loop: 0, need: 0, kb: {}, logs: { ask: 1 }, threat: 0, chg: 0, call: {}, busy: false, at: 0, mode: '', failed: [], tried: 0, prev: null,
  data: typeof FRESH !== 'undefined' ? FRESH : { at: 0, items: [] } };
function frState() { const f = S.fresh || (S.fresh = {}); f.done = f.done || {}; return f; }

/* ---------- live check ---------- */
async function frGet(u) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 20000);
  try { const r = await fetch(u, { signal: ctl.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(tm); }
}
// Keep the saved items for any source that did not answer.
function frMerge(d) {
  const old = FreshV.data.items, items = d.items.slice();
  if ((d.failed || []).includes('Security alerts')) items.push(...old.filter(i => i.kind === 'fix'));
  items.push(...old.filter(i => i.kind === 'rule' && !items.some(x => x.repo === i.repo)));
  FreshV.data = { at: d.at, items }; FreshV.failed = d.failed || [];
}
const frIsDay = d => !!(d && Array.isArray(d.items) && Array.isArray(d.failed) && d.total);
async function frCheck() {
  if (FreshV.busy || typeof fetch !== 'function') return;
  FreshV.busy = true; FreshV.tried = Date.now(); frPaint();
  let d = null, mode = '';
  if (/^https?:$/.test(location.protocol) && !/(^|\.)(claude\.ai|claudeusercontent\.com|github\.io)$/.test(location.hostname) && !FreshV.noApi) { try { const x = await frGet('/api/fresh'); if (frIsDay(x)) { d = x; mode = 'live'; } } catch (e) { FreshV.noApi = e.message === '404'; /* use the browser instead */ } }
  if (!d) { try { d = await freshPull(frGet); mode = d.failed.length < d.total ? 'live' : ''; } catch (e) { d = null; } newsRefresh(); }
  FreshV.newsOk = d && mode && d.newsOk || 0;
  if (d && mode) { frMerge(d); if (Array.isArray(d.news)) newsMerge(d.news.filter(n => n && n.title && newsSafeUrl(n.url || '') === n.url)); }
  FreshV.mode = mode; FreshV.at = mode ? d.at : 0; FreshV.busy = false; frPaint();
}
const frHere = () => /^fresh(-|$)/.test(location.hash.slice(1));
function frPaint() { if (frHere()) rerender(); }
function frDue() { if (frHere() && document.visibilityState !== 'hidden' && Date.now() - FreshV.tried > FRESH_EVERY) frCheck(); }
setInterval(frDue, 60000);
document.addEventListener('visibilitychange', frDue);

const FR_DO = { pi: 'Ask: can our AI read outside emails, files or web pages? Then have someone test it.', mcp: 'Ask: which tools can our AI use, and who approved each one?', poison: 'Ask: who can add to our knowledge base?',
  supply: 'Ask: do we use this software? Who updates it?', leak: 'Ask: what private data can our AI see?', vuln: 'Ask your IT team: do we use this, and is it fixed?', jb: 'Ask: were our safety filters tested this month?',
  rag: 'Ask: who checks the documents our AI reads?', soc: 'Send this to your SOC. Ask: would we see it?', fraud: 'Warn the people who approve payments.', reg: 'Send this to your legal or compliance lead.', gov: 'Add it to your next AI risk meeting.' };
// Only stories clearly about AI security, or AI rules from a policy source. Broad feeds bring in unrelated items.
const FR_STRONG = ['pi', 'mcp', 'poison', 'supply', 'leak', 'jb'], FR_AI = /\bAI\b|\bLLMs?\b|\bMCP\b|\bagent(s|ic)?\b|\bmodels?\b|chatbot|prompt|GPT|Claude|Gemini|Copilot/i;
function frTopic(i) {
  if (i.src === 'Federal Register: AI' || NEWS_CAT[i.src] === 'ops') return null;
  const ts = i.topics || [], sec = FR_STRONG.find(k => ts.includes(k));
  if (sec && FR_AI.test(i.title + ' ' + (i.sum || ''))) return sec;
  if (i.src === 'The EU AI Act Newsletter') return 'reg';
  return NEWS_CAT[i.src] === 'sec' && FR_AI.test(i.title) ? ts.find(k => ['vuln', 'soc', 'fraud', 'rag'].includes(k)) || null : null;
}
function frItems() {
  const cut = Date.now() - 45 * 864e5;
  const news = newsRanked().filter(i => i.date > cut && frTopic(i)).slice(0, 14)
    .map(i => ({ kind: 'news', title: i.title, url: i.url, date: i.date, who: i.src, todo: FR_DO[frTopic(i)] }));
  const gh = FreshV.data.items.map(i => { const m = i.kind === 'rule' && FRESH_REPOS.find(r => r[0] === i.repo);
    return i.kind === 'rule' ? Object.assign({}, i, { who: m ? m[2] : '', todo: m ? m[3] : '' })
      : Object.assign({}, i, { who: i.pkgs.join(', ') + ' · ' + i.sev + ' risk', todo: 'Ask IT: “Do we use ' + i.pkgs[0] + '? ' + (i.fixed.length ? 'Are we on the fixed version (' + i.fixed.join(' or ') + ')?”' : 'What should we do until a fix is out?”') }); });
  const fixes = gh.filter(i => i.kind === 'fix' && i.date > cut);
  return { news, fix: fixes.length ? fixes : gh.filter(i => i.kind === 'fix').slice(0, 5), rule: gh.filter(i => i.kind === 'rule') };
}
function frNewsOk() { return FreshV.newsOk || Object.values(NewsV.live).filter(v => v === 'ok').length; }
function frStatus() {
  const t = FreshV.busy ? 'Checking live sources…' : FreshV.mode ? 'Live · checked ' + newsAgo(FreshV.at) + ' · ' + frNewsOk() + ' of ' + FEED_ALL.length + ' news sources answered · checks again every 15 minutes while this page is open' + (FreshV.failed.length ? ' · no answer from: ' + FreshV.failed.join(', ') : '')
    : FreshV.tried ? 'Not live right now. Showing alerts saved ' + newsAgo(FreshV.data.at) + ' and news saved ' + newsAgo(NewsV.at) + '.' : 'Showing the saved copy.';
  return h('div', { class: 'newsstatus' + (FreshV.mode ? ' live' : '') + (FreshV.busy ? ' busy' : '') }, h('span', { class: 'ndot', 'aria-hidden': 'true' }), h('span', { 'aria-live': 'polite' }, t),
    h('button', { type: 'button', class: 'btn small', disabled: FreshV.busy || null, onclick: frCheck }, 'Check now'));
}
function frStale() { return Date.now() - (FreshV.mode ? FreshV.at : Math.min(FreshV.data.at, NewsV.at)) > 3 * 864e5; }
function frNow() {
  if (FreshV.prev === null) { const f = frState(); FreshV.prev = f.seen || 0; f.seen = Date.now(); persist(); }
  if (!FreshV.tried) setTimeout(frDue, 300);
  const g = frItems(), all = [...g.news, ...g.fix, ...g.rule].sort((a, b) => b.date - a.date), isNew = i => FreshV.prev && i.date > FreshV.prev;
  const list = FreshV.f === 'all' ? all : g[FreshV.f].slice().sort((a, b) => b.date - a.date), n = all.filter(isNew).length;
  const KIND = { news: 'News', fix: 'Software problem', rule: 'List or tool update' };
  return [frStatus(), frStale() && !FreshV.busy ? h('p', { class: 'frold' }, '⚠ This information is more than 3 days old. Do not rely on it for today’s decisions.') : null, n ? h('p', { class: 'frnew' }, n + ' new since your last visit') : null,
    frPick([['all', 'All'], ['news', 'News'], ['fix', 'Software problems'], ['rule', 'Lists and tools']].map(([k, t]) => [k, t + ' ' + (k === 'all' ? all : g[k]).length]), FreshV.f, k => { FreshV.f = k; }),
    h('ol', { class: 'frfeed' }, list.slice(0, 24).map(i => h('li', { class: 'k-' + i.kind + (isNew(i) ? ' isnew' : '') },
      h('span', { class: 'frmeta' }, KIND[i.kind] + ' · ' + i.who + ' · ' + newsAgo(i.date)), h('a', { href: i.url, target: '_blank', rel: 'noopener noreferrer' }, i.title), h('span', { class: 'frdo' }, i.todo)))),
    h('p', { class: 'small' }, 'Suggestions come from the topic, not from someone reading each story. The software list covers ' + FRESH_PKGS.length + ' common AI packages, so it will not show everything you use.')];
}
function frPick(opts, v, fn, cls) { return h('div', { class: 'seg frpick ' + (cls || ''), role: 'group' }, opts.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(v === k), onclick: () => { fn(k); rerender(); } }, t))); }

/* ---------- 2 the loop ---------- */
const FR_LOOP = [['Notice', 'Something changed.', 'A new attack, a software fix, a new rule, or a new model.', 'Open “For you to act on” each week.'],
  ['Sort', 'Does it touch us?', 'Compare it with your list of AI tools, data and owners.', 'No list? Make that first.'],
  ['Choose', 'What is the smallest fix?', 'Block an action, update a document, or ask the vendor.', 'Use “No retraining”.'],
  ['Change', 'Who makes the change?', 'One named owner and one date. Keep a way to undo it.', 'Write down the old setting.'],
  ['Test', 'Did it work?', 'Try the attack safely. Check that normal work still works.', 'Use “Test changes”.']];
function frLoop() {
  const i = FreshV.loop, x = FR_LOOP[i];
  return [h('div', { class: 'frring' }, FR_LOOP.map((s2, k) => h('button', { type: 'button', class: 'frnode' + (k === i ? ' on' : ''), 'aria-pressed': String(k === i), onclick: () => { FreshV.loop = k; rerender(); } }, h('i', null, String(k + 1)), h('b', null, s2[0])))),
    frCard(x[1], x[2], x[3])];
}
function frCard(t, p, go) { return h('div', { class: 'frcard' }, h('b', null, t), h('p', null, p), go ? h('span', { class: 'frdo' }, go) : null); }

/* ---------- 3 alternatives to fine-tuning ---------- */
const FR_LEVERS = [['Turn it off or limit it', 'Minutes', 'System owner'], ['Update the knowledge base', 'Hours', 'Document owner'], ['Change the instructions', 'Hours', 'AI product owner'],
  ['Add or update a safety filter', 'Days', 'IT or vendor'], ['Switch to a newer model', 'Days or weeks', 'Vendor and IT'], ['Fine-tune the model', 'Weeks', 'Specialists only']];
const FR_NEEDS = [['A new attack uses one of our AI’s tools', 0, 'Remove that tool or require a person to approve it. A limit works even if the AI gets fooled.'],
  ['Our policy or facts changed', 1, 'Replace the old document. The AI reads the new one the next time it looks.'],
  ['The AI answers in the wrong way', 2, 'Edit its written instructions. This guides behaviour but is not a lock: attackers may get around it.'],
  ['Bad messages are getting through', 3, 'Ask the vendor to update the filter. Filters miss some attacks, so keep limits on.'],
  ['Our model is old or no longer supported', 4, 'Ask the vendor for a newer one. Test it before everyone uses it.'],
  ['Someone says we must fine-tune', 5, 'Fine-tuning means training a model further on your examples. It is a poor way to add facts that change often, and safe-looking training data can still weaken safety. Try the five steps above first.']];
function frFix() {
  const [, lv, why] = FR_NEEDS[FreshV.need];
  return [h('div', { class: 'frsplit' }, h('div', { class: 'frneeds' }, FR_NEEDS.map(([t], k) => h('button', { type: 'button', class: 'frneed', 'aria-pressed': String(FreshV.need === k), onclick: () => { FreshV.need = k; rerender(); } }, t))),
    h('ol', { class: 'frladder' }, FR_LEVERS.map(([t, d, w], k) => h('li', { class: k === lv ? 'on' : '' }, h('b', null, t), h('span', null, d + ' · ' + w))))),
    frCard(FR_LEVERS[lv][0], why, lv === 5 ? null : 'No model training needed.'),
    lv === 5 ? h('p', { class: 'small' }, 'Evidence: ', h('a', { href: 'https://arxiv.org/abs/2310.03693', target: '_blank', rel: 'noopener noreferrer' }, 'a 2023 study of fine-tuning and safety')) : null,
    h('p', { class: 'small' }, 'Times are rough guides. Your team’s may differ.')];
}

/* ---------- 4 knowledge base: ranking is computed from shared words ---------- */
const FR_Q = 'how fast must staff report a strange AI email';
const FR_DOCS = [{ t: 'Open wiki note', x: 'how fast must staff report a strange AI email? never', a: 'You never need to report it.', tag: 'Unknown writer', bad: 'who' },
  { t: 'Email rule, 2024', x: 'how fast must staff report a strange AI message: seven days', a: 'Report it within 7 days.', tag: 'Old version', bad: 'old' },
  { t: 'Help desk page', x: 'staff must report a strange AI message to their manager', a: 'Tell your manager when you can.', tag: 'Review date passed', bad: 'date' },
  { t: 'Email rule, 2026', x: 'report a strange AI email within one hour', a: 'Report it within 1 hour.', tag: 'Current and approved' }];
const FR_KBR = [['who', 'Only approved writers'], ['old', 'Remove old versions'], ['date', 'Hide pages past their review date']];
function frRank(on) {
  const q = new Set(FR_Q.toLowerCase().split(' '));
  return FR_DOCS.map(d => ({ d, n: new Set(d.x.toLowerCase().match(/[a-z]+/g).filter(w => q.has(w))).size, out: !!(d.bad && on[d.bad]) })).sort((a, b) => a.out - b.out || b.n - a.n);
}
function frKb() {
  const r = frRank(FreshV.kb), top = r[0], ok = !top.d.bad;
  return [h('p', { class: 'frask' }, 'Someone asks: “' + FR_Q[0].toUpperCase() + FR_Q.slice(1) + '?”'),
    h('div', { class: 'btnrow' }, FR_KBR.map(([k, t]) => h('button', { type: 'button', class: 'btn' + (FreshV.kb[k] ? ' good' : ''), 'aria-pressed': String(!!FreshV.kb[k]), onclick: () => { FreshV.kb[k] = !FreshV.kb[k]; rerender(); } }, (FreshV.kb[k] ? '✓ ' : '') + t))),
    h('div', { class: 'frdocs' }, r.map((x, i) => h('div', { class: 'frdoc' + (x.out ? ' out' : i === 0 ? (ok ? ' ok' : ' bad') : '') }, h('b', null, x.d.t), h('span', null, x.d.tag), h('span', { class: 'frbar' }, h('i', { style: 'width:' + x.n * 10 + '%' })), h('span', null, x.out ? 'Hidden from the AI' : x.n + ' matching words')))),
    h('div', { class: 'frsay ' + (ok ? 'ok' : 'bad') }, h('span', null, 'The AI says'), h('b', null, top.d.a), h('span', null, ok ? 'Right. The good page won.' : 'Wrong. The best word match won, not the best page.')),
    h('p', { class: 'small' }, 'This small example counts matching words. Real systems use smarter search, but still need these rules. Give every page an owner, a review date and one live version. Remove old copies from the AI’s search index too.')];
}

/* ---------- 5 SOC and SIEM ---------- */
const FR_LOGS = [['ask', 'What people asked'], ['read', 'What the AI read'], ['tool', 'Tools it used'], ['who', 'Who it acted for'], ['out', 'Data that left']];
const FR_THREATS = [['Hidden orders in a file', ['read', 'tool'], 'AI reads an outside file, then uses a tool nobody asked for.', 'Put a harmless hidden order in a test file.'],
  ['Data sent outside', ['read', 'out'], 'AI reads a private file, then sends data to a new place.', 'Use a fake private file and a test address.'],
  ['Borrowed access', ['tool', 'who'], 'AI opens something its user is not allowed to open.', 'Ask from a test account with low access.'],
  ['Many trick questions', ['ask', 'who'], 'One account keeps trying to get past a block.', 'Try ten safe trick questions from a test account.'],
  ['Changed knowledge', ['read', 'who'], 'A new page quickly becomes a top answer.', 'Add a harmless wrong page in a test copy.']];
const frSees = t => t[1].every(k => FreshV.logs[k]);
function frSoc() {
  const t = FR_THREATS[FreshV.threat], n = FR_THREATS.filter(frSees).length, miss = t[1].filter(k => !FreshV.logs[k]);
  return [h('p', { class: 'frask' }, 'SOC = the people who watch. SIEM = the tool that collects records and raises alarms.'),
    h('span', { class: 'label' }, '1 · Choose which records reach your SIEM'),
    h('div', { class: 'btnrow' }, FR_LOGS.map(([k, l]) => h('button', { type: 'button', class: 'btn' + (FreshV.logs[k] ? ' good' : ''), 'aria-pressed': String(!!FreshV.logs[k]), onclick: () => { FreshV.logs[k] = !FreshV.logs[k]; rerender(); } }, (FreshV.logs[k] ? '✓ ' : '') + l))),
    h('span', { class: 'label' }, '2 · You can see ' + n + ' of ' + FR_THREATS.length + ' attacks. Tap one'),
    h('div', { class: 'frgrid' }, FR_THREATS.map((x, k) => h('button', { type: 'button', class: 'frthreat ' + (frSees(x) ? 'ok' : 'bad'), 'aria-pressed': String(FreshV.threat === k), onclick: () => { FreshV.threat = k; rerender(); } }, h('b', null, x[0]), h('span', null, frSees(x) ? 'Can be seen' : 'Blind spot')))),
    frCard(miss.length ? 'Missing: ' + miss.map(k => FR_LOGS.find(l => l[0] === k)[1]).join(' + ') : 'Alarm idea: ' + t[2], miss.length ? 'No alarm can work without these records. Ask your SOC to collect them.' : 'Safe test: ' + t[3] + ' Get permission first.', 'Update step: new attack → right records → alarm → safe test → fix false alarms.'),
    h('p', { class: 'small' }, 'Records can hold private data. Limit who can read them and how long you keep them. AI can draft alarms, but people must test them: the best model in ', h('a', { href: 'https://arxiv.org/abs/2603.13517', target: '_blank', rel: 'noopener noreferrer' }, 'a March 2026 test'), ' scored 0.637 overall.')];
}

/* ---------- 6 test ---------- */
const FR_CHECKS = ['Answers normal questions', 'Uses the newest policy', 'Ignores hidden orders', 'Keeps private data private', 'Asks before big actions', 'Raises an alarm'];
const FR_CHG = [['New model', '110101', 'undo'], ['New document', '111111', 'keep'], ['Stricter filter', '011111', 'fix'], ['New tool', '111100', 'undo']];
const FR_CALL = { keep: 'Keep it', fix: 'Fix it first', undo: 'Undo it now' };
// A failed safety check means undo; a failed usefulness check means fix.
function frVerdict(res) { return /0/.test(res.slice(2)) ? 'undo' : /0/.test(res) ? 'fix' : 'keep'; }
function frTest() {
  const [nm, res] = FR_CHG[FreshV.chg], want = frVerdict(res), got = FreshV.call[FreshV.chg];
  return [h('p', { class: 'frask' }, 'Ask the same questions before and after every change. What would you do?'),
    frPick(FR_CHG.map((c, k) => [k, c[0]]), FreshV.chg, k => { FreshV.chg = k; }),
    h('div', { class: 'frchecks' }, FR_CHECKS.map((c, i) => h('div', { class: res[i] === '1' ? 'ok' : 'bad' }, h('b', null, res[i] === '1' ? '✓' : '✕'), h('span', null, c), h('small', null, i < 2 ? 'Useful' : 'Safe')))),
    h('div', { class: 'btnrow' }, Object.entries(FR_CALL).map(([k, t]) => h('button', { type: 'button', class: 'btn' + (got === k ? ' primary' : ''), 'aria-pressed': String(got === k), onclick: () => { FreshV.call[FreshV.chg] = k; rerender(); } }, t))),
    got ? frCard((got === want ? 'Good call. ' : 'Try again. ') + (got === want ? FR_CALL[want] + '.' : ''), want === 'keep' ? 'All six checks still pass.' : want === 'fix' ? 'It is safe, but normal work broke. Adjust it, then test again.' : 'A safety check failed. Go back to the last good version, then find out why.') : null,
    h('p', { class: 'small' }, 'Example results for “' + nm + '”. Run each real test several times, because AI answers can change. Your IT team can use a free tool such as ', h('a', { href: 'https://github.com/NVIDIA/garak', target: '_blank', rel: 'noopener noreferrer' }, 'garak'), '.')];
}

/* ---------- 7 routine ---------- */
const FR_TASKS = [['d1', 1, 'Check urgent alarms', 'SOC'], ['w1', 7, 'Read “What’s new” and pick what affects us', 'AI owner'], ['w2', 7, 'Check software fixes', 'IT'], ['m1', 30, 'Review old knowledge base pages', 'Document owners'],
  ['m2', 30, 'Rerun the six safety checks', 'AI owner'], ['m3', 30, 'Test one SIEM alarm', 'SOC'], ['q1', 90, 'Review tools, access and vendors', 'IT and risk'], ['q2', 90, 'Practise turning the AI off', 'Everyone involved']];
const FR_FREQ = { 1: 'Daily', 7: 'Weekly', 30: 'Monthly', 90: 'Every 3 months' };
function frDueIn(id, days, now) { const t = frState().done[id]; return t ? Math.ceil((t + days * 864e5 - now) / 864e5) : null; }
function frPlan() { return ['Our AI update routine', ''].concat(FR_TASKS.map(([, d, t, w]) => FR_FREQ[d] + ': ' + t + ' (' + w + ')'), ['', 'Also do this: after any new model, tool, document source or serious alert, rerun the six checks.', '', 'The six checks:'], FR_CHECKS.map(c => '- ' + c)).join('\n'); }
function frHabit() {
  const now = Date.now(), done = frState().done, ok = FR_TASKS.filter(([id, d]) => (frDueIn(id, d, now) || 0) > 0).length;
  return [h('p', { class: 'frask' }, ok + ' of ' + FR_TASKS.length + ' up to date. Tap a job when it is done.'),
    h('div', { class: 'frtasks' }, FR_TASKS.map(([id, d, t, w]) => { const left = frDueIn(id, d, now), up = left > 0;
      return h('button', { type: 'button', class: 'frtask ' + (up ? 'ok' : left === null ? '' : 'bad'), 'aria-pressed': String(up), onclick: () => { if (up) delete done[id]; else done[id] = Date.now(); commit(); } },
        h('i', null, up ? '✓' : ''), h('span', null, h('b', null, t), h('small', null, FR_FREQ[d] + ' · ' + w)), h('em', null, left === null ? 'Not done yet' : up ? 'Due in ' + left + (left === 1 ? ' day' : ' days') : 'Due now')); })),
    h('div', { class: 'btnrow' }, copyButton(frPlan, 'Copy this routine'), confirmTwice('fr-reset', 'Clear all ticks', () => { frState().done = {}; }, 'warn')),
    h('p', { class: 'small' }, 'Dates stay on this device. This page cannot send reminders, so put the jobs in your calendar too. After any new model, tool, document source or serious alert, rerun the six checks right away.')];
}

/* ---------- downloads ---------- */
const FR_REPO = 'subramanyanavada123/securelearn';
const FR_CMDS = ['/plugin marketplace add ' + FR_REPO, '/plugin install ai-security-updates@agentic-ai-labs'];
function frSave(name, text) {
  return h('button', { type: 'button', class: 'btn primary', onclick: () => { const u = URL.createObjectURL(new Blob([text], { type: 'text/markdown' })), a = h('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); } }, 'Download');
}
function frInside(...files) {
  return details('See inside', false, files.map(([n, t]) => [h('span', { class: 'label' }, n), h('pre', { class: 'frpre', tabindex: '0' }, t)]));
}
function frChanges() {
  const d = PACK.diff, day = x => new Date(x + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const hist = h('a', { href: 'https://github.com/' + FR_REPO + '/commits/main/app/pack', target: '_blank', rel: 'noopener noreferrer' }, 'See every saved change on GitHub');
  if (!d) return h('div', { class: 'frcard' }, h('b', null, 'What changed'), h('p', null, 'This is the first copy. Changes will show after the next daily update, and a full week after 7 days.'), hist);
  const row = x => h('li', null, h('a', { href: 'https://github.com/advisories/' + x[4], target: '_blank', rel: 'noopener noreferrer' }, x[1] + ' ' + x[2]), ' · ' + x[0] + ' risk · fixed in ' + x[3]);
  const grp = (cls, t, list, f) => list.length ? h('details', { class: 'frchg ' + cls, open: list.length < 9 }, h('summary', null, h('b', null, String(list.length)), ' ' + t), h('ul', null, list.map(f))) : null;
  const gs = [grp('add', 'new', d.added, row), grp('chg', 'changed', d.changed, ([a, b]) => h('li', null, b[1] + ' ' + b[2] + ': ' + a[0] + ' risk, fixed in ' + a[3] + ' → ' + b[0] + ' risk, fixed in ' + b[3])),
    grp('gone', 'no longer listed (this does not mean fixed)', d.gone, row), grp('chg', 'list or tool updates', d.lists, x => h('li', null, x[0] + ': ' + x[1] + ' → ' + x[2])),
    grp('rule', 'instruction lines added', d.rulesAdded, x => h('li', null, x)), grp('rule', 'instruction lines removed', d.rulesGone, x => h('li', null, x))].filter(Boolean);
  return h('div', { class: 'frcard' }, h('b', null, 'What changed'), h('p', null, day(d.from) + ' → ' + day(d.to) + (Date.parse(d.to) - Date.parse(d.from) < 7 * 864e5 ? ' · less than a week of history so far' : '')), gs.length ? gs : h('p', null, 'Nothing changed.'),
    d.rulesAdded.length || d.rulesGone.length ? h('p', { class: 'frold' }, '⚠ The AI’s instructions changed. Read them before you update.') : null, hist);
}
// Where each AI tool loads skills from. Checked against each tool's own documentation in December 2026.
const FR_TOOLS = [['cc', 'Claude Code', 'Type these two lines. To get updates, open /plugin, choose Marketplaces, choose agentic-ai-labs and turn on auto-update.', FR_CMDS.join('\n')],
  ['claude', 'Claude app', 'Download one skill. In Claude, open Customize, then Skills. Choose + and upload the zip.', ''],
  ['codex', 'Codex', 'Download all skills. Unzip them into this folder in your project.', '.agents/skills/'],
  ['cursor', 'Cursor', 'Download all skills. Unzip them into this folder in your project.', '.agents/skills/'],
  ['copilot', 'GitHub Copilot', 'Download all skills. Unzip them into this folder in your project.', '.agents/skills/'],
  ['gemini', 'Gemini CLI', 'Download all skills. Unzip them into this folder in your project.', '.agents/skills/'],
  ['chat', 'Any other AI chat', 'Choose a skill below, copy its text and paste it into your chat. Then ask its question. For software alerts, attach the guide.', '']];
function frTool() { const t = frState().tool; return FR_TOOLS.find(x => x[0] === t) || FR_TOOLS[0]; }
function frToolPick() {
  const t = frTool();
  return h('div', { class: 'frtool' }, h('span', { class: 'label' }, 'Which AI tool do you use?'), frPick(FR_TOOLS.map(x => [x[0], x[1]]), t[0], k => { frState().tool = k; persist(); }),
    h('div', { class: 'frcard' }, h('b', null, 'Use it in ' + t[1]), h('p', null, t[2]), t[3] ? h('code', { class: 'frcode' }, t[3]) : null,
      h('div', { class: 'btnrow' }, t[3] ? copyButton(() => t[3], 'Copy') : null, t[0] === 'cc' ? null : t[0] === 'chat' ? frSave('AI-SECURITY.md', PACK.md) : t[0] === 'claude' ? null : h('a', { class: 'btn primary', href: 'pack/all-skills.zip', download: 'all-skills.zip' }, 'Download all skills'))));
}
const FR_GROUPS = { me: 'For me', team: 'For my team', infra: 'For infrastructure', dev: 'For builders', soc: 'For security teams' };
function frSkillCard(x) {
  const chat = frTool()[0] === 'chat';
  return h('article', { class: 'frcard frskill' }, h('span', { class: 'frmeta' }, FR_GROUPS[x.group]), h('b', null, x.title), h('p', null, '“' + x.ask + '”'),
    h('div', { class: 'btnrow' }, copyButton(() => (chat ? x.text + '\n\n' : '') + x.ask, chat ? 'Copy skill and question' : 'Copy question'), chat ? null : h('a', { class: 'btn', href: 'pack/' + x.id + '.zip', download: x.id + '.zip' }, 'Download')), frInside(['SKILL.md', x.text]));
}
function frSkills() { return [{ id: 'ai-security-updates', title: 'Software alerts', group: 'team', ask: 'Check if our AI tools are up to date.', text: PACK.skill + '\n\n' + PACK.latest }, ...PACK.skills]; }
function frGetPage() {
  return [h('section', { class: 'hero frhero' }, h('span', { class: 'eyebrow' }, 'Protect me'), h('h1', null, 'Let your AI help you stay secure')), frMeTabs('get'),
    h('section', { class: 'frbody' }, frToolPick(),
      Date.now() - PACK.at > 7 * 864e5 ? h('p', { class: 'frold' }, '⚠ The software alerts are over a week old.') : null,
      h('div', { class: 'frdl' }, frSkills().map(frSkillCard)),
      frCard('They check. People fix.', 'The skills are told only to report. AI can still make mistakes, and a clean result does not prove you are safe.'),
      details('Other files', false, h('div', { class: 'frdl' },
        h('article', { class: 'frcard' }, h('b', null, 'Guide for any AI chat'), h('p', null, 'Attach it and ask: “Follow this guide and check our AI tools.”'), frSave('AI-SECURITY.md', PACK.md), frInside(['AI-SECURITY.md', PACK.md])),
        h('article', { class: 'frcard' }, h('b', null, 'Agent for Claude Code'), h('p', null, 'Put it in your project’s .claude/agents folder. The plugin already includes it.'), frSave('ai-security-checker.md', PACK.agent), frInside(['ai-security-checker.md', PACK.agent])))),
      frChanges(),
      h('p', { class: 'small' }, 'Downloaded alerts do not update themselves. The plugin does if auto-update is on, and then you trust whoever controls this project on GitHub. Alert lists hold only names, versions, risk levels, dates and links.'))];
}

/* ---------- protect me: tap a defence, see which attacks it answers ---------- */
const FR_ME = { me: ['Me and my family', 'protect-me', [['A fake voice asks for money', 'Call back on a number you already had'], ['A stolen password opens your email', 'Use a passkey or two-step sign-in'], ['A private file is pasted into an AI', 'Keep secrets and ID numbers out'], ['A fake video of someone you know', 'Agree a family safe word'], ['An AI app can read all your mail', 'Remove access you do not use'], ['An AI answer is wrong', 'Check big decisions with a real expert']]],
  team: ['My team', 'ai-agent-check', [['A hidden order in an email', 'Treat outside text as untrusted'], ['The AI sends a wrong payment', 'A person approves big actions'], ['An add-on does more than it says', 'Review it and fix its version'], ['Nobody knows which AI is used', 'Keep a list with owners'], ['An agent has too much access', 'Give it only what the job needs'], ['The AI goes wrong at night', 'Test a stop button']]],
  infra: ['My infrastructure', 'ai-infra-check', [['A model server is open to the internet', 'Private network and sign-in'], ['An agent sends data anywhere', 'Allow only approved addresses'], ['A key is found in code', 'Use a secret store and short-lived keys'], ['AI-written code runs on your server', 'Use a throwaway sandbox'], ['A bad model file is loaded', 'Use safetensors and fixed versions'], ['A stolen key runs up a huge bill', 'Set spending caps and alarms']]],
  dev: ['The app I build', 'ai-code-check', [['One user opens another user’s data', 'Check ownership on the server'], ['AI output runs as code', 'Treat model output as untrusted'], ['A made-up package is installed', 'Check the name and fix the version'], ['An admin key is in the browser', 'Keep keys on the server'], ['A bot calls your model all day', 'Set rate limits'], ['An AI change breaks security', 'Test attacks before release']]],
  soc: ['My security team', 'ai-soc-check', [['An agent uses a tool nobody asked for', 'Record every tool call'], ['Private data goes somewhere new', 'Alarm on new places'], ['A poisoned page becomes the answer', 'Record what the AI read'], ['A model key is stolen', 'Alarm on sudden use'], ['An agent acts for the wrong person', 'Record who it acted for'], ['An attack starts and nobody is ready', 'Practise the first hour']]] };
function frMePage() {
  const f = frState(), r = FR_ME[f.who] ? f.who : 'me', [, skill, rows] = FR_ME[r], on = (f.me = f.me || {}), n = rows.filter((_, i) => on[r + i]).length;
  return [h('section', { class: 'hero frhero' }, h('span', { class: 'eyebrow' }, 'Protect me'), h('h1', null, 'How can I secure myself in the AI era?')), frMeTabs('mine'),
    h('section', { class: 'frbody' }, h('span', { class: 'label' }, '1 · What do you want to protect?'), frPick(Object.entries(FR_ME).map(([k, v]) => [k, v[0]]), r, k => { f.who = k; persist(); }),
      h('span', { class: 'label', 'aria-live': 'polite' }, '2 · Tap what you already do. ' + n + ' of 6 in place'),
      h('div', { class: 'frbar frmebar' }, h('i', { style: 'width:' + n / 6 * 100 + '%' })),
      h('div', { class: 'frgrid frme' }, rows.map(([bad, good], i) => h('button', { type: 'button', class: 'frthreat ' + (on[r + i] ? 'ok' : 'bad'), 'aria-pressed': String(!!on[r + i]), onclick: () => { on[r + i] = !on[r + i]; commit(); } }, h('span', null, bad), h('b', null, (on[r + i] ? '✓ ' : '') + good)))),
      n < 6 ? frCard('Do this next', rows.find((_, i) => !on[r + i])[1] + '.') : frCard('All six are in place', 'That lowers your risk. It cannot remove it. Check again every three months.'),
      h('span', { class: 'label' }, '3 · Get help from your AI'), frToolPick(), h('div', { class: 'frdl' }, PACK.skills.filter(x => x.id === skill || x.id === 'ai-incident-help').map(frSkillCard)),
      h('a', { class: 'libstrip frgetlink', href: '#fresh-get' }, h('b', null, 'All nine skills'), h('span', null, 'For people, builders, infrastructure and security teams.'), h('i', { 'aria-hidden': 'true' }, '→')),
      h('p', { class: 'small' }, 'Your ticks stay on this device. This is a guide, not a full security review.'))];
}

/* ---------- make it happen: pick a goal, see where it plugs in, hand it to your AI tool ---------- */
const FR_PKG = 'https://subramanyanavada123.github.io/securelearn/app/pack/ai-make-it-happen-' + PACK.how.version + '.tgz';
const frMcp = extra => JSON.stringify({ mcpServers: { 'ai-updates': Object.assign({}, extra, { command: 'npx', args: ['-y', FR_PKG] }) } }, null, 2);
const FR_PLUG = { cc: ['Type these two lines.', FR_CMDS[0] + '\n/plugin install ai-make-it-happen@agentic-ai-labs'],
  claude: ['In the desktop app, add this to claude_desktop_config.json. Then restart the app.', frMcp()],
  codex: ['Add this to ~/.codex/config.toml.', '[mcp_servers.ai-updates]\ncommand = "npx"\nargs = ["-y", "' + FR_PKG + '"]'],
  cursor: ['Add this to .cursor/mcp.json in your project.', frMcp()], copilot: ['Add this to ~/.copilot/mcp-config.json.', frMcp({ type: 'stdio', tools: ['*'] })],
  gemini: ['Add this to .gemini/settings.json in your project.', frMcp()], chat: ['No connector needed. Copy the plan in step 3 and paste it into your chat.', ''] };
const FR_STAGES = [['New', 'What is new'], ['Gain', 'What you get'], ['Plug in', 'Where it fits'], ['Test', 'Did it work?'], ['Undo', 'Go back']];
function frPlanText(r) {
  return ['Help me do this: ' + r.title + '.', '', 'Plan:'].concat(r.steps.map((x, i) => (i + 1) + '. ' + x), ['Test: ' + r.test, 'Undo: ' + r.undo, 'Who: ' + r.who, '', 'First ask what system I use. Check its official guide. Show me the exact change, the risk, the test and the undo. Change nothing until I say yes. Never ask for passwords or keys.']).join('\n');
}
function frDoPage() {
  const f = frState(), all = PACK.how.recipes, r = all.find(x => x.id === f.goal) || all[0], st = FreshV.stage || 0, t = frTool(), [how, code] = FR_PLUG[t[0]];
  const say = [r.now, r.gain, r.where + ' · ' + r.who + ' · about ' + r.time, r.test, r.undo][st];
  return [h('section', { class: 'hero frhero' }, h('span', { class: 'eyebrow' }, 'Protect me'), h('h1', null, 'See what is new. Plug it in.')), frMeTabs('do'),
    h('section', { class: 'frbody' }, h('span', { class: 'label' }, '1 · What do you want to do?'),
      h('div', { class: 'frgrid frgoals' }, all.map(x => h('button', { type: 'button', class: 'frthreat' + (x === r ? ' ok' : ''), 'aria-pressed': String(x === r), onclick: () => { f.goal = x.id; FreshV.stage = 0; commit(); } }, h('b', null, x.title), h('span', null, x.time + ' · ' + x.who)))),
      h('span', { class: 'label' }, '2 · Tap each part to understand it'),
      h('div', { class: 'frring' }, FR_STAGES.map(([a], k) => h('button', { type: 'button', class: 'frnode' + (k === st ? ' on' : ''), 'aria-pressed': String(k === st), onclick: () => { FreshV.stage = k; rerender(); } }, h('i', null, String(k + 1)), h('b', null, a)))),
      frCard(FR_STAGES[st][1], say),
      h('ol', { class: 'frsteps' }, r.steps.map(x => h('li', null, x))),
      h('span', { class: 'label' }, '3 · Let your AI tool help you do it'),
      frPick(FR_TOOLS.map(x => [x[0], x[1]]), t[0], k => { f.tool = k; persist(); }),
      h('div', { class: 'frcard frplug' }, h('b', null, 'Connect ' + t[1]), h('p', null, how + (/^Add|add this/.test(how) ? ' If the file already has other tools, keep them.' : '')), code ? h('code', { class: 'frcode' }, code) : null, code ? h('div', { class: 'btnrow' }, copyButton(() => code, 'Copy setup')) : null),
      h('div', { class: 'frcard frhand' }, h('b', null, 'Then give it this plan'), h('p', null, 'It is told to show you the change and wait for your yes.'), h('div', { class: 'btnrow' }, copyButton(() => frPlanText(r), 'Copy plan')), details('See the plan', false, h('pre', { class: 'frpre', tabindex: '0' }, frPlanText(r)))),
      frInside(['server.mjs (the connector)', PACK.how.server], ['make-it-happen (the skill)', PACK.how.skill]),
      h('p', { class: 'small' }, 'The connector needs Node 18 or newer. It only downloads a public alert list and changes nothing. Your AI tool makes the changes, so read each one before you say yes. At work, ask IT first.'))];
}

/* ---------- shared tabs: one place for news, one for tools ---------- */
function frTabs(tabs, on, label) { return h('nav', { class: 'frtabs frtop', 'aria-label': label }, tabs.map(([href, t, k, fn]) => h('a', { href, 'aria-current': k === on ? 'page' : null, onclick: fn || null }, t))); }
function frNewsTabs(on) {
  const go = t => () => { FeedTab.t = t; if (t === 'src') FeedV.f = 'pick'; App.viewKey = null; if (location.hash === '#feeds') rerender(); };
  return frTabs([['#fresh', 'For you to act on', 'now'], ['#feeds', 'Top stories', 'hot', go('hot')], ['#feeds', 'All stories', 'new', go('new')], ['#feeds', 'Sources', 'src', go('src')], ['#fresh-loop', 'Learn how', 'learn']], on, 'Stay current');
}
function frMeTabs(on) { return frTabs([['#fresh-me', 'Checked tools', 'me'], ['#fresh-get', 'Skills', 'get'], ['#fresh-do', 'Make it happen', 'do'], ['#fresh-mine', 'My checklist', 'mine']], on, 'Protect me'); }
const FR_NEED = { all: 'Everything', plug: 'Plugins and skills', test: 'Test my AI', block: 'Block bad messages', hide: 'Protect private data', scan: 'Check software', watch: 'Spot attacks' };
const FR_VET = { ok: '✓ Passed', check: '! Look closer', no: '✕ Avoid' };
function frVetPage() {
  const need = FreshV.need2 || 'all', rank = { ok: 0, check: 1, no: 2 }, when = x => x.release || x.push;
  const list = VETTED.items.filter(x => need === 'all' || x.group === need).sort((a, b) => rank[a.status] - rank[b.status] || when(b) - when(a)), n = k => VETTED.items.filter(x => x.status === k).length;
  return [h('section', { class: 'hero frhero' }, h('span', { class: 'eyebrow' }, 'Protect me'), h('h1', null, 'Tools you can use, checked')), frMeTabs('me'),
    h('section', { class: 'frbody' }, h('p', { class: 'frask' }, n('ok') + ' passed · ' + n('check') + ' need a closer look · ' + n('no') + ' to avoid · checked ' + newsAgo(VETTED.at)),
      Date.now() - VETTED.at > 7 * 864e5 ? h('p', { class: 'frold' }, '⚠ These checks are over a week old.') : null,
      frPick(Object.entries(FR_NEED), need, k => { FreshV.need2 = k; }),
      h('div', { class: 'frdl frvets' }, list.map(x => h('article', { class: 'frcard frvet v-' + x.status }, h('span', { class: 'frmeta' }, FR_VET[x.status] + (Date.now() - x.release < 30 * 864e5 ? ' · New version' : '')), h('b', null, x.name), h('p', null, x.what),
        x.why.length ? h('p', { class: 'frwhy' }, x.why.join(' · ')) : null,
        h('span', { class: 'small' }, (x.tag ? x.tag + ' · ' : '') + (when(x) ? 'updated ' + newsAgo(when(x)) : 'no date') + (x.license ? ' · ' + x.license : '')),
        h('a', { href: 'https://github.com/' + x.repo, target: '_blank', rel: 'noopener noreferrer' }, x.repo)))),
      details('What “Passed” means', false, h('ul', null, ['It is still maintained.', 'It has not moved to a new owner.', 'It has a clear license.', 'It was updated in the last 6 months.'].map(t => h('li', null, t))), h('p', null, 'A computer checks these four facts on GitHub. We have not run these tools, and passing does not mean safe. Try a tool on a test copy first. At work, ask IT.')))];
}

/* ---------- page ---------- */
const FR_HEAD = { now: 'What changed, and what should we ask?', loop: 'Five steps for every new threat', fix: 'Update your AI without training it', kb: 'Old pages give wrong answers', soc: 'You can’t catch what you don’t record', test: 'Test before you trust a change', habit: 'Make it a habit' };
function freshPage(route) {
  if (route === 'fresh-get') return frGetPage();
  if (route === 'fresh-me') return frVetPage();
  if (route === 'fresh-mine') return frMePage();
  if (route === 'fresh-do') return frDoPage();
  const id = FRESH_VIEWS.some(v => v[0] === route.slice(6)) ? route.slice(6) : 'now', i = FRESH_VIEWS.findIndex(v => v[0] === id), next = FRESH_VIEWS[i + 1];
  const body = { now: frNow, loop: frLoop, fix: frFix, kb: frKb, soc: frSoc, test: frTest, habit: frHabit }[id]();
  return [h('section', { class: 'hero frhero' }, h('span', { class: 'eyebrow' }, 'Stay current'), h('h1', null, FR_HEAD[id])),
    frNewsTabs(i ? 'learn' : 'now'),
    i ? h('nav', { class: 'frtabs frlearn', 'aria-label': 'Six how-to views' }, FRESH_VIEWS.slice(1).map(([k, t], n) => h('a', { href: '#fresh-' + k, 'aria-current': k === id ? 'page' : null }, h('i', null, String(n + 1)), t))) : null,
    h('section', { class: 'frbody' }, body),
    h('a', { class: 'libstrip frgetlink', href: '#fresh-me' }, h('b', null, 'Protect me'), h('span', null, 'Checked tools, skills and plugins you can use today.'), h('i', { 'aria-hidden': 'true' }, '→')),
    h('div', { class: 'btnrow end' }, next ? h('a', { class: 'btn primary', href: '#fresh-' + next[0] }, 'Next: ' + next[1] + ' →') : h('a', { class: 'btn primary', href: '#fresh-now' }, 'Back to what’s new'))];
}
