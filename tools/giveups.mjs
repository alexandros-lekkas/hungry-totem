/**
 * Where people give up, from what was on their screen (`screen` lines, src/where.ts) and from the matches: `npm run logs -- giveups`.
 * Nothing in the log is trusted: words go through `plain`, numbers are looked at before they are used.
 */
import { clock, givenUp, leavers, middle, plain } from './story.mjs';

const num = (v, other = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : other);
const share = (a, b) => (b ? `${a} of ${b} (${Math.round((a / b) * 100)}%)` : 'none');
const CLOSED = { lost: 'nobody there', blocked: 'their networks do not let them connect', offline: 'not online', full: 'full', old: 'two versions', left: 'the host left' };
const WHY = (w) => (Object.hasOwn(CLOSED, plain(w)) ? CLOSED[w] : 'no reason given');
/** The keys in the order of USES in src/diary.ts. */
const USES = ['run', 'jump', 'strike', 'throw or eat', 'hold on', 'put down', 'lantern', 'emote', 'map', 'walk'];
const SCREENS = {
  opening: 'the page was still opening', home: 'first screen', invited: 'came by a link, asked for a name', code: 'typing a code', alone: 'choosing whom to play alone', finding: 'looking for the friend\'s room', room: 'in a room',
  'next one': 'in a room, a match on without them', settings: 'settings', news: 'what is new', loading: 'loading', reading: 'words before the match', pause: 'pause', waiting: 'everybody waits for somebody',
  hunting: 'hunting', up: 'playing', down: 'lying on the ground', ghost: 'dead', escaped: 'already safe', show: 'the film after the match', results: 'the results',
};
const words = (what) => (Object.hasOwn(SCREENS, what) ? SCREENS[what] : what.startsWith('lesson ') ? `tutorial, ${what.slice(7)}` : what);
const seconds = (all) => (all.length ? `${Math.round(middle(all))} s` : 'no time');
const count = (all) => [...all.reduce((m, w) => m.set(w, (m.get(w) ?? 0) + 1), new Map())].sort((a, b) => b[1] - a[1]);

/** What stood on the screen one after the other, and for how many seconds somebody could see it. Time in a hidden tab does not count. */
export function screensOf({ lines }) {
  const all = [];
  let hidden = false, at = 0;
  for (const l of [...lines].sort((a, b) => num(a.t) - num(b.t))) {
    const t = num(l.t);
    if (all.length && !hidden) all.at(-1).s += Math.max(0, t - at);
    at = Math.max(at, t);
    if (l.kind === 'tab') hidden = l.hidden === true;
    if (l.kind === 'screen') all.push({ what: plain(l.what, 24), people: num(l.people), t, s: 0, seen: false });
    if (all.length && !hidden) all.at(-1).seen = true;
  }
  const out = [];
  for (const s of all) {
    const last = out.at(-1);
    if (!s.seen) continue;
    if (last?.what === s.what && last.people === s.people) last.s += s.s;
    else out.push(s);
  }
  return out;
}

