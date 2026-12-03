// What changed between two saved copies of the download files.
// A copy is { day, alerts: { key: [risk, package, range, fix, id] }, lists: { name: tag }, rules: [lines] }.
export function packBase(history, day) {
  const older = history.filter(s => s.day < day).sort((a, b) => a.day < b.day ? -1 : 1), week = new Date(Date.parse(day) - 7 * 864e5).toISOString().slice(0, 10);
  return older.filter(s => s.day <= week).pop() || older[0] || null;   // a week ago, or the oldest copy while history is short
}
export function packDiff(a, b) {
  if (!a) return null;
  const d = { from: a.day, to: b.day, added: [], changed: [], gone: [], lists: [], rulesAdded: b.rules.filter(x => !a.rules.includes(x)), rulesGone: a.rules.filter(x => !b.rules.includes(x)) };
  for (const k in b.alerts) { if (!a.alerts[k]) d.added.push(b.alerts[k]); else if (a.alerts[k].join() !== b.alerts[k].join()) d.changed.push([a.alerts[k], b.alerts[k]]); }
  for (const k in a.alerts) if (!b.alerts[k]) d.gone.push(a.alerts[k]);
  for (const k in b.lists) if (a.lists[k] !== b.lists[k]) d.lists.push([k, a.lists[k] || 'not listed', b.lists[k]]);
  return d;
}
