/**
 * What is true after every tick of every match, whatever people do. Read out of the rules, so that a new rule that breaks an old
 * one is caught without anybody having thought of the case. `test/monkeys.ts` plays the matches.
 */
import { isAsked } from '../src/sim/deal';
import { EDGE, HIDING_SPOTS, LOCKS, dist, landHeight, pushOut } from '../src/sim/island';
import { GONE, IN_BOAT, ON_GROUND, SAIL_TIME, TICK, isFood, isPart, type Game, type Player } from '../src/sim/game';
import { FUSE, PERSON, Pose } from '../src/sim/move';
import { reachable } from '../src/sim/powder';
import { stranded } from '../src/sim/stranded';
import { inCage } from '../src/sim/vaulthouse';
import { gettable } from './storm';

const LIMP = 8;

export class Truths {
  /** What was broken, and when first. */
  readonly broken = new Map<string, string[]>();
  private long = new Map<string, number>();
  private kinds = '';
  private whole = 0;
  private engine = 0;
  private after = 0;

  constructor(private name: string) {}

  say(what: string, game: Game): void {
    const list = this.broken.get(what) ?? [];
    this.broken.set(what, list);
    if (list.length < 5) list.push(`${this.name} at ${game.world.time.toFixed(2)}`);
  }

  /** Somebody else goes on with it, who did not know all of it. */
  another(): void {
    this.kinds = '';
    this.name += ', guessed';
  }

