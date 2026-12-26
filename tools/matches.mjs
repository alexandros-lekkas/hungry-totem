/**
 * Plays whole matches between bots without a browser and counts what happened.
 *   node tools/matches.mjs --n 60 --players 5,8 [--killer clown] [--seed 1] [--traitor yes|no] [--story 3] [--json file]
 * --calm leaves the killer asleep: how long the work takes by itself.
 * --make F only writes the rules to F, --bundle F uses them (to run on another machine), --report A,B adds up --json files.
 * --escape [slides|plates|bells|heads]: islands with a locked house, wheels without a name. --person solver|stuck|away: seat 0 counts as somebody at a keyboard (never the killer), who solves
 * the lock like a computer player, stands before it and gets nowhere, or never goes there.
 * --boom: powder kegs.
 * --story N prints a timeline of the match with seed N instead of numbers.
 */
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const TICK = 1 / 60;
const LOOKS = ['fisherman', 'clown', 'hermit'];

/** One match, watched from outside, so rules can change without touching this. */
async function play({ bundle, seed, players, killer, traitor, story, calm, twist, locked, person, boom }) {
  const sim = await import(bundle);
  await sim.physicsReady;
  const { Game, Bots, didWin, dist, clearLine, nearestPlace, IN_BOAT } = sim;
  const seats = Array.from({ length: players }, (_, i) => ({ name: `P${i}`, bot: true, look: i }));
  // Roles come from the seed; asking for one by name keeps the rest random.
  if (traitor !== undefined) {
    seats[seed % players].wants = 'killer';
    if (traitor) seats[(seed + 1) % players].wants = 'traitor';
    else seats.forEach((s) => (s.wants ??= 'survivor'));
  }
  if (person) Object.assign(seats[0], { bot: false, wants: seats[0].wants === 'killer' ? 'survivor' : seats[0].wants ?? 'survivor' });
  if (person && !seats.some((s) => s.wants === 'killer')) seats[1 + (seed % (players - 1))].wants = 'killer';
  const game = new Game(seats, seed, locked ? sim.withLock(seed, ['slides', 'plates', 'bells', 'heads'].includes(locked) ? locked : 'wheels') : seed, undefined, undefined, twist);
  // Nobody has to load anything, so the match does not stand still for them.
  for (const p of game.world.players) p.here = true;
  if (boom) game.powder.lay();
  const w = game.world;
  if (killer) w.killerLook = killer;
  if (calm) game.killer.status = 'ghost';
  const bots = new Bots(game, seed);
  const lines = [];
  let turn = -1;
  if (person) {
    w.players[0].here = true;
    const may = game.vaults.mayHelp.bind(game.vaults);
    game.vaults.mayHelp = (i) => (turn === 0 ? person !== 'away' : may(i));
  }
  const mind = (p) => {
    turn = p.id;
    const input = bots.think(p);
    if (p.id === 0 && person && person !== 'solver' && sim.touchFor(w, p)) input.tapUse = input.use = false;
    turn = -1;
    return input;
  };
  const at = () => `${String(Math.floor((w.time - 6) / 60)).padStart(2)}:${String(Math.floor((w.time - 6) % 60)).padStart(2, '0')}`;
  const tell = (text) => story && lines.push(`${at()} ${text}`);
  const where = (p) => nearestPlace(p).name;
  const who = (p) => `${p.name}${p.role === 'survivor' ? '' : ` (${p.role})`}`;
  const s = { firstChase: 0, chases: 0, firstHit: 0, hits: 0, downs: 0, rescues: 0, floors: 0, feeds: 0, tips: 0, yells: 0, totemHeld: 0, hides: 0, parts: [], moon: 0, sailAt: 0, uses: {} };
  const chase = new Map();
  const seen = w.players.map((p) => ({ hp: p.hp, status: p.status, carry: p.carry, food: p.food, limp: 0, hiding: -1, swings: 0, busy: 6, dull: 0, stir: 6, quiet: 0, live: 6, states: {}, finds: new Set(), places: new Set(), friends: new Map(), dullEnd: 0, haunts: 0, ghostTime: 0, up: 0 }));
  const kept = new Map();
  // The totem's offers: who, when, what they said, and what became of it.
  const deals = [];
  const deal = w.players.map((p) => ({ asked: 0, role: p.role }));
  tell(`${players} players, ${w.killerLook}. ${w.players.map(who).join(', ')}`);
  const busy = (id) => {
    const m = seen[id];
    if (!m) return;
    const quiet = w.time - m.busy;
    if (quiet > m.dull) [m.dull, m.dullEnd] = [quiet, w.time];
    m.busy = w.time;
    stir(id);
    live(id);
  };
  // Stretches of over 30 seconds without a choice, a find or a threat, and what the player was up to meanwhile.
  const gaps = [];
  const live = (id) => {
    const m = seen[id];
    const long = w.time - m.live;
    if (long > 30) {
      const [state] = Object.entries(m.states).sort((a, b) => b[1] - a[1])[0] ?? ['start'];
      gaps.push({ id, role: w.players[id].role, state, long, at: m.live - 6 });
      tell(`   ---- ${who(w.players[id])}: ${Math.round(long)}s of nothing (${state})`);
    }
    m.live = w.time;
    m.states = {};
  };
  const stateOf = (p) => {
    if (p.status !== 'up') return p.status;
    if (p.role === 'killer') return w.killerWait > 0 ? 'waiting to start' : 'searching';
    const thing = w.items[p.carry];
    if (thing && sim.isPart(thing)) return 'walking with a part';
    if (p.hiding >= 0) return 'hiding';
    if (p.seat) return 'in the basket';
    if (w.out && !w.out.comes && dist(p, w.out.radio) < 2) return 'at the radio';
    if (w.out?.comes && !w.out.left && dist(p, w.out.at) < 12) return 'waiting for the balloon';
    if (dist(p, sim.BOAT) < 14) return 'at the boat';
    if (w.sailing > 0 || game.boatReady()) return 'on the way to the boat';
    return p.speed < 0.5 ? 'standing about' : 'searching';
  };
  // Smaller things also count here: news, a pounding heart, a new place, meeting a friend.
  const stir = (id) => {
    const m = seen[id];
    m.quiet = Math.max(m.quiet, w.time - m.stir);
    m.stir = w.time;
  };
  const touched = new Map(), by = new Map();
  const limit = 1500;
  // The Junkman as a part: how often, and what came of it.
  let lies = false, struck = -9;
  const lay = (what) => { s.uses[what] = (s.uses[what] ?? 0) + 1; tell(`~ he ${what}`); };
  while (w.phase !== 'over' && w.time < limit) {
    // Asleep: how long the work itself takes, with nobody in the way.
    for (const p of w.players) game.drive(p, calm && p.role === 'killer' ? sim.idleInput(0) : mind(p));
    game.step();
    for (const e of game.events) {
      bots.hear(e);
      if (e.type === 'news') {
        tell(`** ${e.text}`);
        w.players.forEach((p) => stir(p.id));
      }
      if (e.type === 'tip') {
        s.tips++;
        busy(e.to);
        tell(`   totem to ${w.players[e.to].name}: ${e.text}`);
      }
      if (e.type === 'ping' && e.why !== 'boat') tell(`   ping (${e.why}) by ${where(e)}`);
      if (e.type === 'ping' && e.why === 'yell') s.yells++;
      if (e.type === 'ping' && e.why === 'reveal') busy(game.killer.id);
      if (e.type === 'blast') {
        s.uses.blast = (s.uses.blast ?? 0) + 1;
        const hit = w.players.filter((p) => p.limp > 1);
        for (const p of hit) (s.uses[p.role === 'killer' ? 'blast on him' : 'blast on friends'] = (s.uses[p.role === 'killer' ? 'blast on him' : 'blast on friends'] ?? 0) + 1), busy(p.id);
        tell(`BLAST by ${where(e)}: ${hit.map(who).join(', ') || 'nobody'}`);
      }
      if (e.type === 'hook') {
        s.uses[e.hit < 0 ? 'hook missed' : 'hook caught'] = (s.uses[e.hit < 0 ? 'hook missed' : 'hook caught'] ?? 0) + 1;
        if (e.hit >= 0) tell(`the hook catches ${w.players[e.hit].name}`);
      }
      if (e.type === 'sound') {
        if (['cough', 'honk', 'snap', 'bite', 'rise'].includes(e.name)) tell(`   sound (${e.name}) by the ${where(e)}`);
        const air = { answer: 'the radio ANSWERS, a balloon is on its way', land: 'the balloon has LANDED', clang: 'the radio is SMASHED', rip: 'the balloon is TORN', lift: 'the balloon LEAVES' }[e.name];
        if (air && (e.name !== 'clang' || (w.out?.broken && dist(e, w.out.radio) < 1))) tell(`${air}, by ${where(e)}`);
        if (e.name === 'eat') s.feeds++;
        if (!['swing', 'pickup', 'hide', 'thud', 'punch', 'eat', 'splash', 'grab', 'throw', 'bounce', 'hook'].includes(e.name)) s.uses[e.name] = (s.uses[e.name] ?? 0) + 1;
      }
    }
    const k0 = game.killer, now = k0.guise >= 90 && k0.guise < 98;
    if (now && !lies) lay('lies down');
    if (lies && !now) {
      if (game.events.some((e) => e.type === 'sound' && e.name === 'snap')) lay('snatches');
      else if (k0.limp > 0) lay('is kicked');
      else if (k0.cooldown > 0) lay('leaps up'), struck = w.time;
      else lay('gives up');
    }
    lies = now;
    if (w.time - struck < 1.2 && w.players.some((p) => p.hp < seen[p.id].hp)) lay('leaps and hits'), struck = -9;
    for (const v of w.vaults ?? []) if (!touched.has(v) && Math.max(...v.turned) > 0) touched.set(v, w.time - 6), by.set(v, w.players.filter((p) => p.role !== 'killer').reduce((a, b) => (dist(a, sim.LOCKS[0]) < dist(b, sim.LOCKS[0]) ? a : b)).id);
    if (w.twist) nightly(s, w, game.events, tell, who);
    game.events = [];
    if (game.weight) for (const p of w.players) {
      const m = deal[p.id];
      const asked = p.deal === 1 || p.deal === 2;
      if (asked && !m.asked) {
        deals.push({ id: p.id, at: w.time, left: p.deal === 2, hp: p.hp, said: 'nothing', deeds: [], caught: 0, confessed: 0, paid: 0 });
        tell(`   the totem asks ${p.name}${p.deal === 2 ? ' (left behind)' : ''}, ${p.hp} hearts`);
        live(p.id);
      }
      const d = deals.findLast((o) => o.id === p.id);
      if (m.asked && !asked && w.phase === 'play') {
        d.said = p.role === 'traitor' ? 'yes' : p.mark > 0 && p.dealTime === 0 && m.asked > 0 && d.last > 0.02 ? 'no' : 'nothing';
        tell(`   ${p.name} says ${d.said}`);
        live(p.id);
      }
      if (asked) d.last = p.dealTime;
      if (m.role === 'traitor' && p.role === 'survivor') (d.confessed = w.time), tell(`${p.name} CONFESSES`);
      if (p.caught && !d.caught) (d.caught = w.time), tell(`${p.name} is UNMASKED`);
      if (p.deal === 5 && !d.paid) (d.paid = w.time), tell(`${p.name} has paid`);
      m.asked = asked ? 1 : 0;
      m.role = p.role;
    }
    if (w.phase === 'reveal') continue;
    const k = game.killer;
    for (const p of w.players) {
      const m = seen[p.id];
      if (p.status === 'ghost') {
        m.ghostTime += TICK;
        if (p.swings !== m.swings) {
          m.haunts++;
          busy(p.id);
          tell(`${p.name}'s ghost haunts by the ${where(p)}`);
        }
      }
      m.swings = p.swings;
      if (p.hp < m.hp) {
        s.hits++;
        s.firstHit ||= w.time;
        busy(p.id);
        busy(k.id);
        tell(`${who(p)} is hit by the ${where(p)}, ${p.hp} hearts left`);
      }
      if (p.status !== m.status) {
        if (p.status === 'down') s.downs++;
        if (p.status === 'up' && m.status === 'down') {
          s.rescues++;
          for (const q of w.players) if (q !== p && dist(p, q) < 3) busy(q.id);
          tell(`${who(p)} is helped back up`);
        }
        busy(p.id);
      }
      if (p.limp > 0 && m.limp <= 0) {
        busy(p.id);
        if (p === k) {
          s.floors++;
          tell(`the killer is knocked over by the ${where(p)} for ${p.limp.toFixed(1)}s`);
        }
      }
      if (p.carry !== m.carry) {
        const thing = w.items[p.carry >= 0 ? p.carry : m.carry];
        busy(p.id);
        if (thing.holder !== IN_BOAT) tell(`${who(p)} ${p.carry >= 0 ? 'picks up' : 'lets go of'} the ${thing.kind} by the ${where(p)}`);
      }
      if (p.food !== m.food) busy(p.id);
      if (p.seat !== (m.seat ?? 0) && p.status === 'up') tell(`${who(p)} ${p.seat ? 'climbs into' : 'is out of'} the basket, killer ${Math.round(dist(p, k))} m away`), busy(p.id);
      m.seat = p.seat;
      if (p.hiding >= 0 && m.hiding < 0) {
        s.hides++;
        busy(p.id);
        tell(`${who(p)} hides by the ${where(p)}, killer ${Math.round(dist(p, k))} m away`);
      }
      if (p.hold > 0.5) busy(p.id);
      if (p.trick > (m.trick ?? 0)) live(p.id);
      m.trick = p.trick;
      const state = stateOf(p);
      m.states[state] = (m.states[state] ?? 0) + 1;
      // Something new in sight.
      if (Math.round(w.time * 60) % 15 === 0 && p.status === 'up') {
        for (const i of w.items) {
          if (i.holder !== sim.ON_GROUND || m.finds.has(i.id) || dist(i, p) > (sim.isPart(i) ? 20 : 10) || !clearLine(p, i)) continue;
          m.finds.add(i.id);
          live(p.id);
        }
      }
      // Marks on the ground that lead to a part, the first time you walk into them.
      if (Math.round(w.time * 60) % 30 === 0 && p.status === 'up' && p.role !== 'killer' && sim.clues) {
        for (const nest of w.nests ?? []) {
          const key = `nest${nest.item}/${Math.round(nest.x)}/${nest.went !== undefined}`;
          if (m.finds.has(key) || !sim.clues(nest).some((c) => dist(c, p) < 7)) continue;
          m.finds.add(key);
          live(p.id);
        }
      }
      // A boat that is about to leave is a threat of its own.
      if (w.sailing > 0 && p.status === 'up' && p.role !== 'killer' && dist(p, sim.BOAT) > sim.ABOARD) live(p.id);
      if (p === k && w.players.some((q) => q !== k && q.status === 'up' && q.hiding < 0 && dist(q, k) < 25 && clearLine(k, q))) live(k.id);
      const held = w.items[p.carry];
      if (held?.kind === 'totem') s.totemHeld += TICK;
      // Carrying a part is its own kind of trouble, for a while.
      if (held && held.kind !== 'totem' && dist(p, sim.BOAT) < 25) busy(p.id);
      Object.assign(m, { hp: p.hp, status: p.status, carry: p.carry, food: p.food, limp: p.limp, hiding: p.hiding });
      if (p === k || p.role === 'killer') continue;
      const d = dist(p, k);
      if (d < 22 && w.killerWait <= 0 && p.status !== 'ghost') stir(p.id), live(p.id);
      const place = nearestPlace(p);
      if (dist(p, place) < Math.max(12, place.flat) && !m.places.has(place)) {
        m.places.add(place);
        stir(p.id);
        live(p.id);
      }
      for (const q of w.players) {
        if (q === p || q === k || q.status === 'ghost' || dist(p, q) > 9) continue;
        if (w.time - (m.friends.get(q.id) ?? 0) > 25) stir(p.id);
        m.friends.set(q.id, w.time);
      }
      const near = p.status === 'up' && w.killerWait <= 0 && d < 13 && p.hiding < 0 && clearLine(k, p);
      if (near) {
        if (!chase.has(p.id)) {
          s.chases++;
          s.firstChase ||= w.time;
          tell(`the killer goes after ${who(p)} by the ${where(p)}`);
        }
        chase.set(p.id, w.time);
        busy(p.id);
        busy(k.id);
      } else if (p.hiding >= 0 && d < 13) busy(p.id);
      else if (chase.has(p.id) && w.time - chase.get(p.id) > 6) {
        chase.delete(p.id);
        if (p.status === 'up') tell(`${who(p)} gets away`);
      }
    }
    for (const i of game.parts) {
      if (i.holder === IN_BOAT && !kept.has(i.id)) {
        kept.set(i.id, 1);
        s.parts.push(w.time);
      }
      if (i.holder !== IN_BOAT && kept.has(i.id)) {
        kept.delete(i.id);
        s.stolen = (s.stolen ?? 0) + 1;
      }
    }
    if (game.boatReady()) s.ready ||= w.time - 6;
    if (w.bloodMoon) s.moon ||= w.time;
    if (w.sailing > 0) s.sailAt ||= w.time;
  }
  // The locks: when first touched, when open, and how.
  s.locks = (w.vaults ?? []).map((v) => ({ touched: touched.get(v), by: by.get(v), open: v.open || v.broken ? v.since - 6 : 0, forced: v.broken, boards: v.boards < 4 }));
  w.players.forEach((p) => busy(p.id));
  const minutes = w.players.reduce((a, p) => a + w.time - 6, 0);
  const crew = w.players.filter((p) => p.role === 'survivor');
  const away = crew.filter((p) => p.status === 'escaped').length;
  const sneak = w.players.find((p) => p.role === 'traitor');
  tell(`END. ${away} of ${crew.length} got away. ${w.players.map((p) => `${who(p)}: ${p.status}${didWin(p, w.players, alone(w)) ? ', won' : ''}`).join('. ')}`);
  game.physics.free();
  const living = seen.filter((_, id) => w.players[id].role !== 'killer');
  const k = game.killer;
  return {
    ...s, gaps, minutes, seed, players, look: w.killerLook, time: w.time - 6, finished: w.phase === 'over', away, crew: crew.length,
    killerWon: didWin(k, w.players, alone(w)), traitor: !!sneak, traitorWon: !!sneak && didWin(sneak, w.players, alone(w)),
    empty: w.players.map((p) => Math.max(0, ...gaps.filter((g) => g.id === p.id).map((g) => g.long))), quiet: living.map((m) => m.quiet), fates: crew.map((p) => p.status), close: dist(k, sim.BOAT) < 20, behind: crew.filter((p) => p.status === 'up').map((p) => Math.round(dist(p, sim.BOAT))), sailed: s.sailAt, dull: living.map((m) => m.dull), dullAt: living.map((m) => m.dullEnd), killerDull: seen[k.id].dull,
    caught: !!sneak?.caught, deals, acts: game.weight?.acts.map((a) => ({ ...a })) ?? [], ghostTime: seen.map((m) => m.ghostTime), haunts: seen.reduce((n, m) => n + m.haunts, 0), lines,
  };
}

