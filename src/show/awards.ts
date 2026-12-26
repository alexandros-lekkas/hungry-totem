/**
 * Who gets which award. Runs once, in the host's browser, after the match, on what it has on its own tape:
 * nothing is counted while people play, and nobody else has to agree.
 */
import { IN_BOAT, ON_GROUND, isPart, scaresFor } from '../sim/game';
import { Emote } from '../sim/emotes';
import { masked } from '../sim/gimmick';
import { BOAT, PLACES, clamp } from '../sim/island';
import { Pose } from '../sim/move';
import type { Award, Show } from '../sim/show';
import { saleOf, type Act } from '../sim/weight';
import { failed } from '../reel/spared';
import { STEP, type Kind, type Moment, type Track } from '../reel/moments';

export interface Candidate extends Award {
  /** How much it says about this one match, 0 to 10. */
  score: number;
}

/** What the room has already seen, newest last. Names, because seats change. */
export interface Night { titles: string[]; /** Who was on, round by round. */ people: string[][] }
export function remember(night: Night, names: string[]): void {
  night.people.push([...new Set(names)]);
  night.people.splice(0, night.people.length - 6);
}

const secs = (k: number) => Math.round(k * STEP);
const looks = (s: number) => Math.round(s / STEP);
/** 0 at `low`, 10 at `high`. */
const scale = (v: number, low: number, high: number) => clamp((v - low) / (high - low), 0, 1) * 10;

/** How often a kind of award could be given in 200 matches of computer players: the more often, the less it tells. Counted with tools/awards.mjs. */
const COMMON: Record<string, number> = { cardio: 0.6, hike: 0.6, tourist: 0.7, waved: 0.8, packed: 0.7, porter: 0.4, alone: 0.4, gravity: 0.2 };

/** Nothing to see in these: only for somebody with nothing else. */
const DULL = new Set(['picnic', 'late', 'hike']);