  check(game: Game): void {
    const w = game.world;
    const playing = w.phase === 'play';
    const must = (ok: boolean, what: string) => { if (!ok) this.say(what, game); };
    /** May be so for a while, but not for longer than this. */
    const passes = (key: string, on: boolean, most: number, what: string) => {
      const t = on ? (this.long.get(key) ?? 0) + TICK : 0;
      this.long.set(key, t);
      if (t > most && t - TICK <= most) this.say(`${what} for ${most} s`, game);
    };
    const bodies = (game.physics as unknown as { items: { isEnabled(): boolean }[] }).items;

    // --- Things: each is in one place, and none is ever made or lost ---
    const kinds = w.items.map((i) => `${i.kind}${i.fake}`).join();
    if (this.kinds && kinds !== this.kinds) this.say('the things of the match are others than before', game);
    this.kinds = kinds;
    w.items.forEach((i, n) => {
      const holder = w.players[i.holder];
      const what = i.kind;
      must(i.id === n, 'a thing has the wrong number');
      must([i.x, i.y, i.z, i.hot, i.lost, i.stuck, ...i.q].every(Number.isFinite), `${what}: not a number`);
      must(!!holder || [ON_GROUND, IN_BOAT, GONE].includes(i.holder), `${what}: held by nobody there is`);
      must(!holder || holder.carry === n, `${what}: its holder does not know`);
      must(i.holder !== IN_BOAT || isPart(i), `${what} built into the boat`);
      must(i.holder !== GONE || !(isPart(i) || what === 'totem' || what === 'musket'), `${what} is gone for good`);
      must(!isPart(i) || i.stuck <= 0 || i.holder === ON_GROUND, `${what}: still fast, and yet taken`);
      const lies = i.holder === ON_GROUND && i.lost <= 0;
      must(i.lost <= 0 || i.holder === ON_GROUND, `${what}: lost at sea and yet somewhere`);
      must(!lies || bodies[n].isEnabled(), `${what}: lies there without a body`);
      passes(`lost${n}`, i.lost > 0, 6.1, `${what} lost at sea`);
      passes(`hot${n}`, i.hot > 0 && lies, 5, `${what} dangerous`);
      passes(`deep${n}`, lies && i.y < landHeight(i.x, i.z) - 0.6, 1, `${what} under the ground`);
      // What everybody needs is where somebody can get at it. Not asked all the time: it takes a while to find out.
      if (!isPart(i) && what !== 'totem' && what !== 'musket') return;
      const at = `${i.x.toFixed(1)}/${i.y.toFixed(1)}/${i.z.toFixed(1)}`;
      const still = this.where.get(n)?.at === at && lies ? this.where.get(n)!.t + TICK : 0;
      this.where.set(n, { at, t: still });
      if (still > 25 && still - TICK <= 25 && !LOCKS.some((l) => inCage(l, i)) && (stranded(i, 2.1) || (!reachable(i) && landHeight(i.x, i.z) > -1 && !gettable(w.players[0], i)))) this.say(`${what} lies where nobody gets to it`, game);
    });
    const real = w.items.filter((i) => isFood(i) && !i.fake && i.holder === GONE).length;
    must(w.players.reduce((n, p) => n + p.food, 0) <= real, 'more food in pockets than was picked up');
    must(w.players.reduce((n, p) => n + p.powder, 0) <= w.items.filter((i) => i.kind === 'powder' && i.holder === GONE).length, 'more powder in pockets than was picked up');
    w.kegs?.forEach((k) => {
      const o = w.props[k.prop];
      must(o?.kind === 'powderkeg', 'a keg is no keg');
      must(!k.gone || o.y < -50, 'a keg went off and still stands there');
      must(!k.gone || !w.players.some((p) => p.grip === k.prop), 'a keg that is gone is in somebody\'s arms');
      passes(`burns${k.prop}`, k.lit > 0 && !k.gone, w.twist?.name === 'chaos' ? 4.7 : 3.2, 'a keg burns'); // Out of the sky with 4.1 s to burn.
    });
    w.props.forEach((o) => must([o.x, o.y, o.z, ...o.q].every(Number.isFinite), 'a loose thing is nowhere'));

    // --- People: one thing at a time ---
    const killers = w.players.filter((p) => p.role === 'killer');
    must(killers.length === 1, 'not one killer');
    must(w.players.filter((p) => p.role === 'traitor').length < 2, 'two traitors');
    for (const p of w.players) this.person(p, game, must, passes);

    // --- The match: it gets on, and ends ---
    must(w.engine >= 0 && w.engine <= 1 && w.sailing >= 0 && w.belly >= 0 && w.belly <= 100, 'a number of the match is out of bounds');
    const fitted = game.parts.every((i) => i.holder === IN_BOAT);
    must(!playing || w.sailing <= 0 || fitted, 'the boat leaves without a part');
    must(!playing || w.sailing <= 0 || w.engine >= 1, 'the boat leaves without the engine');
    must(!playing || w.players.some((p) => p.role === 'survivor' && p.status === 'up'), 'it goes on with nobody left');
    // Alone it takes 20 s until it starts, 55 to warm up, then the wait for the others, and a minute for the first one aboard.
    // Whoever stops the engine starts that anew.
    this.whole = playing && fitted && w.engine >= this.engine ? this.whole + TICK : 0;
    this.engine = w.engine;
    const most = 20 + 55 + SAIL_TIME + w.players.length * 4 + 61;
    if (this.whole > most && this.whole - TICK <= most) this.say('a whole boat never leaves', game);
    const t = w.twist;
    if (t?.name === 'rowboat') passes('row', !!t.floats && !t.left, 41, 'the rowboat waits');
    if (t?.name === 'beast') for (const [mode, sec] of [['stir', 7.5], ['rise', 2], ['look', 4], ['paw', 1.3], ['run', 3], ['daze', 2.2], ['walk', 6], ['eat', 10.5]] as const) passes(`boar ${mode}`, playing && t.mode === mode, sec, `the boar does the same: ${mode}`);

    // --- And at the end everything comes to rest ---
    this.after = w.phase === 'over' ? this.after + TICK : 0;
    if (this.after <= 0) return;
    if (this.after <= TICK * 1.5) this.last = w.players.map((p) => p.status + p.role).join();
    must(this.last === w.players.map((p) => p.status + p.role).join(), 'somebody becomes another after the end');
    if (this.after > 6 && this.after - TICK <= 6) for (const p of w.players) for (const k of ['limp', 'hold', 'grip', 'heldBy', 'under', 'deal', 'fuse'] as const) must(k === 'grip' || k === 'heldBy' ? p[k] < 0 : p[k] <= 0, `after the end, ${p.role === 'killer' ? 'killer' : 'crew'}: ${k}`);
  }
  private where = new Map<number, { at: string; t: number }>();
  private last = '';

