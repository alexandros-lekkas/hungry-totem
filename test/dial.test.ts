/** The dial over the killer: how long he is still out, and why a blow did nothing. Played by the real rules. */
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import './measure';
import { GONE, TICK, isFood, type Game, type Player } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import type { Input } from '../src/sim/move';
import { meadow, moveTo, playUntil, run, started } from './play';

const { Effects } = await import('../src/render/effects');
const { Shape } = await import('../src/render/particles');

beforeAll(() => physicsReady);

function field(far: number, own = false) {
  const game = started(3, 1);
  const him = game.killer!;
  const [me, other] = game.world.players.filter((p) => p !== him);
  const at = meadow();
  for (const p of game.world.players) if (p !== me && p !== him) moveTo(p, at.x - 80, at.z);
  game.world.items.filter((i) => isFood(i) && !i.fake).forEach((i) => { game.physics.takeItem(i.id); i.holder = GONE; });
  game.world.killerWait = 99;
  moveTo(me, at.x, at.z);
  game.powder.lay();
  Object.assign(me, { aim: 0, yaw: 0 });
  moveTo(him, at.x, at.z + far);
  const effects = new Effects();
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(at.x, me.y + 2, at.z - 3);
  const [people, items, props] = [game.world.players, game.world.items, game.world.props].map((l) => l.map(() => ({ root: new THREE.Group(), first: false, handAt: new THREE.Vector3(), steps: 0, cycle: 0 })));
  effects.begin(game.world, { people, items: items.map((i) => i.root), props: props.map((i) => i.root), boat: new THREE.Group(), camera, lights: [] });
  const seen: string[] = [];
  const pin = effects.dots.pin.bind(effects.dots);
  let now = '';
  let share = 0;
  effects.dots.pin = (l, x, y, z, scale, alpha, angle = 0, ...rest) => {
    if (l.shape === Shape.dial) [now, share] = [l.spin ? 'firm' : 'out', angle];
    pin(l, x, y, z, scale, alpha, angle, ...rest);
  };
  let time = 0;
  /** Plays on, and draws every step as main.ts does. */
  const play = (seconds: number, mine: Partial<Input> = {}) => {
    for (let t = 0; t < seconds; t += TICK) {
      run(game, TICK, (id) => (id === me.id ? mine : {}));
      for (const e of game.events.splice(0)) effects.event(e, game.world);
      now = '';
      effects.update(game.world, own ? him.id : me.id, TICK, (time += TICK), 0);
      if (now !== seen.at(-1)) seen.push(now);
    }
  };
  return { game, me, him, other, at, play, seen, now: () => now, share: () => share };
}
type Field = ReturnType<typeof field>;
/** Down by the rules, and up again. */
const fell = (f: Field) => {
  (f.game as unknown as { floor: (p: Player, s: number, x: number, y: number, z: number) => void }).floor(f.him, 1.5, 0, 0, 0);
  f.play(0.1);
  playUntil(() => f.him.limp <= 0, () => f.play(TICK));
  f.play(0.2);
};
const back = (f: Field, far: number) => { moveTo(f.him, f.at.x, f.at.z + far); moveTo(f.me, f.at.x, f.at.z); };
const gun = (g: Game, me: Player) => {
  const i = g.world.items.find((o) => o.kind === 'musket')!;
  g.physics.takeItem(i.id);
  Object.assign(i, { holder: me.id, loaded: true });
  me.carry = i.id;
};

describe('the dial over the killer', () => {
  it('runs empty while he is out, is empty when he is back, and says nothing more', () => {
    const f = field(6);
    f.play(0.2);
    expect(f.now()).toBe('');
    (f.game as unknown as { floor: (...a: unknown[]) => void }).floor(f.him, 2, 0, 0, 0);
    f.play(TICK);
    expect([f.now(), f.share() > 0.95]).toEqual(['out', true]);
    f.play(1);
    expect(Math.abs(f.share() - f.him.limp / 2)).toBeLessThan(0.1);
    playUntil(() => f.him.limp <= 0.1, () => f.play(TICK));
    expect(f.share()).toBeLessThan(0.1);
    f.play(0.5);
    expect(f.now()).toBe('');
  });

  it.each<[string, number, (f: Field) => void]>([
    ['a coconut', 5, (f) => { f.me.food = 1; f.play(TICK, { feed: true }); }],
    ['a ball', 6, (f) => { gun(f.game, f.me); f.play(TICK, { act: true }); }],
    ['a fist', 1.1, (f) => f.play(TICK, { act: true })],
    ['a dive', 1, (f) => { f.me.vz = 7; (f.game as unknown as { tackle(p: Player): void }).tackle(f.me); f.play(TICK); }],
    ['a keg', 4, (f) => {
      const { game, at } = f;
      const [n, x, y, z] = [game.world.kegs![0].prop, at.x + 3, f.him.y + 0.4, at.z + 4];
      const spots = game.world.props.map((o, k) => ({ ...o, ...(k === n && { x, y, z }) }));
      const bodies = game.physics.where();
      bodies[n] = [1, x, y, z, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0];
      game.physics.put(spots, game.world.items, bodies);
      Object.assign(game.world.props[n], { x, y, z });
      game.powder.light(0, f.me.id, 0.1);
      f.play(0.2);
    }],
  ])('shows why when %s does nothing, until something would again', (_, far, hit) => {
    const f = field(far);
    fell(f);
    expect(f.now()).toBe('');
    back(f, far);
    hit(f);
    f.play(1);
    expect(f.him.limp).toBe(0);
    expect(f.seen.at(-1)).toBe('firm');
    const until = f.share();
    expect(until).toBeGreaterThan(0.3);
    f.play(1);
    expect(f.share()).toBeLessThan(until - 0.15);
    f.play(3.2);
    expect(f.now()).toBe('');
    // And it is true: now it does.
    (f.game as unknown as { bonk: (...a: unknown[]) => void }).bonk(f.him, 0, 5, 1.5);
    expect(f.him.limp).toBeGreaterThan(1);
  });

  it('is not there for a blow that does put him down, nor for himself', () => {
    const f = field(5);
    f.me.food = 1;
    f.play(TICK, { feed: true });
    f.play(1);
    expect(f.seen).toContain('out');
    expect(f.seen).not.toContain('firm');
    const his = field(5, true);
    fell(his);
    back(his, 5);
    his.me.food = 1;
    his.play(TICK, { feed: true });
    his.play(1);
    expect(his.seen).not.toContain('firm');
  });

  it('does not give him away in a borrowed face', () => {
    const f = field(1.1);
    f.game.world.killerLook = 'clown';
    fell(f);
    back(f, 1.1);
    f.him.guise = f.other.id;
    f.play(TICK, { act: true });
    f.play(0.5);
    expect(f.seen).not.toContain('firm');
  });
});