/** What tonight's twist came to. */
const alone = (w) => (w.twist?.name === 'rowboat' ? w.twist.rower : -1);
function nightly(s, w, events, tell, who) {
  const n = (s.night ??= { near: [] });
  if (w.twist.name === 'beast') {
    const t = w.twist;
    n.plane ??= 0;
    n.end ??= 'slept';
    if (t.mode !== n.mode) {
      n.mode = t.mode;
      if (t.mode === 'rise') { n.wakes = (n.wakes ?? 0) + 1; n.end = `woke ${n.wakes}`; }
      if (t.at) tell(`~~ the beast: ${t.mode} at ${t.at.x}, ${t.at.z}`);
    }
    if (t.mode === 'run') for (const p of w.players) {
      const [x, z] = [t.at.x + Math.sin(t.yaw) * t.speed * (w.time - t.since), t.at.z + Math.cos(t.yaw) * t.speed * (w.time - t.since)];
      if (p.limp > 1 && Math.hypot(p.x - x, p.z - z) < 3 && w.time - (n[`t${p.id}`] ?? -9) > 3) {
        n[`t${p.id}`] = w.time;
        n[p.role === 'killer' ? 'k' : 'c'] = (n[p.role === 'killer' ? 'k' : 'c'] ?? 0) + 1;
        tell(`~~ the beast knocks over ${who(p)}`);
      }
    }
    if (t.at) for (const p of w.players) if (!n.near.includes(p.id) && p.status === 'up' && Math.hypot(p.x - t.at.x, p.z - t.at.z) < 14) n.near.push(p.id);
    return;
  }
  if (w.twist.name === 'rowboat') {
    const t = w.twist;
    if (t.at && !n.plane) { n.plane = w.time; tell(`~~ a small boat drifts in at ${t.at.x}, ${t.at.z}, ${t.run} m from floating`); }
    if (t.at && !t.left) for (const p of w.players) if (!n.near.includes(p.id) && p.status === 'up' && Math.hypot(p.x - t.at.x, p.z - t.at.z) < 14 && w.time > t.comes) n.near.push(p.id);
    if (t.push > 0 && !n.pushed) { n.pushed = w.time; tell('~~ somebody pushes it'); }
    if (t.floats && !n.open) { n.open = w.time; tell('~~ it floats'); }
    if (t.left && !n.end) { n.end = t.rower < 0 ? 'empty' : `${w.players[t.rower].role} rowed off`; tell(`~~ ${t.rower < 0 ? 'it drifts off empty' : `${who(w.players[t.rower])} rows off alone`}`); }
    return;
  }
  if (w.twist.name === 'parrots') {
    const t = w.twist;
    n.plane ??= 0;
    if (t.since !== n.since && t.from !== t.on) {
      n.since = t.since;
      n.flown = (n.flown ?? 0) + 1;
      n.end = `flew ${Math.min(9, n.flown - (n.flown % 3))}+`;
      const by = w.players.filter((p) => p.status === 'up').reduce((a, b) => (Math.hypot(a.x - t.trees[t.from].x, a.z - t.trees[t.from].z) < Math.hypot(b.x - t.trees[t.from].x, b.z - t.trees[t.from].z) ? a : b), w.players[0]);
      tell(`~~ the parrots fly up from tree ${t.from} to ${t.on}; nearest: ${who(by)}`);
    }
    if (t.said !== n.said) { n.said = t.said; n.says = (n.says ?? 0) + 1; tell(`~~ the parrots say: ${t.says}`); }
    const tree = t.trees[t.on];
    if (tree) for (const p of w.players) if (!n.near.includes(p.id) && p.status === 'up' && Math.hypot(p.x - tree.x, p.z - tree.z) < 16) n.near.push(p.id);
    n.end ??= 'sat';
    return;
  }
  const cake = w.items.find((i) => i.kind === 'cake');
  const { at, open } = w.twist;
  if (at) for (const p of w.players) if (!n.near.includes(p.id) && p.status === 'up' && Math.hypot(p.x - at.x, p.z - at.z) < 12 && w.time > w.twist.lands) n.near.push(p.id);
  const names = events.filter((e) => e.type === 'sound').map((e) => e.name);
  if (names.includes('plane')) { n.plane = w.time; tell(`~~ a plane, the crate comes down at ${at.x}, ${at.z}`); }
  if (open >= 1 && !n.open) { n.open = w.time; tell('~~ the crate is open'); }
  const p = w.players[cake.holder];
  if (p && n.last !== p.id) { n.last = p.id; tell(`~~ ${who(p)} has the cake`); }
  if (n.open && cake.holder === -3 && !n.end) {
    n.end = names.includes('feast') ? 'crew' : names.includes('yell') ? 'killer' : 'eaten';
    tell(`~~ the cake: ${n.end}`);
  }
}

