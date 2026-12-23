// npm run logs: how the live game ran on the devices that opened it, one line a visit. Needs the key in LOG_KEY.
const { LOG_KEY } = process.env;
if (!LOG_KEY) throw new Error('Set LOG_KEY to the key of the live site.');
/** Anybody can send to the log, so nothing in it may steer this terminal. */
const plain = (v) => String(v ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]+/gu, ' ').slice(0, 500);
const visits = new Map();
for (let since = 0; ;) {
  const res = await fetch(`https://hungry-totem.aflekkas.com/logs?since=${since}`, { headers: { authorization: `Bearer ${LOG_KEY}` } });
  if (res.status === 429) { await new Promise((r) => setTimeout(r, 20_000)); continue; }
  if (!res.ok) throw new Error(`The site answered ${res.status}.`);
  const rows = await res.json();
  for (const { at, id, body, test } of rows) {
    if (test && !process.argv.includes('--tests')) continue;
    const visit = visits.get(id) ?? visits.set(id, { at, lines: [] }).get(id);
    try { visit.lines.push(...JSON.parse(body).lines.filter((l) => l && typeof l === 'object')); } catch { /* not one of ours */ }
  }
  if (!rows.length) break;
  since = rows.at(-1).n;
}
const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1];
for (const { at, lines } of visits.values()) {
  const device = lines.find((l) => l.kind === 'device');
  if (!device) continue;
  const play = lines.filter((l) => l.kind === 'speed' && l.phase === 'play');
  const errors = lines.filter((l) => l.kind === 'error');
  console.log(plain(`${at.slice(0, 16)}  ${device.card}  ${[].concat(device.window ?? []).join('x')}  ${/(Firefox|Edg|Chrome|Safari)\/[\d.]+/.exec(device.browser)?.[0]}`));
  console.log(`  ${plain(`in play: ${play.length ? `${middle(play.map((l) => l.fps))} fps, worst five seconds ${Math.min(...play.map((l) => l.fps))}, sharpness ${play.at(-1).draw?.sharp}` : 'not reached'}; load ${lines.find((l) => l.kind === 'loaded')?.load} ms; errors ${errors.length}`)}`);
  for (const text of new Set(errors.map((e) => `${e.text} (${e.where ?? ''})`))) console.log(`  ! ${plain(text)}`);
}
