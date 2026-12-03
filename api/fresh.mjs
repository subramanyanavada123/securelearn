// Vercel function: one shared, cached check of every live source, so a whole
// class uses one request instead of one each. It takes no input and reads only
// the fixed sources in fresh-core.js and the OPML feeds.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { freshPull } = require('../app/js/fresh-core.js');
const { newsParse } = require('../app/js/news-core.js');
// Optional: set GITHUB_TOKEN (no permissions needed) in Vercel for a higher limit. Sent to api.github.com only.
const auth = u => process.env.GITHUB_TOKEN && u.startsWith('https://api.github.com/') ? { authorization: 'Bearer ' + process.env.GITHUB_TOKEN } : {};
const get = async (u, accept) => {
  const r = await fetch(u, { headers: { accept, 'user-agent': 'feed-reader', ...auth(u) }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('HTTP ' + r.status); return r;
};
export default async function handler(req, res) {
  if (req.method !== 'GET') { res.statusCode = 405; return res.end(); }
  const src = readFileSync(new URL('../app/js/feeds-data.js', import.meta.url), 'utf8');
  const feeds = JSON.parse(src.slice(src.indexOf('{'), src.lastIndexOf('}') + 1)).groups.flatMap(g => g.items);
  const [data, news] = await Promise.all([
    freshPull(async u => (await get(u, 'application/vnd.github+json')).json()),
    Promise.all(feeds.map(async f => { try { return newsParse(await (await get(f.xml, 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*')).text(), f.title, 8); } catch (e) { return []; } }))
  ]);
  data.news = news.flat(); data.newsOk = news.filter(n => n.length).length;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  // A shared copy for 15 minutes; a mostly failed check is kept only one minute.
  res.setHeader('cache-control', 's-maxage=' + (data.failed.length > 1 ? 60 : 900) + ', stale-while-revalidate=3600');
  res.end(JSON.stringify(data));
}
