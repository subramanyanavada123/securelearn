#!/usr/bin/env node
// AI updates: a small MCP server with no dependencies. It changes nothing on your computer.
// Its only network use is to download one public list. What you type is never sent.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const RECIPES = JSON.parse(readFileSync(new URL('./recipes.json', import.meta.url), 'utf8'));
const FEED = 'https://subramanyanavada123.github.io/securelearn/app/pack/feed.json';
const INFO = { name: 'ai-updates', version: '1.0.0' }, MODERN = '2026-07-28', LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const PKGS = ['mcp', '@modelcontextprotocol/sdk', 'fastmcp', 'langchain', 'langchain-core', 'langgraph', 'llama-index', 'litellm', 'transformers', 'vllm', 'gradio', 'n8n', 'flowise', 'open-webui', 'mlflow', 'ray'];
const VER = /^v?\d[\w.+-]{0,30}$/, RANGE = /^(<=|>=|<|>|=) ?v?\d[\w.+-]{0,30}$/, GHSA = /^GHSA(-[23456789cfghjmpqrvwx]{4}){3}$/, DAY = /^\d{4}-\d\d-\d\d$/;
const okRange = r => typeof r === 'string' && r.length < 80 && r.split(',').every(x => RANGE.test(x.trim()));

// Check every field again here, so words hidden in the list never reach the AI.
export function cleanFeed(f) {
  if (!f || !DAY.test(f.checked) || !Array.isArray(f.alerts)) throw new Error('bad list');
  return { checked: f.checked, complete: f.complete === true,
    alerts: f.alerts.filter(a => a && ['critical', 'high', 'medium', 'low'].includes(a.risk) && PKGS.includes(a.package) && okRange(a.affected) && (a.fixed === '' || VER.test(a.fixed)) && GHSA.test(a.id) && DAY.test(a.published))
      .slice(0, 300).map(a => ({ risk: a.risk, package: a.package, affected: a.affected, fixed: a.fixed || 'none listed', published: a.published, link: 'https://github.com/advisories/' + a.id })) };
}
let cache = null, at = 0;
async function feed() {
  if (cache && Date.now() - at < 15 * 60000) return cache;
  const url = process.env.AI_UPDATES_FEED || FEED;
  const r = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const t = await r.text(); if (t.length > 500000) throw new Error('list too big');
  cache = cleanFeed(JSON.parse(t)); at = Date.now(); return cache;
}

