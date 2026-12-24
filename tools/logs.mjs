/**
 * What the live game wrote into its log. Needs the key in LOG_KEY.
 *   npm run logs                     one entry for each time somebody had the page open
 *   npm run logs -- matches          one line for each match
 *   npm run logs -- match <number>   that match as a story, and its map as a picture beside it
 *   npm run logs -- week             the sums
 *   npm run logs -- giveups          where people give up: screens, steps of the tutorial, rooms, matches
 *   npm run logs -- builds           the versions of the game that were played, the newest first
 * --build <first letters> takes only one of those versions, --phones and --computers only such devices: before and after a change.
 * --days 30 goes further back than a week, --tests shows our own test browsers instead, --site <address> asks another copy.
 */
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { giveUpsOf } from './giveups.mjs';
import { buildsOf, choose, lineOf, mapOf, matchesOf, middle, plain, storyOf, sumsOf, visitsOf } from './story.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args.splice(args.indexOf(`--${name}`), 2)[1] : other);
const site = opt('site', 'https://hungry-totem.aflekkas.com'), days = Number(opt('days', 7)), build = opt('build'), out = opt('out', tmpdir());
const tests = args.includes('--tests');
const [what = 'visits', which] = args.filter((a) => !a.startsWith('--'));
const { LOG_KEY } = process.env;
if (!LOG_KEY) throw new Error('Set LOG_KEY to the key of the live site.');
const rows = [];
for (let since = 0; ;) {
  const res = await fetch(`${site}/logs?since=${since}&days=${days}`, { headers: { authorization: `Bearer ${LOG_KEY}` } });
  if (res.status === 429) { await new Promise((r) => setTimeout(r, 20_000)); continue; }
  if (!res.ok) throw new Error(`The site answered ${res.status}.`);
  const more = await res.json();
  if (!more.length) break;
  rows.push(...more);
  since = more.at(-1).n;
}
const visits = choose(visitsOf(rows).filter((v) => v.test === tests), { build, phones: args.includes('--phones'), computers: args.includes('--computers') }), matches = matchesOf(visits);

if (what === 'matches') for (const m of matches) console.log(lineOf(m));
else if (what === 'week') console.log(sumsOf(matches, visits));
else if (what === 'builds') console.log(buildsOf(visits).join('\n') || 'none');
else if (what === 'giveups') console.log(giveUpsOf(visits, matches));
else if (what === 'match') {
  const match = matches.find((m) => m.id === which);
  if (!match) throw new Error('No such match in these days. `npm run logs -- matches` lists them.');
  const file = join(out, `match-${match.id.replace(/[^a-z0-9]/g, '')}.svg`);
  writeFileSync(file, mapOf(match));
  console.log(`${storyOf(match)}\n\nMap: ${file}`);
} else for (const { at, lines } of visits) {
  const of = (kind) => lines.filter((l) => l.kind === kind), [device] = of('device'), [loaded] = of('loaded'), [back] = of('back');
  if (!device) continue;
  const play = of('speed').filter((l) => l.phase === 'play'), errors = of('error'), stops = of('stop'), ready = of('step').find((l) => l.what === 'smooth');
  const voice = of('voice').at(-1), join = of('join')[0];
  console.log(plain(`${at.slice(0, 16)}  ${device.card}  ${[].concat(device.window ?? []).join('x')}  ${/(Firefox|Edg|Chrome|Safari)\/[\d.]+/.exec(device.browser)?.[0]}`));
  const say = [
    `in play: ${play.length ? `${middle(play.map((l) => l.fps))} fps, worst ten seconds ${Math.min(...play.map((l) => l.fps))}, sharpness ${play.at(-1).draw?.sharp}, level ${play.at(-1).level ?? '?'}` : 'not reached'}`,
    `load ${loaded?.load} ms${loaded?.paint ? `, first picture ${loaded.paint} ms` : ''}${ready ? `, smooth ${ready.ms} ms` : ''}`, `errors ${errors.length}`,
    ...(of('unsent').length ? [`reports lost ${of('unsent').length}`] : []),
    ...(stops.length ? [`stops ${stops.length}, longest ${Math.max(...stops.map((l) => l.ms))} ms (${stops.reduce((a, l) => (l.ms > a.ms ? l : a)).doing})`] : []),
    ...(back ? [back.visits ? `visit ${back.visits + 1}, ${back.days ?? 0} days after the last` : 'first visit'] : []),
    ...(join ? [`${join.failed ? 'could not join' : 'joined'} after ${join.ms} ms, ${join.relays} relays`] : []),
    ...(voice ? [`voice ${!voice.on ? 'off' : voice.problem || (voice.muted ? 'muted' : 'on')}, heard ${voice.heard} of ${voice.friends}`] : []),
  ];
  console.log(`  ${plain(say.join('; '), 900)}`);
  for (const text of new Set(errors.map((e) => `${e.text} (${e.where ?? ''})`))) console.log(`  ! ${plain(text)}`);
}
