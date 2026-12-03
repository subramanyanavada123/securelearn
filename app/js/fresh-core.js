'use strict';
/* Stay current: the live sources and how to read them. No DOM use, so the
   same code runs in the page, in api/fresh.mjs and in scripts/pull-fresh.mjs. */

/* [GitHub repo, name, what it is, what to do when it changes] */
const FRESH_REPOS = [
  ['mitre-atlas/atlas-data', 'MITRE ATLAS', 'A public list of known attacks on AI', 'Ask your security team: “Which new attacks apply to us?”'],
  ['NVIDIA/garak', 'garak', 'A free tool that tests chatbots for weak spots', 'Ask whoever tests your AI to rerun the test with this version.'],
  ['SigmaHQ/sigma', 'Sigma rules', 'Free warning rules that can be converted for a SIEM', 'Ask your SOC: “Which of these new rules should we use?”']
];
const FRESH_PKGS = ['mcp', '@modelcontextprotocol/sdk', 'fastmcp', 'langchain', 'langchain-core', 'langgraph', 'llama-index', 'litellm', 'transformers', 'vllm', 'gradio', 'n8n', 'flowise', 'open-webui', 'mlflow', 'ray'];
const FRESH_API = 'https://api.github.com/';
const freshAdvUrl = () => FRESH_API + 'advisories?sort=published&per_page=30&affects=' + FRESH_PKGS.map(encodeURIComponent).join(',');
const freshRepoUrl = repo => FRESH_API + 'repos/' + repo + '/releases?per_page=1';
/* Strict checks: only version numbers and comparisons get through, never words. */
const freshVer = v => /^v?\d[\w.+-]{0,30}$/.test(v || '') ? v : '';
const freshRange = r => r && r.length < 80 && r.split(',').every(x => /^(<=|>=|<|>|=) ?v?\d[\w.+-]{0,30}$/.test(x.trim())) ? r : '';
const freshSafe = u => /^https:\/\/github\.com\//.test(u || '') ? u : '';

function freshAdvisories(list) {
  return (Array.isArray(list) ? list : []).filter(a => !a.withdrawn_at && !/^duplicate advisory/i.test(a.summary || '') && freshSafe(a.html_url)).map(a => {
    const hit = (a.vulnerabilities || []).filter(v => v.package && FRESH_PKGS.includes(v.package.name));
    return { kind: 'fix', title: String(a.summary || '').slice(0, 180), url: a.html_url, date: Date.parse(a.published_at) || 0, sev: a.severity || 'unknown',
      pkgs: [...new Set(hit.map(v => v.package.name))], vul: hit.map(v => ({ p: v.package.name, r: String(v.vulnerable_version_range || ''), f: String(v.first_patched_version || '') })),
      fixed: [...new Set(hit.map(v => v.first_patched_version).filter(Boolean).map(String))].slice(0, 3) };
  }).filter(a => a.pkgs.length);
}
function freshRelease(list, repo) {
  const r = (Array.isArray(list) ? list : [])[0], m = FRESH_REPOS.find(x => x[0] === repo);
  if (!r || !m || !freshSafe(r.html_url)) return null;
  return { kind: 'rule', repo, title: m[1] + ' ' + String(r.tag_name).slice(0, 40), url: r.html_url, date: Date.parse(r.published_at) || 0 };
}
/* Fetch everything. A source that fails is listed in failed; the rest still count. */
async function freshPull(getJson) {
  const failed = [], get = async (name, url) => { try { return await getJson(url); } catch (e) { failed.push(name); return null; } };
  const [adv, ...rels] = await Promise.all([get('Security alerts', freshAdvUrl()), ...FRESH_REPOS.map(r => get(r[1], freshRepoUrl(r[0])))]);
  const items = freshAdvisories(adv).concat(rels.map((x, i) => freshRelease(x, FRESH_REPOS[i][0])).filter(Boolean));
  return { at: Date.now(), items, failed, total: 1 + FRESH_REPOS.length };
}
if (typeof module !== 'undefined') module.exports = { freshVer, freshRange, FRESH_REPOS, FRESH_PKGS, freshAdvisories, freshRelease, freshPull };