/** Every award somebody could get. */
export async function candidates(t: Track, every: Moment[], pause?: () => Promise<void>): Promise<Candidate[]> {
  const found: Candidate[] = [];
  const end = t.over < 0 ? t.length : t.over;
  const K = t.killer;
  const he = t.people[K];
  const free = (from: number, to: number) => from >= 1 && to < end && !t.gap.slice(from - 1, to + 1).some(Boolean);

  /** What this person has been in, and not whoever had their place before. */
  const of = (i: number) => (t.people[i].since ? every.filter((m) => m.at >= t.time(t.people[i].since)) : every);

  /** What a card says must be there to be seen: a film from further away than this, in seconds, is none. */
  const NEAR = 2.5;
  const NONE: Award['film'] = { kind: 'part', at: 0, from: 0, to: 0, who: [] };
  /** Something to show at this look, with these people in it. Without one the card goes. */
  const scene = (k: number, who: number[], kind: Kind = 'part', dead = false): Award['film'] => {
    // Everybody has to be there to be seen: the nearest moment that will do.
    const good = (j: number) => j >= t.people[who[0]].since && free(j - looks(2.3), j + looks(1.8)) && (t.people[who[0]].status[j] === 'ghost') === dead && t.people[who[0]].status[j] !== 'escaped' && t.people[who[0]].hiding[j] < 0;
    let at = Math.round(clamp(k, looks(2.4), Math.max(looks(2.4), end - looks(2))));
    for (let d = 0; d < end; d++) {
      if (good(at - d)) { at -= d; break; }
      if (good(at + d)) { at += d; break; }
    }
    if (!good(at) || Math.abs(at - k) > looks(NEAR)) return NONE;
    return { kind, at: t.time(at), from: t.time(at - looks(2.3)), to: t.time(at + looks(1.8)), who: who.filter((i) => i >= 0) };
  };
  /** The best moment the reel has found with this person in the first place, or one of these kinds. */
  const best = (i: number, kinds: Kind[], near = -1, lead = true): Award['film'] | undefined => {
    const m = of(i).filter((o) => kinds.includes(o.kind) && (lead ? o.who[0] === i : o.who.includes(i)) && (near < 0 || Math.abs(o.at - t.time(near)) < 3)).sort((a, b) => b.score - a.score)[0];
    return m && { kind: m.kind, at: m.at, from: m.from, to: m.to, who: m.who };
  };
  /** The boat leaves. These seconds are still to come when the host looks, so nobody can find them yet. */
  const sails = (kind: 'away' | 'left', who: number[]): Award['film'] => ({ kind, at: t.time(end), from: t.time(end), to: t.time(end) + 3.2, who });
  const give = (title: string, who: number, n: number, score: number, film: Award['film'], to = -1, what?: string) => {
    if (score > 0 && (to < 0 || film.from >= t.time(t.people[to].since))) found.push({ title, who, to, n, film, score, ...(what && { what }) });
  };

  // Whoever cannot be judged gets nothing, and the others theirs.
  for (const [i, p] of t.people.entries()) try {
    await pause?.();
    const killer = i === K;
    const { since } = p;
    const all = of(i);
    const awake = (k: number) => p.status[k] === 'up';
    const gap = (k: number, j: number) => t.far(k, i, j);
    /** The times something begins. */
    const starts = (is: (k: number) => boolean) => { const l: number[] = []; for (let k = since + 1; k < end; k++) if (is(k) && !is(k - 1)) l.push(k); return l; };
    /** The longest stretch for which something holds: where it begins and how many looks it lasts. */
    const longest = (is: (k: number) => boolean) => {
      let [from, long, run] = [0, 0, 0];
      for (let k = since; k < end; k++) {
        run = is(k) ? run + 1 : 0;
        if (run > long) [from, long] = [k - run + 1, run];
      }
      return { from, long, mid: from + Math.floor(long / 2) };
    };
    const count = (is: (k: number) => boolean) => { let n = 0; for (let k = since; k < end; k++) if (is(k)) n++; return n; };
    const middle = Math.floor(end / 2);

    let [walked, ran, fastest] = [0, 0, middle];
    for (let k = since + 1; k < end; k++) {
      if (!awake(k) || p.limp[k] > 0 || p.heldBy[k] >= 0) continue;
      const d = Math.hypot(p.x[k] - p.x[k - 1], p.z[k] - p.z[k - 1]);
      if (d > 1.5) continue;
      walked += d;
      // Somebody at full tilt, best with him behind.
      if (d > (killer ? 0.5 : 0.42)) { ran += d; if (!killer && K >= 0 && gap(k, K) < gap(fastest, K) && he.status[k] === 'up') fastest = k; }
    }
    const tumbles = starts((k) => p.limp[k] > 0 && p.status[k] !== 'ghost');
    const emotes = starts((k) => p.emote[k] > 0);
    const others = t.people.map((_, j) => j).filter((j) => j !== i && j !== K);

    if (killer) {
      const hits: number[] = [];
      const down: number[] = [];
      t.people.forEach((q, j) => {
        if (j === K) return;
        for (let k = 1; k < end; k++) {
          if (q.hp[k] < q.hp[k - 1] && t.close(j, K, k - 3, k) < 5) hits.push(k);
          if (q.status[k] === 'down' && q.status[k - 1] === 'up' && t.close(j, K, k - 3, k) < 5) down.push(k);
        }
      });
      const swung = starts((k) => k > 0 && p.swings[k] !== p.swings[k - 1]);
      // Whoever hangs on his hook was not missed either.
      const missed = swung.filter((k) => !hits.some((h) => h >= k - 6 && h <= k + 12) && !t.hooks.some((h) => Math.abs(h.k - k) < 3));
      const crew = t.people.filter((q) => q.role === 'survivor');
      // Whoever sailed, the traitor too.
      const away = others.filter((j) => t.people[j].status[t.over] === 'escaped').length;
      if (!away) give('fullhouse', i, 0, 7.5, best(i, ['down', 'hit'], -1, false) ?? scene(middle, [i]));
      const close = missed.filter((k) => others.some((j) => t.people[j].status[k] === 'up' && gap(k, j) < 5));
      const prey = (k: number) => others.filter((j) => t.people[j].status[k] === 'up' && t.people[j].hiding[k] < 0).sort((a, b) => gap(k, a) - gap(k, b))[0] ?? -1;
      if (close.length > 1) give('airy', i, missed.length, scale(missed.length, 2, 14), scene(close.at(-1)!, [i, prey(close.at(-1)!)]));
      if (tumbles.length) give('dizzy', i, tumbles.length, scale(tumbles.length, 0, 8), best(i, ['floored', 'sea', 'boar']) ?? scene(tumbles[0], [i]));
      if (down.length) give('busy', i, down.length, scale(down.length, 2, 11), best(i, ['down'], -1, false) ?? scene(down[0], [i]));
      const faces = starts((k) => masked({ guise: p.guise[k] }));
      if (faces.length) give('oneofus', i, faces.length, scale(faces.length, 0, 14), best(i, ['face'], -1, false) ?? scene(faces[0] + 20, [i, prey(faces[0])]));
      const hooked = t.hooks.filter((h) => h.hit !== K);
      if (hooked.length) give('angler', i, hooked.length, 4.5 + hooked.length, best(i, ['hook'], -1, false) ?? scene(hooked[0].k, [i, hooked[0].hit]));
      others.forEach((j) => {
        const q = t.people[j];
        const run = longest((k) => awake(k) && q.status[k] === 'up' && q.hiding[k] < 0 && gap(k, j) < 11 && p.speed[k] > 2 && q.speed[k] > 2);
        if (run.long > looks(9)) give('trainer', i, secs(run.long), scale(secs(run.long), 8, 40), best(j, ['escape', 'hidden'], run.mid) ?? scene(run.mid, [j, i]), j);
      });
      if (away) give('waved', i, away, 1.5 + Math.min(1, away / crew.length) * 6, sails('away', others.filter((j) => t.people[j].status[t.over] === 'escaped')));
      give('hike', i, Math.round(walked / 10) * 10, scale(walked, 500, 2200) * 0.6, scene(longest((k) => awake(k) && p.speed[k] > 2 && p.limp[k] <= 0).mid, [i]));
      continue;
    }

    // --- Everybody else ---

    const mostly = (k: number) => awake(k) && p.hiding[k] < 0;
    // Parts
    let [far, dropped, fitted, loadAt, dropAt] = [0, 0, 0, 0, 0];
    let [what, robbed, stolen] = ['', 0, ''];
    let [fitAt, robAt] = [0, 0];
    t.items.forEach((item, n) => {
      if (!isPart(item)) return;
      const h = t.held[n];
      let from = 0;
      for (let k = since + 1; k < end; k++) {
        if (h[k] === i && h[k - 1] === i) { const d = Math.hypot(p.x[k] - p.x[k - 1], p.z[k] - p.z[k - 1]); if (d < 1.5) far += d; }
        if (h[k] === i && h[k - 1] !== i) { from = k; if (h[k - 1] === IN_BOAT) { robbed++; stolen = item.kind; robAt = k; } }
        if (h[k - 1] === i && h[k] !== i) {
          if (k - from > 20 && !loadAt) loadAt = k - 15;
          if (h[k] === ON_GROUND && t.time(k) > 5) { dropped++; dropAt = k; what = item.kind; }
          if (h[k] === IN_BOAT) { fitted++; fitAt = k; }
        }
      }
    });
    const loyal = p.role === 'survivor';
    if (far > 30) give('porter', i, Math.round(far / 5) * 5, scale(far, 40, 330), loadAt ? scene(loadAt, [i]) : NONE);
    if (fitted > 1) give('engineer', i, fitted, 3.5 + fitted * 1.6, scene(fitAt, [i]));
    if (dropped > 1) give('butter', i, dropped, scale(dropped, 0, 5), scene(dropAt, [i]), -1, what);
    if (robbed) give('thief', i, robbed, 8, best(i, ['theft']) ?? scene(robAt, [i]), -1, stolen);
    const caught = starts((k) => p.caught[k])[0];
    if (caught) give('redhand', i, secs(caught), 8.5, best(i, ['unmasked']) ?? scene(caught, [i]));
    let snacks = 0;
    let snackAt = 0;
    for (let k = since + 1; k < end; k++) if (p.food[k] > p.food[k - 1]) { snacks += p.food[k] - p.food[k - 1]; snackAt = k; }
    if (snacks > 2) give('picnic', i, snacks, scale(snacks, 2, 11), scene(snackAt, [i]));
    let [seen, sight] = [0, 0];
    for (const q of PLACES) for (let k = since; k < end; k += 5) if (Math.hypot(p.x[k] - q.x, p.z[k] - q.z) < q.flat + 3) {
      seen++;
      // On foot, and he is not about: then the place is what there is to see.
      if (mostly(k) && p.speed[k] > 1 && (K < 0 || gap(k, K) > 15)) sight = k;
      break;
    }
    if (seen > 3) give('tourist', i, seen, scale(seen, 3, 11), sight ? scene(sight, [i]) : NONE);

    // Friends
    await pause?.();
    const saves = starts((k) => t.people.some((q, j) => j !== i && j !== K && q.status[k] === 'up' && q.status[k - 1] === 'down' && t.nearest(k, j, 3, [K]) === i));
    if (saves.length) {
      const k = saves.at(-1)!;
      const up = others.filter((j) => saves.some((s) => t.people[j].status[s] === 'up' && t.people[j].status[s - 1] === 'down'));
      const false1 = up.find((j) => t.people[j].role === 'traitor');
      const film = all.filter((m) => m.kind === 'rescue' && m.who[1] === i).sort((a, b) => b.score - a.score)[0];
      const show = film ? { kind: film.kind, at: film.at, from: film.from, to: film.to, who: film.who } : scene(k, [i, up[0] ?? -1]);
      give('medic', i, saves.length, 3.5 + saves.length * 1.7, show);
      if (loyal && false1 !== undefined) {
        const m = all.find((o) => o.kind === 'rescue' && o.who[0] === false1 && o.who[1] === i);
        give('judge', i, 0, 9.5, m ? { kind: m.kind, at: m.at, from: m.from, to: m.to, who: m.who } : show, false1);
      }
    }
    for (const j of others) {
      await pause?.();
      const q = t.people[j];
      let [way, at] = [0, 0];
      for (let k = Math.max(since, q.since) + 1; k < end; k++) if (q.heldBy[k] === i && q.status[k] === 'down') { way += Math.min(1, Math.hypot(q.x[k] - q.x[k - 1], q.z[k] - q.z[k - 1])); at ||= k; }
      if (way > 8) {
        give('taxi', i, Math.round(way), 4 + scale(way, 8, 60) * 0.6, best(j, ['carried']) ?? scene(at + 15, [i, j]), j);
        give('luggage', j, Math.round(way), 3.8 + scale(way, 8, 60) * 0.6, best(j, ['carried']) ?? scene(at + 15, [j, i]), i);
      }
      const near = count((k) => mostly(k) && q.status[k] === 'up' && gap(k, j) < 5);
      const share = near / Math.max(1, count(awake));
      if (secs(near) > 60 && (p.bot === q.bot ? i < j : !p.bot)) give('shadow', i, secs(near), scale(share, 0.25, 0.8) * 0.8, scene(longest((k) => gap(k, j) < 4 && mostly(k) && p.speed[k] > 1).mid, [i, j]), j);
    }
    const lonely = longest((k) => awake(k) && !others.some((j) => t.people[j].status[k] === 'up' && gap(k, j) < 20));
    if (secs(lonely.long) > 60) give('alone', i, secs(lonely.long), scale(secs(lonely.long), 60, 260) * 0.8, scene(lonely.mid, [i]));
    const oops = all.filter((m) => m.kind === 'oops' && m.who[1] === i)[0];
    if (oops) give('friendly', i, 1, 6.5, { kind: oops.kind, at: oops.at, from: oops.from, to: oops.to, who: oops.who }, oops.who[0]);

    // Him
    await pause?.();
    if (K >= 0) {
      const dodge = best(i, ['dodge']);
      if (dodge) give('duck', i, 1, 8.6, dodge);
      const scare = best(i, ['scream', 'panic']);
      if (scare) give('panic', i, 1, 8.4, scare, -1, scare.kind);
      const slips = all.filter((m) => (m.kind === 'escape' || m.kind === 'hidden') && m.who[0] === i);
      let least = [Infinity, 0];
      for (const m of slips) for (let k = Math.round(m.from / STEP) - t.first; k < m.to / STEP - t.first; k++) if (k > 0 && k < end && gap(k, K) < least[0]) least = [gap(k, K), k];
      const m = slips.sort((a, b) => b.score - a.score)[0];
      const film = m && { kind: m.kind, at: m.at, from: m.from, to: m.to, who: m.who };
      if (film && least[0] < 1.9) give('whisker', i, Math.max(5, Math.round((least[0] - 0.6) * 20) * 5), 6 + scale(1.9 - least[0], 0, 1.2) * 0.3, film);
      if (film && slips.length > 1) give('slippery', i, slips.length, 3 + slips.length * 1.3, film);
      const beside = count((k) => awake(k) && he.status[k] === 'up' && gap(k, K) < 5);
      if (secs(beside) > 12) give('neighbour', i, secs(beside), scale(secs(beside), 10, 55) * 0.9, film ?? scene(longest((k) => awake(k) && gap(k, K) < 5).mid, [i, K]));
      const floored = all.filter((o) => (o.kind === 'floored' || (o.kind === 'sea' && o.who[0] === K)) && o.who[1] === i);
      if (floored.length) { const f = [...floored].sort((a, b) => b.score - a.score)[0]; give('boxer', i, floored.length, 4.5 + floored.length * 1.4, { kind: f.kind, at: f.at, from: f.from, to: f.to, who: f.who }); }
      // The one kind of thing that hit him most often.
      const mine = t.knocks.filter((h) => h.by === i && h.k >= since);
      const most = (what: string) => mine.filter((h) => h.what === what).length;
      const sent = [...mine].sort((a, b) => most(b.what) - most(a.what))[0];
      if (sent) give('courier', i, most(sent.what), 7.5 + most(sent.what) * 0.5, best(i, ['floored', 'sea'], sent.k, false) ?? scene(sent.k, [K, i]), -1, sent.what);
      // Each scare gives a ghost a heart, and the last one its life.
      const scares = starts((k) => p.status[k - 1] === 'ghost' && (p.status[k] === 'ghost' ? p.hp[k] > p.hp[k - 1] : p.hp[k] === 1 && p.hp[k - 1] === scaresFor(t.people.length) - 1));
      if (scares.length) give('haunt', i, scares.length, 5.5 + scares.length, best(K, ['floored'], scares.at(-1)!) ?? scene(scares.at(-1)!, [K, t.nearest(scares.at(-1)!, K, 14)]));
      const over = longest((k) => mostly(k) && he.status[k] === 'up' && p.pose[k] !== Pose.climb && Math.abs(p.vy[k]) < 1 && p.y[k] - he.y[k] > 2.2 && p.y[k] - he.y[k] < 7 && Math.hypot(p.x[k] - he.x[k], p.z[k] - he.z[k]) < 2.5);
      if (secs(over.long) > 3) give('above', i, secs(over.long), 6 + scale(secs(over.long), 3, 20) * 0.3, scene(over.mid, [i, K]));
      const downs = starts((k) => p.status[k] === 'down');
      const ups = starts((k) => awake(k) && p.status[k - 1] === 'down');
      if (ups.length > 1 && ups.length === downs.length) give('lives', i, downs.length, 4 + downs.length * 1.4, best(i, ['rescue', 'down']) ?? scene(downs[0], [i]));
      const hurt = starts((k) => k > 0 && p.hp[k] < p.hp[k - 1]).length;
      if (!hurt && !downs.length && slips.length) give('scratch', i, slips.length, 4.5 + slips.length, film);
      if (loyal && p.status[t.over] === 'escaped' && p.hp[end - 1] === 1 && hurt) give('limping', i, 1, 5, best(i, ['hit']) ?? scene(end - 30, [i]));
    }

    // The body
    await pause?.();
    if (ran > 250) give('cardio', i, Math.round(ran / 10) * 10, scale(ran, 300, 1500) * 0.75, scene(fastest, [i, K >= 0 && gap(fastest, K) < 14 ? K : -1]));
    const hid = count((k) => p.hiding[k] >= 0);
    if (secs(hid) > 25) { const h = longest((k) => p.hiding[k] >= 0); give('bush', i, secs(hid), scale(secs(hid), 20, 120), best(i, ['hidden']) ?? scene(h.from + h.long + 12, [i])); }
    const wet = longest((k) => p.pose[k] === Pose.swim);
    const swam = secs(count((k) => p.pose[k] === Pose.swim));
    if (swam > 8) give('swim', i, swam, scale(swam, 5, 55), scene(wet.mid, [i]));
    if (tumbles.length > 1) give('gravity', i, tumbles.length, scale(tumbles.length, 1, 8), best(i, ['fall', 'sea', 'oops']) ?? scene(tumbles.at(-1)!, [i]));
    const drops = all.filter((m) => m.kind === 'fall' && m.who[0] === i).map((m) => {
      const k = Math.round(m.at / STEP) - t.first;
      // Whoever lands bounces, so the top is looked for from higher up, not from the ground.
      let top = k;
      for (let j = Math.max(since, k - looks(1.6)); j < k; j++) if (p.y[j] > p.y[top]) top = j;
      while (top > since && p.y[top - 1] >= p.y[top] - 0.05) top--;
      return { m, n: Math.round(p.y[top] - Math.min(...p.y.slice(Math.max(0, k - 3), k + 4))) };
    }).sort((a, b) => b.n - a.n);
    if (drops[0]?.n > 3) { const { m, n } = drops[0]; give('plunge', i, n, 5 + scale(n, 4, 14) * 0.4, { kind: m.kind, at: m.at, from: m.from, to: m.to, who: m.who }); }
    const gnome = longest((k) => k > looks(20) && mostly(k) && p.speed[k] < 0.1 && p.limp[k] <= 0 && Math.hypot(p.x[k] - p.x[Math.max(0, k - 5)], p.z[k] - p.z[Math.max(0, k - 5)]) < 0.1);
    if (secs(gnome.long) > 18) give('gnome', i, secs(gnome.long), scale(secs(gnome.long), 15, 70), scene(gnome.mid, [i]));
    const shown = K >= 0 ? emotes.filter((k) => gap(k, K) < 16 && he.status[k] === 'up') : [];
    // Dancing is best, anything else said to him will do.
    const bold = shown.find((k) => p.emote[k] === Emote.dance) ?? shown[0];
    // A ghost risks nothing by it, but nobody alive has seen it yet.
    const dead = bold !== undefined && p.status[bold] === 'ghost';
    if (bold) give('dancer', i, 1, (p.emote[bold] === Emote.dance ? 9 : 5) - (dead ? 2 : 0), scene(bold + 8, [i, K], 'part', dead), -1, p.emote[bold] === Emote.dance ? 'dance' : 'say');
    else if (emotes.length > 2) give('dancer', i, emotes.length, scale(emotes.length, 1, 9), scene(emotes.at(-1)! + 8, [i], 'part', p.status[emotes.at(-1)!] === 'ghost'));
    const snares = starts((k) => p.snared[k] > 0);
    if (snares.length) give('snare', i, snares.length, 4.5 + snares.length * 1.5, best(i, ['snare']) ?? scene(snares[0], [i]));
    const boar = best(i, ['boar']);
    if (boar) give('boar', i, 1, 8.5, boar);
    const hooks = t.hooks.filter((h) => h.hit === i && h.k >= since);
    if (hooks.length) give('hooked', i, hooks.length, 4 + hooks.length * 1.8, best(i, ['hook']) ?? scene(hooks[0].k, [i, K]));

    // The end
    await pause?.();
    const died = starts((k) => p.status[k] === 'ghost');
    const rose = starts((k) => awake(k) && p.status[k - 1] === 'ghost');
    if (rose.length && died.length) give('back', i, Math.max(1, secs(rose[0] - died[0])), 6.5, best(i, ['risen']) ?? scene(rose[0] + 5, [i]));
    const last = t.over;
    if (last > 0) {
      const off = (k: number) => Math.hypot(p.x[k] - BOAT.x, p.z[k] - BOAT.z);
      let j = end - 1;
      while (j > 0 && off(j) < 9) j--;
      if (p.status[last] === 'escaped') {
        const early = secs(end - j);
        const first = others.every((o) => t.people[o].status[last] !== 'escaped' || (() => { let m = end - 1; while (m > 0 && Math.hypot(t.people[o].x[m] - BOAT.x, t.people[o].z[m] - BOAT.z) < 9) m--; return m >= j; })());
        if (early < 9) give('late', i, Math.max(1, early), 9 - early * 0.55, best(i, ['last']) ?? scene(j, [i]));
        else if (early > 25 && first) give('packed', i, early, scale(early, 15, 70) * 0.7, scene(j + looks(6), [i]));
        const gone = t.people.filter((q) => q.status[last] === 'escaped').length;
        if (loyal && gone === 1 && t.people.filter((q) => q.role === 'survivor').length > 2) give('solo', i, 1, 7.5, sails('away', [i]));
      } else if (loyal && t.people.some((q) => q.status[last] === 'escaped')) {
        const d = off(end - 1);
        if (d < 35 && p.status[end - 1] !== 'ghost') give('close', i, Math.max(1, Math.round(d - 3)), 9 - d * 0.12, sails('left', [i, t.people.findIndex((q) => q.status[last] === 'escaped')]));
      }
      if (p.status[end - 1] === 'ghost' && died.length && secs(end - died.at(-1)!) > 60) give('ghost', i, secs(died.at(-1)!), scale(secs(end - died.at(-1)!), 40, 260) * 0.5, best(i, ['down']) ?? scene(died[0] - 30, [i]));
    }
  } catch (e) { failed(`awards, ${i}`, e); }
  return found.filter((c) => c.film.from > 0 && c.film.to > c.film.from);
}