export function giveUpsOf(visits, matches) {
  const seen = visits.map((v) => ({ lines: v.lines, screens: screensOf(v) })).filter((v) => v.screens.length), out = [];
  const has = (f) => seen.filter((v) => v.screens.some(f)).length, wrote = (f) => seen.filter((v) => v.lines.some(f)).length, n = seen.length;
  out.push(`${n} visits that say what was on the screen${visits.length > n ? `, ${visits.length - n} others left out` : ''}`);
  if (!n) return out[0];
  const lesson = (s) => s.what.startsWith('lesson ');

  out.push('', 'How far they came');
  const far = [
    ['saw the menu', has((s) => s.what !== 'opening')], ['chose something', has((s) => !['opening', 'home', 'invited', 'settings', 'news'].includes(s.what))], ['waited for a match to load', has((s) => s.what === 'loading')],
    ['tutorial begun', has(lesson)], ['  skipped', wrote((l) => l.kind === 'step' && l.what === 'lesson skipped')], ['  to its end', seen.filter((v) => v.lines.some((l) => l.kind === 'ev' && l.what === 'lesson over') && !v.lines.some((l) => l.kind === 'step' && l.what === 'lesson skipped')).length],
    ['in a real match', wrote((l) => l.kind === 'match' && !l.lesson)], ['  to its end', wrote((l) => l.kind === 'end')], ['  and another one', wrote((l) => l.kind === 'match' && !l.lesson && num(l.round) > 1)],
  ];
  for (const [what, k] of far) out.push(`  ${what.padEnd(28)} ${share(k, n)}`);

  out.push('', 'Where the page was closed, and how long that had been on the screen');
  const closed = seen.map((v) => v.screens.at(-1));
  for (const [what, k] of count(closed.map((s) => s.what)).slice(0, 14)) out.push(`  ${String(k).padStart(4)}  ${words(what)}, ${seconds(closed.filter((s) => s.what === what).map((s) => s.s))}`);

  const again = visits.map((v) => v.lines.find((l) => l.kind === 'back' && l.last)).filter(Boolean);
  if (again.length) out.push('', `Came back, and had stopped here the time before (${again.length})`, ...count(again.map((l) => plain(l.last, 24))).slice(0, 10).map(([what, k]) => `  ${String(k).padStart(4)}  ${words(what)}`));

  const steps = new Map();
  for (const { screens } of seen) {
    const mine = new Map();
    // The menu can lie over a step: its seconds are added up, and it is left only if no other step follows.
    screens.forEach((s, i) => {
      if (!lesson(s)) return;
      const m = mine.get(s.what) ?? mine.set(s.what, { s: 0, left: false }).get(s.what);
      m.s += s.s;
      const next = screens.slice(i + 1).find((q) => !['pause', 'settings', 'waiting'].includes(q.what));
      m.left = !next || !(lesson(next) || ['loading', 'reading', 'up', 'hunting'].includes(next.what));
    });
    for (const [what, m] of mine) (steps.get(what) ?? steps.set(what, []).get(what)).push(m);
  }
  if (steps.size) {
    out.push('', 'The tutorial, step by step');
    for (const [what, all] of [...steps].slice(0, 20)) out.push(`  ${what.slice(7).padEnd(9)} ${String(all.length).padStart(4)} came, ${seconds(all.map((m) => m.s))} in the middle, ${all.filter((m) => m.left).length} left there`);
  }

  // What the hands of those did who left in it: the last sum before they went.
  const quit = seen.map(({ lines }) => lines.findIndex((l) => l.kind === 'leave' && l.lesson === true)).map((at, i) => at >= 0 && seen[i].lines.slice(at).find((l) => l.kind === 'sum' && Array.isArray(l.first))).filter(Boolean);
  if (quit.length) {
    out.push(`  of ${quit.length} who left in it, never touched: ${USES.map((w, i) => [w, quit.filter((l) => num(l.first[i], -1) < 0).length]).filter(([, k]) => k).map(([w, k]) => `${w} ${k}`).join(', ') || 'nothing'}`);
    const vain = count(quit.flatMap((l) => [...plain(l.vain, 300).matchAll(/([^:|]{1,40}):\d{1,4}/g)].map(([, what]) => what)));
    if (vain.length) out.push(`  and pressed in vain: ${vain.slice(0, 6).map(([w, k]) => `${w} (${k})`).join('; ')}`);
  }

  // One entry for each room somebody opened. A guest finds the host in it, and after a match everybody is back in the same one.
  const rooms = seen.flatMap(({ screens, lines }) => screens.reduce((all, s, i) => {
    if (s.what !== 'room') return all;
    const before = screens[i - 1]?.what, again = ['room', 'settings', 'news'].includes(before) && all.length;
    if (!again && (s.people > 1 || (before && !['opening', 'home', 'code', 'alone', 'settings', 'news'].includes(before)))) return all;
    if (!again) all.push({ alone: 0, most: 0 });
    const stay = all.at(-1);
    if (s.people < 2 && stay.most < 2) stay.alone += s.s;
    stay.most = Math.max(stay.most, s.people);
    stay.next = screens[i + 1]?.what;
    // Begun within a second of a friend's coming: the screen never said two, but the match does.
    if (stay.next === 'loading') stay.most = Math.max(stay.most, num(lines.find((l) => l.kind === 'match' && num(l.t) >= s.t)?.people));
    return all;
  }, []));
  if (rooms.length) {
    const alone = rooms.filter((r) => r.most < 2), met = rooms.filter((r) => r.most > 1);
    out.push('', 'Rooms');
    out.push(`  friends came: ${share(met.length, rooms.length)}${met.length ? `, after ${seconds(met.map((r) => r.alone))} alone` : ''}`);
    if (alone.length) out.push(`  nobody came: ${alone.length}, they waited ${seconds(alone.map((r) => r.alone))}; then ${count(alone.map((r) => (r.next ? words(r.next) : 'closed the page'))).map(([w, k]) => `${w} ${k}`).join(', ')}`);
  }
  const joins = seen.flatMap((v) => v.lines.filter((l) => l.kind === 'join'));
  if (joins.length) out.push(`  into a friend's room: ${share(joins.filter((l) => !l.failed).length, joins.length)}, after ${seconds(joins.filter((l) => !l.failed).map((l) => num(l.ms) / 1000))}`);

  const failed = joins.filter((l) => l.failed), shut = seen.flatMap((v) => v.lines.filter((l) => l.kind === 'step' && /^room closed, /.test(plain(l.what))));
  if (failed.length) out.push(`  could not get in: ${count(failed.map((l) => WHY(l.why))).map(([w, k]) => `${w} ${k}`).join(', ')}`);
  if (shut.length) out.push(`  sent out of it later: ${count(shut.map((l) => WHY(plain(l.what, 24).slice(13)))).map(([w, k]) => `${w} ${k}`).join(', ')}`);

  const total = new Map();
  for (const { screens } of seen) {
    const mine = new Map();
    for (const s of screens) mine.set(s.what, (mine.get(s.what) ?? 0) + s.s);
    for (const [what, s] of mine) (total.get(what) ?? total.set(what, []).get(what)).push(s);
  }
  const wait = ['opening', 'home', 'invited', 'finding', 'next one', 'loading', 'reading', 'waiting', 'down', 'ghost', 'escaped', 'show', 'results'].filter((w) => total.has(w));
  out.push('', 'Seconds in front of it, in the middle and at most');
  for (const w of wait) out.push(`  ${words(w).padEnd(38)} ${seconds(total.get(w)).padStart(6)} ${`${Math.round(Math.max(...total.get(w)))} s`.padStart(7)}  (${total.get(w).length})`);

  // Two minutes are enough to have tried a key. The killer's do other things.
  const hands = matches.flatMap((m) => m.parts.filter((p) => p.about.role !== 'killer').map((p) => p.lines.filter((l) => l.kind === 'sum' && l.who === p.about.me && Array.isArray(l.first)).at(-1))).filter((l) => l && num(l.up) >= 120);
  if (hands.length) {
    out.push('', `What survivors never tried, ${hands.length} times two minutes and more on their feet`);
    USES.forEach((w, i) => {
      // Older lines know fewer keys.
      if (!hands.some((l) => i < l.first.length)) return;
      const used = hands.map((l) => num(l.first[i], -1)).filter((s) => s >= 0);
      out.push(`  ${w.padEnd(13)} never ${share(hands.length - used.length, hands.length)}${used.length ? `, else first after ${clock(middle(used))}` : ''}`);
    });
  }
  const last = matches.flatMap((m) => m.parts.map((p) => p.lines.filter((l) => l.kind === 'sum' && l.who === p.about.me && l.vain).at(-1))).filter(Boolean), vain = new Map();
  for (const l of last) for (const [, what, k] of plain(l.vain, 300).matchAll(/([^:|]{1,40}):(\d{1,4})/g)) {
    const v = vain.get(what) ?? vain.set(what, { n: 0, matches: 0 }).get(what);
    v.n += Number(k);
    v.matches++;
  }
  if (vain.size) out.push('', 'Pressed in vain: key, at what, what was missing', ...[...vain].sort((a, b) => b[1].matches - a[1].matches || b[1].n - a[1].n).slice(0, 12).map(([what, v]) => `  ${what.padEnd(28)} ${v.n} times, ${v.matches} players`));

  const left = matches.flatMap(leavers);
  if (left.length) {
    out.push('', `Left a match early: ${left.length}`);
    for (const [what, k] of count(left.map((e) => plain(e.state, 12))).slice(0, 12)) {
      const those = left.filter((e) => plain(e.state, 12) === what), lying = what === 'down' || what === 'dead';
      out.push(`  ${String(k).padStart(4)}  ${what}, minute ${Math.floor(middle(those.map((e) => num(e.m))) / 60)}${lying ? `, after ${seconds(those.map((e) => num(e.s)))}, no friend on their feet ${those.filter((e) => e.n === 0).length}` : ''}`);
    }
  }
  // Friends who stop together: whoever goes first, and who follows within a minute.
  const together = matches.filter((m) => m.seats.filter((s) => s.person).length > 1).map((m) => leavers(m)).filter((l) => l.length);
  if (together.length) out.push('', `Matches with friends that somebody left: ${together.length}, others followed within a minute: ${together.filter((l) => l.some((e) => e.who !== l[0].who && e.m - l[0].m < 60)).length}; first to go was ${count(together.map((l) => plain(l[0].state, 12))).map(([w, k]) => `${w} ${k}`).join(', ')}`);
  const tried = matches.flatMap((m) => m.events.filter((e) => e.what === 'tries' && e.way)), up = matches.flatMap(givenUp);
  for (const [way, k] of count(tried.map((e) => plain(e.way, 12))).slice(0, 6)) out.push(...(way === plain(tried[0].way, 12) ? ['', 'Locks tried and given up'] : []), `  ${way.padEnd(9)} ${share(up.filter((e) => plain(e.way, 12) === way).length, k)}`);
  const offers = matches.flatMap((m) => m.events.filter((e) => e.what === 'asked')).length;
  if (offers) out.push('', `Offers of the totem: ${offers}, refused ${matches.flatMap((m) => m.events.filter((e) => e.what === 'refuses')).length}`);
  const tuned = count(seen.flatMap((v) => [...new Set(v.lines.filter((l) => l.kind === 'press' && /^set-/.test(plain(l.what))).map((l) => plain(l.what, 24).slice(4)))]));
  if (tuned.length) out.push('', `Settings touched: ${tuned.slice(0, 12).map(([w, k]) => `${w} ${k}`).join(', ')}`);
  const quiet = seen.filter((v) => v.lines.some((l) => l.kind === 'match')).map((v) => v.lines.filter((l) => l.kind === 'speed' && l.phase === 'play').at(-1)?.sound).filter(Boolean);
  if (quiet.length) out.push('', `Sound in play: ${count(quiet.map((s) => plain(s.state, 12))).map(([w, k]) => `${w} ${k}`).join(', ')}; with holes of more than half a second in all: ${quiet.filter((s) => num(s.lost) > 500).length}`);
  return out.map((l) => plain(l)).join('\n');
}