// Compare plain versions. An early version (rc, beta and so on) the user runs is answered "not sure".
const parse = v => { const m = /^v?(\d+(?:\.\d+)*)(.*)$/.exec(v); return m && { n: m[1].split('.').map(Number), pre: m[2] }; };
export function inRange(version, range) {
  const v = VER.test(version) && parse(version); if (!v || v.pre) return null;
  for (const part of range.split(',')) {
    const [, op, b] = /^(<=|>=|<|>|=) ?(.+)$/.exec(part.trim()), w = parse(b); if (!w || /post|\+/.test(w.pre)) return null;
    let c = 0; for (let i = 0; i < Math.max(v.n.length, w.n.length) && !c; i++) c = Math.sign((v.n[i] || 0) - (w.n[i] || 0));
    if (!c && w.pre) c = 1;   // the final release comes after its early versions
    if (!({ '<': c < 0, '<=': c <= 0, '>': c > 0, '>=': c >= 0, '=': c === 0 })[op]) return false;
  }
  return true;
}
const age = d => Math.floor((Date.now() - Date.parse(d)) / 864e5);
const head = f => ({ checked_on: f.checked, warning: age(f.checked) > 7 ? 'This list is over 7 days old. Newer problems may be missing.' : !f.complete ? 'Some sources did not answer. Parts may be older.' : undefined });

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true };
const TOOLS = [
  { name: 'whats_new', title: 'What is new', description: 'List recent security alerts for 16 common AI packages. Not a full history.', inputSchema: { type: 'object', properties: { days: { type: 'integer', minimum: 1, maximum: 90, description: 'How many days back. Default 30.' } }, additionalProperties: false }, annotations: { ...RO, openWorldHint: true } },
  { name: 'check_versions', title: 'Check my versions', description: 'Compare package versions with recent alerts. The comparison happens on this computer and the versions are not sent anywhere.', inputSchema: { type: 'object', properties: { packages: { type: 'array', minItems: 1, maxItems: 200, items: { type: 'object', properties: { name: { type: 'string' }, version: { type: 'string' } }, required: ['name', 'version'], additionalProperties: false } } }, required: ['packages'], additionalProperties: false }, annotations: { ...RO, openWorldHint: true } },
  { name: 'list_plans', title: 'What can I do', description: 'List new things a person can do with AI, and what they gain.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: { ...RO, openWorldHint: false } },
  { name: 'get_plan', title: 'How do I do it', description: 'Get one plan: where it plugs in, steps, owner, test and undo.', inputSchema: { type: 'object', properties: { id: { type: 'string', enum: RECIPES.map(r => r.id) } }, required: ['id'], additionalProperties: false }, annotations: { ...RO, openWorldHint: false } }];
class BadInput extends Error {}
async function call(name, a = {}) {
  if (name === 'list_plans') return RECIPES.map(({ id, title, gain, time, who }) => ({ id, title, gain, time, who }));
  if (name === 'get_plan') { const r = RECIPES.find(x => x.id === a.id); if (!r) throw new BadInput('Unknown plan. Use list_plans.'); return { ...r, rule: 'Show this plan first. Change nothing until the person says yes.' }; }
  if (name === 'whats_new') {
    const d = a.days ?? 30; if (!Number.isInteger(d) || d < 1 || d > 90) throw new BadInput('days must be a whole number from 1 to 90.');
    const f = await feed(); return { ...head(f), days: d, alerts: f.alerts.filter(x => age(x.published) <= d), note: 'Covers only: ' + PKGS.join(', ') };
  }
  if (!Array.isArray(a.packages) || !a.packages.length || a.packages.length > 200 || a.packages.some(p => !p || typeof p.name !== 'string' || typeof p.version !== 'string')) throw new BadInput('packages must be a list of 1 to 200 names and versions.');
  const f = await feed();
  return { ...head(f), results: a.packages.map(({ name: n, version }) => {
    const p = n.trim().toLowerCase().replace(/_/g, '-'); if (!PKGS.includes(p)) return { name: n, version, result: 'not covered' };
    const rows = f.alerts.filter(x => x.package === p), hits = rows.filter(x => inRange(version, x.affected) === true), unsure = rows.some(x => inRange(version, x.affected) === null);
    return { name: n, version, result: hits.length ? 'match' : unsure ? 'not sure' : 'no match in this list', alerts: hits };
  }), note: 'No match does not mean safe.' };
}

export async function handle(m) {
  const id = m && m.id, ok = r => ({ jsonrpc: '2.0', id, result: r }), err = (code, message, data) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data ? { data } : {}) } });
  if (!m || Array.isArray(m) || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return err(-32600, 'Invalid request');
  if (id === undefined) return null;
  const meta = m.params && m.params._meta || {}, asked = meta['io.modelcontextprotocol/protocolVersion'], modern = asked !== undefined;
  if (modern && asked !== MODERN) return err(-32022, 'Unsupported protocol version', { supported: [MODERN, ...LEGACY], requested: asked });
  const wrap = (r, ttl) => ok(modern ? { resultType: 'complete', ...r, ...(ttl ? { ttlMs: ttl, cacheScope: 'public' } : {}), _meta: { 'io.modelcontextprotocol/serverInfo': INFO } } : r);
  const instructions = 'Use whats_new and check_versions for alerts, list_plans and get_plan for how-to plans. Say the checked date. Ask before changing anything.';
  switch (m.method) {
    case 'server/discover': return modern ? wrap({ supportedVersions: [MODERN, ...LEGACY], capabilities: { tools: {} }, instructions }, 3600000) : err(-32602, 'Protocol version missing');
    case 'initialize': { const v = m.params && m.params.protocolVersion; return ok({ protocolVersion: LEGACY.includes(v) ? v : LEGACY[0], capabilities: { tools: {} }, serverInfo: INFO, instructions }); }
    case 'ping': return wrap({});
    case 'tools/list': return wrap({ tools: TOOLS }, 3600000);
    case 'tools/call': {
      const p = m.params || {}; if (!TOOLS.some(t => t.name === p.name)) return err(-32602, 'Unknown tool');
      try { return wrap({ content: [{ type: 'text', text: JSON.stringify(await call(p.name, p.arguments), null, 1) }], isError: false }); }
      catch (e) { return wrap({ content: [{ type: 'text', text: e instanceof BadInput ? e.message : 'The live list could not be read. Try again later. Do not guess.' }], isError: true }); }
    }
    default: return err(-32601, 'Method not found');
  }
}
if (!process.env.AI_UPDATES_NO_RUN) createInterface({ input: process.stdin }).on('line', async line => {
  if (!line.trim()) return;
  let m; try { m = JSON.parse(line); } catch { process.stdout.write('{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}\n'); return; }
  const r = await handle(m); if (r) process.stdout.write(JSON.stringify(r) + '\n');
});