/** The best few: the killer first, so that everybody knows who it was, then rare ones, different people, whoever has not been on for longest, never the same words as last time. */
export function pickAwards(found: Candidate[], people: { name: string; bot: boolean }[], night: Night, count: number, shown: number[] = [], seen?: Award['film'], killer = -1): Award[] {
  const chosen: Candidate[] = [];
  const old = night.titles.slice(-count);
  const open = (c: Candidate) => !old.includes(c.title) && !chosen.some((o) => o.title === c.title || o.who === c.who);
  // Nobody wants to see the same scene twice, nor again what the reveal has just shown.
  const fresh = (c: Candidate) => [seen, ...chosen.map((o) => o.film)].every((f) => !f || f.from >= c.film.to || c.film.from >= f.to);
  /** Others who could be told the same. */
  const same = (c: Candidate) => found.filter((o) => o.title === c.title && o.who !== c.who);
  // It belongs to whoever did it most.
  const outdone = (c: Candidate) => same(c).some((o) => o.score > c.score || (o.score === c.score && o.n > c.n));
  const crew = people.length - (killer < 0 ? 0 : 1);
  // But rather that than leave somebody out.
  const from = (list: Candidate[]) => { const left = list.filter(open); const news = left.filter(fresh); const some = news.length ? news : left; const most = some.filter((c) => !outdone(c)); return most.length ? most : some; };
  const worth = (c: Candidate) => Math.min(c.score, 10) - (COMMON[c.title] ?? 0) * 3.5 - (night.titles.slice(-12).includes(c.title) ? 2.5 : 0)
    + (people[c.who].bot ? 0 : 2.2) + (c.to >= 0 && !people[c.to].bot ? 0.6 : 0) - (shown.includes(c.who) ? 4 : 0) - (DULL.has(c.title) ? 9 : 0)
    // What all of them did says nothing about one.
    - (crew > 1 && new Set(same(c).map((o) => o.who)).size >= crew - 1 ? 4 : 0);
  const best = (list: Candidate[]) => list.reduce<Candidate | undefined>((a, b) => (a && worth(a) >= worth(b) ? a : b), undefined);
  // Whoever was not on last time is on now, people before computers, and whoever has the least to choose from chooses first.
  const ago = (i: number) => { const n = night.people.findLastIndex((names) => names.includes(people[i].name)); return n < 0 ? 99 : night.people.length - n; };
  const missed = people.map((_, i) => i).filter((i) => night.people.length && !shown.includes(i) && ago(i) > 1);
  const his = found.filter((c) => c.who === killer);
  const first = best(from(his)) ?? best(his);
  if (first) chosen.push(first);
  while (chosen.length < count) {
    const next = missed.map((i) => ({ i, list: from(found.filter((c) => c.who === i)) })).filter((o) => o.list.length)
      .sort((a, b) => +people[a.i].bot - +people[b.i].bot || ago(b.i) - ago(a.i) || a.list.length - b.list.length)[0];
    const one = best(next?.list ?? from(found));
    if (!one) break;
    chosen.push(one);
  }
  // The strongest one last.
  return chosen.sort((a, b) => +(b === first) - +(a === first) || a.score - b.score).map(({ score: _, ...a }) => a);
}

