/**
 * Puts the log together again: reports to visits, visits to matches, a match to a story in plain words and a map (tools/logs.mjs prints them).
 * Anybody can send to the log, so nothing here is trusted: text goes through `plain`, into a picture through `safe`, numbers through `num`.
 */
export const plain = (v, most = 500) => String(v ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]+/gu, ' ').slice(0, most);
const safe = (v) => plain(v, 60).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (v, other = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : other);
const list = (v) => (Array.isArray(v) ? v.map((a) => num(a)) : []);
export const middle = (all) => [...all].sort((a, b) => a - b)[all.length >> 1];
export const clock = (s) => `${Math.floor(num(s) / 60)}:${String(Math.floor(num(s) % 60)).padStart(2, '0')}`;
const STATES = ['up', 'down', 'dead', 'away'];
const percent = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : 'none');

/** Rows of the store, oldest first, to one entry for each time the page was open. Reports can overtake each other. */
export function visitsOf(rows) {
  const visits = new Map();
  for (const { at, id, body, test } of rows) {
    let report;
    try { report = JSON.parse(body); } catch { continue; }
    if (!report || !Array.isArray(report.lines)) continue;
    const visit = visits.get(id) ?? visits.set(id, { id: plain(id, 20), at: plain(at, 24), test: !!test, reports: [] }).get(id);
    visit.reports.push([num(report.n), report.lines.filter((l) => l && typeof l === 'object')]);
  }
  return [...visits.values()].map(({ reports, ...visit }) => ({ ...visit, lines: reports.sort((a, b) => a[0] - b[0]).flatMap(([, lines]) => lines) }));
}

const buildOf = (visit) => plain(visit.lines.find((l) => l.kind === 'loaded')?.build, 40).replace(/\.js$/, '');
/** Only the visits with one version of the game (the first letters of its name are enough), or only phones, or only computers. */
export const choose = (visits, { build, phones, computers }) => visits.filter((v) => {
  const touch = num(v.lines.find((l) => l.kind === 'device')?.touch) > 0 && /Mobi|Android|iPhone|iPad|Macintosh/.test(plain(v.lines.find((l) => l.kind === 'device')?.browser));
  return (!build || buildOf(v).startsWith(build)) && (!phones || touch) && (!computers || !touch);
});
/** The versions of the game in these visits, the newest first. */
export function buildsOf(visits) {
  const all = new Map();
  for (const v of visits) {
    const name = buildOf(v);
    if (!name) continue;
    const b = all.get(name) ?? all.set(name, { name, from: v.at, to: v.at, n: 0 }).get(name);
    if (v.at < b.from) b.from = v.at;
    if (v.at > b.to) b.to = v.at;
    b.n++;
  }
  return [...all.values()].sort((a, b) => (a.from < b.from ? 1 : -1)).map((b) => plain(`${b.name.padEnd(12)} ${String(b.n).padStart(4)} visits, ${b.from.slice(0, 16)} to ${b.to.slice(0, 16)}`));
}

/** What the browsers of one match have written, together. The first night is left out. */
export function matchesOf(visits) {
  const matches = new Map();
  for (const visit of visits) {
    let part;
    for (const line of visit.lines) {
      if (line.kind === 'match') {
        const id = plain(line.id, 16);
        part = undefined;
        if (!id || line.lesson) continue;
        const match = matches.get(id) ?? matches.set(id, { id, at: new Date(Date.parse(visit.at) + num(line.t) * 1000 || 0).toISOString(), test: visit.test, parts: [] }).get(id);
        part = { visit, about: line, lines: [] };
        match.parts.push(part);
      } else if (part) part.lines.push(line);
    }
  }
  return [...matches.values()].map(together).sort((a, b) => (a.at < b.at ? -1 : 1));
}

