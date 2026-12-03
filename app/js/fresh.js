'use strict';
/* #fresh: Stay current. Seven views in plain words for people who run or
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
const FR_LOOP = [['Notice', 'Something changed.', 'A new attack, a software fix, a new rule, or a new model.', 'Open view 1 each week.'],
  ['Sort', 'Does it touch us?', 'Compare it with your list of AI tools, data and owners.', 'No list? Make that first.'],
  ['Choose', 'What is the smallest fix?', 'Block an action, update a document, or ask the vendor.', 'Use view 3.'],
  ['Change', 'Who makes the change?', 'One named owner and one date. Keep a way to undo it.', 'Write down the old setting.'],
  ['Test', 'Did it work?', 'Try the attack safely. Check that normal work still works.', 'Use view 6.']];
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
function frGetPage() {
  const card = (t, who, how, upd, files, ...act) => h('article', { class: 'frcard' }, h('span', { class: 'frmeta' }, who), h('b', null, t), h('p', null, how), h('span', { class: 'frdo' }, upd), h('div', { class: 'btnrow' }, act), frInside(...files));
  const SKF = [['SKILL.md', PACK.skill], ['latest.md', PACK.latest]], AGF = ['ai-security-checker.md', PACK.agent];
  return [h('section', { class: 'hero frhero' }, h('a', { class: 'back', href: '#fresh' }, '← Stay current'), h('span', { class: 'eyebrow' }, 'Downloads'), h('h1', null, 'Let your AI check for you')),
    h('section', { class: 'frbody' }, h('p', { class: 'frask' }, 'Each one carries ' + PACK.n + ' version checks, made ' + newsAgo(PACK.at) + '.'),
      Date.now() - PACK.at > 7 * 864e5 ? h('p', { class: 'frold' }, '⚠ These files are over a week old.') : null,
      frChanges(),
      h('div', { class: 'frdl' },
        card('Guide', 'Any AI chat · easiest', 'Attach it and ask: “Follow this guide and check our AI tools.”', 'Download again each week', [['AI-SECURITY.md', PACK.md]], frSave('AI-SECURITY.md', PACK.md)),
        card('Skill', 'Claude', 'In Claude, open Customize, then Skills. Choose + and upload this zip.', 'Download and upload again each week', SKF, h('a', { class: 'btn primary', href: 'pack/ai-security-updates.zip', download: 'ai-security-updates.zip' }, 'Download')),
        card('Agent', 'Claude Code', 'Put it in your project’s .claude/agents folder. Ask: “Use ai-security-checker.”', 'Download again each week', [AGF], frSave('ai-security-checker.md', PACK.agent)),
        card('Plugin', 'Claude Code · updates itself', 'Type these two lines. Then open /plugin, choose Marketplaces, choose agentic-ai-labs and turn on auto-update.', 'Includes the skill and the agent', [['plugin.json', PACK.plugin], ...SKF, AGF], h('code', { class: 'frcode' }, FR_CMDS.join('\n')), copyButton(() => FR_CMDS.join('\n'), 'Copy'))),
      frCard('They check. People fix.', 'They only report. They do not install fixes. A clean result does not prove you are safe.'),
      h('p', { class: 'small' }, 'The lists hold only software names, versions, risk levels, dates and links. They leave out outside text, which could hide orders for your AI. With auto-update on, you trust whoever controls this project on GitHub.'))];
}

/* ---------- page ---------- */
const FR_HEAD = { now: 'What changed, and what should we ask?', loop: 'Five steps for every new threat', fix: 'Update your AI without training it', kb: 'Old pages give wrong answers', soc: 'You can’t catch what you don’t record', test: 'Test before you trust a change', habit: 'Make it a habit' };
function freshPage(route) {
  if (route === 'fresh-get') return frGetPage();
  const id = FRESH_VIEWS.some(v => v[0] === route.slice(6)) ? route.slice(6) : 'now', i = FRESH_VIEWS.findIndex(v => v[0] === id), next = FRESH_VIEWS[i + 1];
  const body = { now: frNow, loop: frLoop, fix: frFix, kb: frKb, soc: frSoc, test: frTest, habit: frHabit }[id]();
  return [h('section', { class: 'hero frhero' }, h('span', { class: 'eyebrow' }, 'Stay current · view ' + (i + 1) + ' of 7'), h('h1', null, FR_HEAD[id])),
    h('nav', { class: 'frtabs', 'aria-label': 'Seven views' }, FRESH_VIEWS.map(([k, t], n) => h('a', { href: '#fresh-' + k, 'aria-current': k === id ? 'page' : null }, h('i', null, String(n + 1)), t))),
    h('section', { class: 'frbody' }, body),
    h('a', { class: 'libstrip frgetlink', href: '#fresh-get' }, h('b', null, 'Downloads'), h('span', null, 'A guide, skill, agent and plugin that check your AI tools.'), h('i', { 'aria-hidden': 'true' }, '→')),
    h('div', { class: 'btnrow end' }, next ? h('a', { class: 'btn primary', href: '#fresh-' + next[0] }, 'Next: ' + next[1] + ' →') : h('a', { class: 'btn primary', href: '#fresh-now' }, 'Back to what’s new'))];
}