const TELLING: Act['what'][] = ['told', 'taken', 'stole', 'stopped', 'left'];
/** Who sold whom, if anybody. */
export function revealOf(t: Track, all: Moment[], acts: readonly Act[]): Show['reveal'] {
  const by = t.people.findIndex((p) => p.role === 'traitor');
  if (by < 0) return undefined;
  // Whoever has come since then neither did it nor was sold.
  const there = (i: number, at: number) => at >= t.time(t.people[i].since);
  const act = saleOf(acts.filter((a) => there(by, a.at) && there(a.to, a.at)), by) ?? TELLING.map((what) => acts.find((a) => a.what === what && a.by === by && there(by, a.at))).find(Boolean);
  const to = act && act.to !== by && there(act.to, act.at) ? act.to : -1;
  // A fall on its own says nothing about the tip. Show the encounter, even if the friend got away.
  const encounter = (o: Moment) => o.who[0] === to && o.who[1] === t.killer && o.at > act!.at && o.at < act!.at + 90;
  const deed = to < 0 ? undefined : act?.what === 'left' ? all.find((o) => o.kind === 'left' && o.who[0] === to)
    : all.find((o) => o.kind === 'down' && encounter(o)) ?? all.find((o) => encounter(o) && ['hit', 'dodge', 'escape', 'hook'].includes(o.kind));
  const m = deed
    ?? all.find((o) => (o.kind === 'theft' || o.kind === 'unmasked') && o.who[0] === by)
    ?? all.filter((o) => o.who.includes(by) && o.kind !== 'away').sort((a, b) => b.score - a.score)[0]
    ?? all.at(-1);
  if (!m) return undefined;
  return { by, to, what: act?.what ?? 'signed', ...(act?.why && { why: act.why }), film: { kind: m.kind, at: m.at, from: m.from, to: m.to, who: m.who } };
}