function together(match) {
  const { parts } = match;
  const own = (p, kind) => p.lines.filter((l) => l.kind === kind);
  // The one who ran it saw everybody. If two did, one after the other, the one who wrote more.
  const main = [...parts].sort((a, b) => Number(!!b.about.host) - Number(!!a.about.host) || b.lines.length - a.lines.length)[0];
  const whole = parts.flatMap((p) => own(p, 'whole')).sort((a, b) => num(a.m) - num(b.m)).at(-1);
  const roles = list(whole?.roles), bots = list(whole?.bots);
  const count = Math.min(10, num(main.about.players));
  const page = new Map(parts.map((p) => [num(p.about.me), p]));
  const seats = Array.from({ length: count }, (_, i) => ({
    seat: i, page: page.get(i), person: page.has(i) || (whole ? bots[i] === 0 : false),
    role: ['survivor', 'traitor', 'killer'][roles[i]] ?? (page.has(i) ? plain(page.get(i).about.role, 10) : undefined),
  }));
  const events = [];
  for (const p of [main, ...parts.filter((q) => q !== main)]) {
    for (const l of p.lines) {
      if (l.kind !== 'ev' && l.kind !== 'leave' && !(l.kind === 'end' && p === main)) continue;
      const e = { ...l, m: num(l.m), who: l.kind === 'ev' ? num(l.who, -1) : num(p.about.me), what: l.kind === 'ev' ? plain(l.what, 24) : l.kind };
      // Host and guest both saw it.
      if (p === main || !events.some((o) => o.what === e.what && (o.who === e.who || o.who < 0 || e.who < 0) && Math.abs(o.m - e.m) < 3)) events.push(e);
    }
  }
  events.sort((a, b) => a.m - b.m);
  const sums = new Map();
  for (const p of [main, ...parts]) for (const s of own(p, 'sum')) if (num(s.m) >= num(sums.get(num(s.who))?.m) || p.about.me === s.who) sums.set(num(s.who), { ...sums.get(num(s.who)), ...s });
  const ways = Array.from({ length: count }, () => []);
  for (const p of parts) for (const { m, p: at } of own(p, 'at')) {
    const row = list(at);
    for (let k = 0; k + 3 < row.length; k += 4) if (ways[row[k]] && !ways[row[k]].some((w) => w.m === num(m))) ways[row[k]].push({ m: num(m), x: row[k + 1], z: row[k + 2], state: STATES[row[k + 3]] });
  }
  for (const w of ways) w.sort((a, b) => a.m - b.m);
  const end = parts.flatMap((p) => own(p, 'end'))[0];
  const length = Math.max(num(end?.m), ...events.map((e) => e.m), ...ways.flat().map((w) => w.m), 0);
  const places = plain(main.about.places, 900).split('|').map((s) => s.split(':')).filter((s) => s.length === 3).map(([name, x, z]) => ({ name: /\bDock$/.test(name) ? 'the boat' : name, x: num(+x), z: num(+z) }));
  return { ...match, about: main.about, seats, events, sums, ways, end, length, places, full: !!whole };
}

/** Where that is, in words. */
function where(match, e) {
  if (typeof e.x !== 'number' || !match.places.length) return '';
  const [near] = match.places.map((p) => ({ ...p, d: Math.hypot(p.x - e.x, p.z - e.z) })).sort((a, b) => a.d - b.d);
  return near.d < 25 ? ` at ${near.name}` : ` ${Math.round(near.d)} m from ${near.name}`;
}
export function nameOf(match, seat) {
  const s = match.seats[seat];
  if (!s) return 'somebody';
  const who = `${s.person ? 'person' : 'computer'} ${seat + 1}`;
  return s.role === 'killer' ? `${who} (the ${plain(match.about.killer, 12)})` : s.role === 'traitor' ? `${who} (sold a friend)` : who;
}