if (!isMainThread) {
  parentPort.on('message', async (job) => parentPort.postMessage(await play({ ...workerData, ...job })));
} else {
  const arg = (name, or) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : or);
  const tmp = mkdtempSync(`${tmpdir()}/totem-matches-`);
  const root = new URL('..', import.meta.url).pathname;
  // A copy of the rules as they are now, so saving a file halfway through changes nothing.
  writeFileSync(`${tmp}/entry.ts`, ['game', 'bots', 'island', 'physics', 'clues', 'vaults'].map((f) => `export * from '${root}src/sim/${f}';`).join('\n'));
  const ready = arg('bundle');
  if (arg('report')) {
    report(arg('report').split(',').flatMap((f) => JSON.parse(readFileSync(f, 'utf8'))));
    process.exit();
  }
  if (!ready) {
    const { build } = await import('rolldown');
    await build({ input: `${tmp}/entry.ts`, platform: 'node', logLevel: 'warn', resolve: { modules: [`${root}node_modules`, 'node_modules'] }, output: { file: `${tmp}/sim.mjs`, format: 'esm', codeSplitting: false } });
  }
  if (arg('make')) {
    copyFileSync(`${tmp}/sim.mjs`, arg('make'));
    process.exit();
  }
  const traitor = { yes: true, no: false }[arg('traitor')];
  const base = { bundle: ready ?? `${tmp}/sim.mjs`, traitor, twist: arg('twist'), locked: process.argv.includes('--escape') && (arg('escape') ?? 'wheels'), boom: process.argv.includes('--boom'), person: arg('person'), calm: process.argv.includes('--calm') };
  const first = Number(arg('seed', 1));
  const finish = () => rmSync(tmp, { recursive: true, force: true });
  if (process.argv.includes('--story')) {
    const [players] = arg('players', '5').split(',').map(Number);
    const r = await play({ ...base, seed: Number(arg('story')), players, killer: arg('killer'), story: true });
    console.log(r.lines.join('\n'));
    finish();
  } else {
    const jobs = arg('players', '5,8').split(',').map(Number).flatMap((players) => Array.from({ length: Number(arg('n', 60)) }, (_, i) => ({
      players, seed: first + i, killer: arg('killer') ?? LOOKS[i % 3],
    })));
    const done = [];
    const queue = [...jobs];
    await Promise.all(Array.from({ length: Math.min(Number(arg('jobs', Math.ceil(availableParallelism() / 2))), jobs.length) }, () => new Promise((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: base });
      const next = () => (queue.length ? worker.postMessage(queue.shift()) : worker.terminate().then(resolve));
      worker.on('message', (r) => {
        done.push(r);
        // What is done is kept when the run is stopped.
        if (arg('json')) writeFileSync(arg('json'), JSON.stringify(done));
        next();
      });
      worker.on('error', reject);
      next();
    })));
    finish();
    report(done);
  }
}

