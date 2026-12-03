// Fails when the saved data is old or sources have stopped answering.
import { readFileSync } from 'node:fs';
const load = f => { const t = readFileSync('app/js/' + f, 'utf8'); return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); };
const fresh = load('fresh-data.js'), news = load('news-data.js'), bad = [], old = 2 * 864e5;
if (Date.now() - fresh.at > old) bad.push('alerts are over 2 days old');
if (Date.now() - news.at > old) bad.push('news is over 2 days old');
if (fresh.failed.length) bad.push('no answer from: ' + fresh.failed.join(', '));
if (news.ok < news.total * 0.75) bad.push('only ' + news.ok + ' of ' + news.total + ' news sources answered');
if (bad.length) { console.error('PROBLEM: ' + bad.join('; ')); process.exit(1); }
console.log('healthy: ' + fresh.items.length + ' alerts and updates, ' + news.ok + ' of ' + news.total + ' news sources');