/** One event in words. */
function say(match, e) {
  const who = nameOf(match, e.who), at = where(match, e), item = plain(e.item, 20), by = nameOf(match, num(e.by, -1));
  const s = num(e.s), them = e.who < 0 ? 'somebody' : who;
  const from = e.item === 'blast' ? ' by a powder keg' : '';
  // Lines from before 25 December 2026 have no `n`, and their seconds mean something else.
  const long = typeof e.n === 'number' ? ` for ${s} s${e.n ? '' : ', no friend on their feet'}` : '';
  switch (e.what) {
    case 'finds': return `${who} sees the ${item}${at}`;
    case 'takes': return `${who} picks up the ${item}${at}`;
    case 'drops': return `${who} puts down the ${item}${at}`;
    case 'throws': return `${who} throws the ${item}${at}`;
    case 'lands': return `the ${item} of ${who} hits ${by}${at}`;
    case 'fits': return `${who} fits the ${item} to the boat`;
    case 'robbed': return `${them} takes the ${item} out of the boat again`;
    case 'tries': return `${who} tries ${e.lock === undefined ? `to free the ${item}` : `the lock with the ${item}`}${at}`;
    case 'frees': return `${who} has freed the ${item}, ${s} s after the first try`;
    case 'solves': return `${them} opens the lock with the ${item}, ${s} s after the first try`;
    case 'breaks': return `${them} breaks the lock with the ${item}, ${s} s after the first try`;
    case 'hurt': return `${who} is hit${from}${at}, ${num(e.n)} ${num(e.n) === 1 ? 'heart' : 'hearts'} left`;
    case 'down': return `${who} goes down${from}${at}`;
    case 'helped': return num(e.by, -1) < 0 ? `${who} gets up again${at}` : `${by} helps ${who} up${at}`;
    case 'ghost': return `${who} is dead${at}`;
    case 'back': return `${who} comes back from the dead${at}`;
    case 'away': return num(e.n) > 12 ? `${who} gets away by another way, ${num(e.n)} m from the boat` : `${who} gets away on the boat`;
    case 'hides': return `${who} hides${at}`;
    case 'comes out': return `${who} comes out after ${s} s`;
    case 'loads': return `${who} has loaded the musket${at}`;
    case 'fires': return `${who} fires the musket${at}`;
    case 'lights': return `${them} lights a powder keg${at}`;
    case 'blast': return `a powder keg goes off${at}`;
    case 'snared': return `${who} steps into a snare${at}`;
    case 'taken': return `the totem takes ${who}${at}`;
    case 'disguised': return `${who} puts on another face${at}`;
    case 'shows himself': return `${who} shows himself${at}`;
    case 'trick': return `${who} uses ${{ fisherman: 'the hook', clown: 'a joke', hermit: 'a snare', boo: 'a scare', whisper: 'a whisper' }[item] ?? 'a trick'}${at}`;
    case 'asked': return `the totem makes ${who} an offer`;
    case 'signed': return `${who} signs`;
    case 'refuses': return `${who} does not sign`;
    case 'moon': return 'the blood moon rises';
    case 'engine': return 'the engine runs, the boat waits';
    case 'lost': return `${who} is gone, the computer plays on`;
    case 'returned': return `${who} is back`;
    case 'runs it now': return `${who} runs the match from here`;
    case 'runs it no more': return `${who} hands the match over`;
    case 'leave': return `${who} LEAVES ${e.how === 'closed' ? 'by closing the page' : 'by the menu'}, ${{ down: `lying on the ground${long}`, dead: `dead${long}`, away: 'already safe', hiding: 'in a hiding place', waiting: 'while everybody waited for somebody', beginning: 'before it began', searching: `with nothing near for ${s} s`, hunting: 'hunting', playing: 'in the middle of it' }[e.state] ?? 'who knows how'}`;
    case 'end': return `the end: ${outcome(match)}`;
    default: return `${who}: ${plain(e.what, 24)}${at}`;
  }
}
export function outcome(match) {
  if (!match.end) return match.events.some((e) => e.what === 'leave') ? 'left before the end' : 'no end in the log';
  const away = num(match.end.away), crew = match.seats.filter((s) => s.role !== 'killer').length;
  if (num(match.end.by, -1) >= 0) return `called off by ${nameOf(match, num(match.end.by))}`;
  return away ? `${away} of ${crew} away` : 'nobody away, the killer wins';
}
/** Longest times without a line about anybody. */
export function gaps(match, least = 45) {
  const times = [0, ...match.events.filter((e) => e.kind === 'ev').map((e) => e.m), match.length];
  return times.slice(1).map((m, i) => [times[i], m]).filter(([a, b]) => b - a >= least);
}
/** Locks somebody tried and nobody opened. */
export const givenUp = (match) => match.events.filter((e) => e.what === 'tries' && !match.events.some((o) => ['frees', 'solves', 'breaks'].includes(o.what) && o.item === e.item && o.m >= e.m));
export const leavers = (match) => match.events.filter((e) => e.what === 'leave');