  private person(p: Player, game: Game, must: (ok: boolean, what: string) => void, passes: (key: string, on: boolean, most: number, what: string) => void): void {
    const w = game.world;
    const playing = w.phase === 'play';
    const who = `${p.role === 'killer' ? 'killer' : 'crew'} ${p.status}`;
    const { id } = p;
    must([p.x, p.y, p.z, p.vx, p.vy, p.vz, p.yaw, p.aim, p.speed, p.stamina, p.stun, p.limp, p.hold, p.hp, ...p.q].every(Number.isFinite), `${who}: not a number`);
    // The hands: one thing.
    must(p.carry < 0 || w.items[p.carry]?.holder === id, `${who}: carries what is not theirs`);
    must(p.carry < 0 || p.grip < 0, `${who}: carries and holds`);
    must(p.carry < 0 || p.status === 'up' || !playing, `${who}: carries`);
    must(p.carry < 0 || p.hiding < 0, `${who}: carries and hides`);
    must(p.carry < 0 || p.limp <= 0, `${who}: carries while tumbling`);
    must(p.role !== 'killer' || !isPart(w.items[p.carry] ?? { kind: 'cake' }), 'the killer carries a part');
    must(p.grip < 0 || p.status === 'up' || !playing, `${who}: holds on to something`);
    must(p.grip < 0 || p.grip >= PERSON || !w.players.some((q) => q !== p && q.grip === p.grip), 'two hold the same thing');
    must(p.fuse === 0 || p.fuse <= FUSE, `${who}: fuse`);
    must(p.fuse <= 0 || w.items[p.carry]?.kind === 'musket', `${who}: a burning fuse and no gun`);
    // Holding and being held is one thing seen from two sides. Whoever lets go first is a tick ahead.
    const held = w.players[p.grip - PERSON];
    passes(`holds${id}`, !!held && held.heldBy !== id, 0.04, `${who}: holds somebody who does not know`);
    passes(`held${id}`, p.heldBy >= 0 && w.players[p.heldBy].grip !== PERSON + id, 0.04, `${who}: held by nobody`);
    must(p.heldBy < 0 || p.role !== 'killer', 'the killer is carried about');
    // Hiding is all one does there.
    if (p.hiding >= 0) {
      const s = HIDING_SPOTS[p.hiding];
      must(p.status === 'up', `${who}: hides`);
      must(p.role !== 'killer', 'the killer hides');
      must(p.grip < 0 && p.heldBy < 0 && p.limp <= 0 && p.windup <= 0 && p.fuse <= 0, `${who}: hides and does something else`);
      must(dist(p, s) < 0.05, `${who}: hides, and is not there`);
      must(!w.players.some((q) => q !== p && q.hiding === p.hiding), 'two in one hiding place');
    }
    // Alive, down, dead or away.
    if (p.role === 'killer') must(p.status === 'up' && p.hp === 3, 'something befell the killer');
    else if (p.status === 'up') must(p.hp >= 1 && p.hp <= 3, `${who}: ${p.hp} hearts`);
    else if (p.status === 'down') must(p.hp === 0 && p.bleed > -TICK && p.bleed <= 40, `${who}: ${p.hp} hearts`);
    else if (p.status === 'ghost') must(p.powder === 0 && p.heldBy < 0 || !playing, `${who}: still has something of the living`);
    must(p.status !== 'escaped' || !playing || (w.twist?.name === 'rowboat' && w.twist.rower === id), 'away before the boat was');
    must(p.food >= 0 && p.food <= 3 && p.powder >= 0 && p.powder <= 1 && p.stamina >= 0 && p.stamina <= 100 && p.mark >= 0 && p.mark <= 4, `${who}: a pocket or a breath out of bounds`);
    must(p.role !== 'killer' || p.deal === 0, 'the totem bargains with the killer');
    must(!isAsked(p.deal) || (p.role === 'survivor' && p.dealTime <= 10), `${who}: asked twice`);
    must(p.role !== 'survivor' || p.deal === 0 || isAsked(p.deal), 'a loyal one owes the totem something');
    // Every state ends.
    passes(`limp${id}`, p.limp > 0, LIMP, `${who}: on the floor`);
    passes(`stun${id}`, p.stun > 0 && p.under <= 0, 9, `${who}: stunned`);
    passes(`snare${id}`, p.snared > 0, w.nooses ? 12.1 : 3.1, `${who}: in a snare`);
    passes(`arm${id}`, p.windup > 0, 0.7, `${who}: arm raised`);
    passes(`climb${id}`, p.pose === Pose.climb && p.hiding < 0 && p.status === 'up', 3.2, `${who}: climbs`); // Up a tree one keeps that pose.
    passes(`dive${id}`, p.pose === Pose.dive && p.status === 'up', 5, `${who}: dives`);
    passes(`under${id}`, p.under > 0, 6.1, `${who}: under the ground, taken`); // 5.5 s, and the totem chews on him for half a second more.
    passes(`mask${id}`, (p.guise ?? -1) >= 0 && p.guise! < 90, 15, `${who}: wears a face`);
    passes(`asked${id}`, isAsked(p.deal), 10.1, `${who}: asked`);
    passes(`down${id}`, p.status === 'down', 81, `${who}: bleeds`);
    passes(`hold${id}`, p.hold > 0 && p.status !== 'up', 0.04, `${who}: works on something`);
    // On the island, and not inside of it.
    if (p.status === 'ghost' || p.status === 'escaped') return;
    must(Math.abs(p.x) < EDGE + 60 && Math.abs(p.z) < EDGE + 60 && p.y > -30 && p.y < 90, `${who}: off the island`);
    passes(`deep${id}`, p.under <= 0 && p.y < landHeight(p.x, p.z) - 0.6, 1, `${who}: under the ground`);
    const free = p.limp <= 0 && p.hiding < 0 && p.heldBy < 0 && p.under <= 0 && p.pose !== Pose.climb;
    passes(`in${id}`, free && !!pushOut({ x: p.x, y: p.y + 0.01, z: p.z }, 0.1, 0.5, p.grip), 2, `${who}: inside something`);
  }
}