function report(all) {
  const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
  const part = (list, q) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))] ?? 0;
  const pc = (list, f) => (list.length ? `${Math.round((100 * list.filter(f).length) / list.length)}%` : '-');
  /** The longest stretch per player with nothing in it: mean, and how many have one of over 45 s. */
  const r0 = (list, f) => {
    const all = list.flatMap(f);
    return `${Math.round(mean(all))}/${pc(all, (v) => v > 45)}`;
  };
  const groups = [];
  for (const n of new Set(all.map((r) => r.players))) {
    const mine = all.filter((r) => r.players === n);
    groups.push([`${n} all`, mine]);
    for (const k of LOOKS) groups.push([`${n} ${k}`, mine.filter((r) => r.look === k)]);
    groups.push([`${n} traitor`, mine.filter((r) => r.traitor)], [`${n} honest`, mine.filter((r) => !r.traitor)]);
  }
  const rows = {};
  for (const [name, list] of groups) {
    if (!list.length) continue;
    const m = (f) => mean(list.map(f)).toFixed(1);
    rows[name] = {
      n: list.length,
      escape: pc(list, (r) => r.away > 0),
      saved: `${Math.round((100 * list.reduce((a, r) => a + r.away, 0)) / list.reduce((a, r) => a + r.crew, 0))}%`,
      killer: pc(list, (r) => r.killerWon),
      traitor: pc(list.filter((r) => r.traitor), (r) => r.traitorWon),
      min: `${(part(list.map((r) => r.time), 0.1) / 60).toFixed(1)}/${(part(list.map((r) => r.time), 0.5) / 60).toFixed(1)}/${(part(list.map((r) => r.time), 0.9) / 60).toFixed(1)}`,
      chase1: Math.round(part(list.map((r) => r.firstChase || r.time), 0.5) - 6),
      chases: m((r) => r.chases), hits: m((r) => r.hits), downs: m((r) => r.downs), saves: m((r) => r.rescues), floors: m((r) => r.floors), hides: m((r) => r.hides),
      feeds: m((r) => r.feeds), held: Math.round(mean(list.map((r) => r.totemHeld))), parts: m((r) => r.parts.length),
      ready: Math.round(part(list.filter((r) => r.ready).map((r) => r.ready), 0.5)), readied: pc(list, (r) => r.ready),
      moon: pc(list, (r) => r.moon > 0),
      dull: `${Math.round(part(list.flatMap((r) => r.dull), 0.5))}/${Math.round(part(list.flatMap((r) => r.dull), 0.9))}`,
      quiet: `${Math.round(part(list.flatMap((r) => r.quiet), 0.5))}/${Math.round(part(list.flatMap((r) => r.quiet), 0.9))}`,
      empty: r0(list, (r) => r.empty ?? []),
      side: pc(list, (r) => !r.killerWon),
      left: pc(list.flatMap((r) => r.fates), (f) => f === 'up'), close: pc(list.filter((r) => r.away), (r) => r.close),
      kdull: Math.round(part(list.map((r) => r.killerDull), 0.5)),
      ghost: Math.round(mean(list.map((r) => Math.max(...r.ghostTime)))), haunts: m((r) => r.haunts), stolen: m((r) => r.stolen ?? 0), caught: pc(list.filter((r) => r.traitor), (r) => r.caught),
      stuck: list.filter((r) => !r.finished).length,
    };
  }
  console.table(rows);
  const nights = all.filter((r) => r.night);
  if (nights.length) {
    const c = {};
    for (const r of nights) c[r.night.end ?? (r.night.open ? 'open, left' : r.night.plane ? 'closed' : 'no plane')] = (c[r.night.end ?? (r.night.open ? 'open, left' : r.night.plane ? 'closed' : 'no plane')] ?? 0) + 1;
    const came = nights.filter((r) => r.night.plane);
    const sum = (k) => nights.reduce((a, r) => a + (r.night[k] ?? 0), 0) / nights.length;
    if (nights[0].night.mode) console.log('beast per match: woken', sum('wakes').toFixed(1), 'crew knocked over', sum('c').toFixed(1), 'killer', sum('k').toFixed(1));
    console.log('the night:', c, `people near it: ${pc(came.flatMap((r) => Array.from({ length: r.players }, (_, i) => r.night.near.includes(i))), Boolean)}`);
  }
  const uses = {};
  for (const r of all) for (const [k, v] of Object.entries(r.uses)) uses[k] = (uses[k] ?? 0) + v / all.length;
  if (all[0].gaps) {
    const kinds = {};
    let lost = 0;
    for (const r of all) for (const g of r.gaps) {
      const k = (kinds[`${g.role === 'killer' ? 'killer ' : ''}${g.state}`] ??= { n: 0, s: 0 });
      k.n += 1 / all.length;
      k.s += g.long / all.length;
      lost += g.long;
    }
    console.log(`over 30 s with no choice, find or threat: ${Math.round((100 * lost) / all.reduce((a, r) => a + r.minutes, 0))}% of all play.`,
      Object.entries(kinds).sort((a, b) => b[1].s - a[1].s).map(([k, v]) => `${k} ${v.n.toFixed(1)}x ${Math.round(v.s)}s`).join(', '));
  }
  if (all.some((r) => r.deals?.length)) {
    const deals = all.flatMap((r) => r.deals.map((d) => ({ ...d, r })));
    const yes = deals.filter((d) => d.said === 'yes');
    const did = (d, whats) => d.r.acts.some((a) => a.by === d.id && whats.includes(a.what) && a.at >= d.at);
    const steal = (d) => did(d, ['stole', 'stopped']);
    const tell = (d) => did(d, ['told']);
    const won = (d) => !d.confessed && d.r.traitorWon;
    console.log(`offers: ${deals.length} in ${all.length} matches (none in ${pc(all, (r) => !r.deals.length)}), first at ${Math.round(part(all.flatMap((r) => r.deals.slice(0, 1).map((d) => d.at)), 0.5))} s; yes ${pc(deals, (d) => d.said === 'yes')}, no ${pc(deals, (d) => d.said === 'no')}, left behind ${deals.filter((d) => d.left).length}`);
    console.log(`signed ${yes.length}: a deed ${pc(yes, (d) => steal(d) || tell(d))}, stole ${pc(yes, steal)}, told ${pc(yes, tell)}, both ${pc(yes, (d) => d.paid)}, unmasked ${pc(yes, (d) => d.caught)}, confessed ${pc(yes, (d) => d.confessed)}, won ${pc(yes, won)}, won of paid ${pc(yes.filter((d) => d.paid), won)}, taken off the boat ${pc(yes, (d) => did(d, ['taken']))}`);
    for (const [name, list] of [['someone signed', all.filter((r) => r.deals.some((d) => d.said === 'yes'))], ['nobody signed', all.filter((r) => !r.deals.some((d) => d.said === 'yes'))]]) console.log(`${name}: ${list.length} matches, survivors win ${pc(list, (r) => !r.killerWon)}`);
    const acts = {};
    for (const r of all) for (const a of r.acts) acts[a.what] = (acts[a.what] ?? 0) + 1 / all.length;
    console.log('acts per match:', Object.entries(acts).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
  }
  console.log('per match:', Object.entries(uses).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));
}