export function storyOf(match) {
  const { about } = match, out = [];
  out.push(`Match ${match.id}, ${match.at.slice(0, 16).replace('T', ' ')} UTC, island ${num(about.map)}, ${clock(match.length)} long: ${outcome(match)}`);
  out.push(`${match.seats.filter((s) => s.person).length} people and ${match.seats.filter((s) => !s.person).length} computer players, killer ${plain(about.killer, 12)}${about.twist ? `, tonight: ${plain(about.twist, 12)}` : ''}${match.full ? '' : '. The host never said who was who, so some of this is missing'}`);
  for (const s of match.seats) {
    const sum = match.sums.get(s.seat), page = s.page, words = [];
    if (sum) {
      words.push(`up ${clock(sum.up)}`, `somebody near ${percent(num(sum.near), num(sum.up))}`, `nothing to do ${num(sum.dull)} s`);
      if (num(sum.hid)) words.push(`hidden ${num(sum.hid)} s`);
      if (s.role === 'killer') words.push(`${num(sum.blows)} blows, ${num(sum.hits)} hits`, `by the boat ${num(sum.camp)} s`);
      const keys = [['E', sum.e], ['F', sum.f], ['G', sum.g], ['fist at the gate', sum.gate]].filter(([, n]) => num(n)).map(([k, n]) => `${k} ${num(n)}x`);
      if (keys.length) words.push(`for nothing: ${keys.join(', ')}`);
    }
    if (page) words.push(`round ${num(page.about.round)}`, ...speedOf(page));
    out.push(`  ${nameOf(match, s.seat)}${page?.about.host ? ', host' : ''}: ${words.join('; ') || 'no word'}`);
  }
  out.push('');
  const quiet = gaps(match);
  for (const e of match.events) {
    const gap = quiet.find(([, to]) => to === e.m);
    if (gap) { out.push(`         ... ${Math.round(gap[1] - gap[0])} s without anything ...`); quiet.splice(quiet.indexOf(gap), 1); }
    out.push(`  ${clock(e.m).padStart(5)}  ${say(match, e)}`);
  }
  if (givenUp(match).length) out.push('', `Given up: ${givenUp(match).map((e) => `the ${plain(e.item, 20)}${where(match, e)}`).join(', ')}`);
  return out.map((l) => plain(l)).join('\n');
}
function speedOf({ lines }) {
  const play = lines.filter((l) => l.kind === 'speed' && num(l.fps) > 0), stops = lines.filter((l) => l.kind === 'stop'), net = lines.filter((l) => l.kind === 'net');
  const out = [];
  if (play.length) out.push(`${middle(play.map((l) => num(l.fps)))} pictures a second`);
  if (stops.length) out.push(`${stops.length} stops, longest ${Math.max(...stops.map((l) => num(l.ms)))} ms`);
  if (net.length) out.push(`answer after ${middle(net.map((l) => num(l.trip)))} ms`, `${num(net.at(-1).far)} jumps back`);
  return out;
}

const COLOURS = ['#56b4e9', '#f0e442', '#009e73', '#cc79a7', '#e69f00', '#8c9eff', '#7fd1ae', '#d9b38c'];
const RED = '#ff5a4d';
/** The ways everybody went, on the island as it was. */
export function mapOf(match) {
  const { about } = match, half = Math.max(50, Math.min(1000, num(about.half, 150))), N = 64;
  const land = /^[0-9a-f]{1024}$/.test(about.land) ? [...about.land].flatMap((c) => [8, 4, 2, 1].map((b) => (Number.parseInt(c, 16) & b ? 1 : 0))) : [];
  // Only as much sea as the land needs.
  const dry = land.flatMap((b, i) => (b ? [[i % N, Math.floor(i / N)]] : [])), square = (2 * half) / N;
  const low = (k) => (dry.length ? Math.min(...dry.map((d) => d[k])) : 0), high = (k) => (dry.length ? Math.max(...dry.map((d) => d[k])) + 1 : N);
  const side = (Math.max(high(0) - low(0), high(1) - low(1)) + 4) * square, W = 1000, cell = (square / side) * W;
  const from = [0, 1].map((k) => ((low(k) + high(k)) / 2) * square - half - side / 2), put = (v, k) => Math.round(((num(v) - from[k]) / side) * W * 10) / 10;
  const X = (v) => put(v, 0), Z = (v) => put(v, 1);
  const wet = (c, r) => !(land[r * N + c] && c >= 0 && r >= 0 && c < N && r < N);
  // Squares with their corners cut where two sides are water: near enough to a coast.
  let coast = '';
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (wet(c, r)) continue;
    const [x, y, k] = [X(c * square - half), Z(r * square - half), cell / 2 + 0.3];
    const cut = [wet(c - 1, r) && wet(c, r - 1), wet(c + 1, r) && wet(c, r - 1), wet(c + 1, r) && wet(c, r + 1), wet(c - 1, r) && wet(c, r + 1)];
    const p = [[x, y, 0, k, k, 0], [x + cell, y, -k, 0, 0, k], [x + cell, y + cell, 0, -k, -k, 0], [x, y + cell, k, 0, 0, -k]].flatMap(([px, py, ax, ay, bx, by], i) => (cut[i] ? [[px + ax, py + ay], [px + bx, py + by]] : [[px + Math.sign(ax + bx) * -0.3, py + Math.sign(ay + by) * -0.3]]));
    coast += `M${p.map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`;
  }
  const colour = (i) => (match.seats[i].role === 'killer' ? RED : COLOURS[i % COLOURS.length]);
  const thick = (i) => (match.seats[i].person ? 5 : match.seats[i].role === 'killer' ? 3.5 : 2.5);
  const ways = match.ways.map((w, i) => {
    const runs = [[]];
    for (const [k, q] of w.entries()) {
      // A jump is no way: back from the dead, or taken by the totem.
      const before = w[k - 1];
      if (before && (Math.hypot(q.x - before.x, q.z - before.z) > 90 || q.m - before.m > 25)) runs.push([]);
      if (q.state === 'up' || q.state === 'down') runs.at(-1).push(q);
    }
    return runs.filter((r) => r.length > 1).map((r) => `<polyline points="${r.map((q) => `${X(q.x)},${Z(q.z)}`).join(' ')}" fill="none" stroke="${colour(i)}" stroke-width="${thick(i)}" stroke-opacity="${thick(i) > 3 ? 0.95 : 0.6}" stroke-linejoin="round" stroke-linecap="round"/>`).join('')
      + w.filter((q) => q.state === 'up' && q.m > 0 && q.m % 60 < 10).map((q) => `<circle cx="${X(q.x)}" cy="${Z(q.z)}" r="${match.seats[i].person ? 5 : 3}" fill="#0d171c" stroke="${colour(i)}" stroke-width="2"/>`).join('');
  }).join('');
  const SIGN = { down: 'x', ghost: 'x', takes: 'o', fits: 'o', tries: 's', leave: 'l' };
  const signs = match.events.filter((e) => SIGN[e.what] && typeof e.x === 'number' && !(e.what === 'takes' && !['fuel can', 'battery', 'propeller'].includes(e.item))).map((e) => {
    const [x, y, c] = [X(e.x), Z(e.z), match.seats[e.who] ? colour(e.who) : '#fff'];
    return e.what === 'down' || e.what === 'ghost' ? `<path d="M${x - 9} ${y - 9}l18 18m0-18l-18 18" stroke="${c}" stroke-width="${e.what === 'ghost' ? 6 : 3.5}"/>` : e.what === 'tries' ? `<rect x="${x - 7}" y="${y - 7}" width="14" height="14" fill="none" stroke="#fff" stroke-width="2.5"/>` : `<circle cx="${x}" cy="${y}" r="8" fill="${c}" stroke="#fff" stroke-width="2.5"/>`;
  }).join('');
  const names = match.places.map((p) => `<text x="${X(p.x)}" y="${Z(p.z) - 12}" text-anchor="middle" fill="#dfe6dc" stroke="#16252b" stroke-width="4" paint-order="stroke">${safe(p.name)}</text>`).join('');
  const key = match.seats.map((s, i) => `<g transform="translate(1030 ${60 + i * 34})"><path d="M0 0h34" stroke="${colour(i)}" stroke-width="${thick(i)}"/><text x="46" y="6" fill="#dfe6dc">${safe(nameOf(match, i))}</text></g>`).join('');
  const signKey = [['<path d="M8 -9l18 18m0-18l-18 18" stroke="#fff" stroke-width="3.5"/>', 'down, thick: dead'], ['<circle cx="17" cy="0" r="8" fill="#888" stroke="#fff" stroke-width="2.5"/>', 'part picked up'], ['<rect x="10" y="-7" width="14" height="14" fill="none" stroke="#fff" stroke-width="2.5"/>', 'lock tried'], ['<circle cx="17" cy="0" r="5" fill="#0d171c" stroke="#fff" stroke-width="2"/>', 'every full minute']]
    .map(([sign, words], i) => `<g transform="translate(1030 ${100 + (match.seats.length + i) * 34})">${sign}<text x="46" y="6" fill="#aab8b4">${words}</text></g>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 1000" font-family="Cabin, sans-serif" font-size="19"><rect width="1400" height="1000" fill="#0d171c"/><path d="${coast}" fill="#2c4238"/>${ways}${signs}${names}${key}${signKey}<text x="1030" y="970" fill="#aab8b4">${safe(`${match.id}, ${clock(match.length)}`)}</text></svg>\n`;
}

/** One line for a match. */
export const lineOf = (match) => plain(`${match.at.slice(0, 16).replace('T', ' ')}  ${match.id.padEnd(11)} ${clock(match.length).padStart(5)}  ${match.seats.filter((s) => s.person).length} people, ${match.seats.filter((s) => !s.person).length} computers  ${outcome(match)}${leavers(match).length ? `; left: ${leavers(match).map((e) => `${clock(e.m)} ${plain(e.state, 12)}`).join(', ')}` : ''}`);

/** The sums of many matches and visits. */
export function sumsOf(matches, visits) {
  const count = (words) => Object.entries(words.reduce((a, w) => ({ ...a, [`${w} `]: (a[`${w} `] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w}${n}`).join(', ') || 'none';
  const done = matches.filter((m) => m.end), killer = done.filter((m) => num(m.end.away) * 2 < m.seats.filter((s) => s.role !== 'killer').length && num(m.end.by, -1) < 0).length;
  const left = matches.flatMap(leavers), back = visits.map((v) => v.lines.find((l) => l.kind === 'back')).filter(Boolean);
  const slow = visits.map((v) => ({ card: plain(v.lines.find((l) => l.kind === 'device')?.card, 70), fps: v.lines.filter((l) => l.kind === 'speed' && l.phase === 'play').map((l) => num(l.fps)) })).filter((v) => v.fps.length).map((v) => ({ ...v, fps: middle(v.fps) })).sort((a, b) => a.fps - b.fps);
  const people = matches.flatMap((m) => m.seats.filter((s) => s.person && m.sums.has(s.seat)).map((s) => m.sums.get(s.seat)));
  return [
    `${visits.length} visits, ${back.filter((b) => num(b.visits) > 0).length} of them not the first; ${matches.length} matches, ${matches.filter((m) => m.seats.filter((s) => s.person).length > 1).length} with friends`,
    `length: ${matches.length ? `${clock(middle(matches.map((m) => m.length)))} in the middle, longest ${clock(Math.max(...matches.map((m) => m.length)))}` : 'none'}`,
    `played to the end: ${done.length} of ${matches.length}; the killer won ${killer} of those (${percent(killer, done.length)})`,
    `left early: ${left.length}; ${count(left.map((e) => plain(e.state, 12)))}`,
    `minute in which they left: ${count(left.map((e) => String(Math.floor(e.m / 60))))}`,
    `another match right after: ${count(matches.flatMap((m) => m.parts.map((p) => `round ${num(p.about.round)}:`)))}`,
    `locks and parts given up: ${count(matches.flatMap(givenUp).map((e) => plain(e.item, 20)))}`,
    `matches with it: ${count(matches.flatMap((m) => [m.about.twist && `night of ${plain(m.about.twist, 12)}`, ...['fires', 'lights', 'solves', 'breaks', 'asked', 'signed'].filter((w) => m.events.some((e) => e.what === w))]).filter(Boolean))}`,
    `nothing to do: ${people.length ? percent(people.reduce((a, s) => a + num(s.dull), 0), people.reduce((a, s) => a + num(s.up), 0)) : 'none'} of the time people were up`,
    `slowest devices: ${slow.slice(0, 5).map((v) => `${v.fps} pictures a second on ${v.card}`).join('; ') || 'none'}`,
  ].map((l) => plain(l, 900)).join('\n');
}
