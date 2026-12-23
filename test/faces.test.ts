import { describe, expect, it } from 'vitest';
import { Feeling, LOOKS_OF, bold } from '../src/render/faces';
import { moodOf } from '../src/render/motion';
import type { Player, World } from '../src/sim/game';
import { meadow, started } from './play';

/** Plays a match by hand and returns everything every face did, second by second. */
function faces(change: (w: World, second: number) => void): string[] {
  const game = started(5);
  const { world } = game;
  const all = world.players.map((p) => new Feeling(p.role === 'killer'));
  const seen: string[] = [];
  const here = meadow();
  for (let f = 0; f < 60 * 14; f++) {
    script(world, f / 60, here);
    change(world, f / 60);
    world.players.forEach((p, i) => {
      const look = all[i].update(p, moodOf(world, p, f > 600 && f < 700), 1 / 60, f / 60);
      if (f % 6 === 0) seen.push(`${i} ${all[i].name} ${Object.values(look).map((v) => v.toFixed(3)).join(' ')}`);
    });
  }
  return seen;
}

/** Everybody stands together on open ground; then a bit of everything happens to them. */
function script(world: World, t: number, { x: cx, z: cz }: { x: number; z: number }): void {
  const hunter = world.players.find((p) => p.role === 'killer')!;
  const crew = world.players.filter((p) => p !== hunter);
  crew.forEach((p, i) => Object.assign(p, { x: cx + i * 0.8, z: cz, vx: 0, vz: 0, grounded: true, limp: 0, carry: -1, emote: 0, status: 'up', hp: 3 }));
  Object.assign(hunter, { x: cx + (t > 2 && t < 5 ? 6 : 60), z: cz + 1, stun: t > 4 && t < 5 ? 1 : 0 });
  for (const [i, p] of crew.entries()) {
    if (t > 6 + i * 0.2) p.hp = 2;
    if (t > 8 && t < 9.5) p.carry = i % world.items.length;
    if (t > 11 && t < 12) p.emote = 1 + i;
  }
  if (t > 12.5 && t < 13.2) crew[1].status = 'down';
}

describe('faces', () => {
  it('show the same whoever the traitor is', () => {
    const give = (n: number) => (w: World) => w.players.filter((p) => p.role !== 'killer').forEach((p, i) => (p.role = i === n ? 'traitor' : 'survivor'));
    const plain = faces(give(-1));
    for (let n = 0; n < 4; n++) expect(faces(give(n))).toEqual(plain);
    // And something did show.
    expect(new Set(plain.map((l) => l.split(' ')[1])).size).toBeGreaterThan(5);
  });

  it('show the same whatever only the host or one player knows', () => {
    const plain = faces(() => undefined);
    // A guest's own copy has none of this, or a made-up number.
    const hidden = faces((w, t) => {
      w.belly = 50 + 50 * Math.sin(t);
      w.hunger = t * 3;
      for (const p of w.players) Object.assign(p, { stamina: 50 + 50 * Math.sin(t * 5), tired: t % 2 > 1, bleed: t % 3, trick: t });
      for (const i of w.items) i.fake = !i.fake;
    });
    expect(hidden).toEqual(plain);
  });

  it('go back to the drawing when nothing happens', () => {
    const p = { id: 1, role: 'survivor', status: 'up', hp: 3, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grounded: true, pose: 0, limp: 0, carry: -1, grip: -1, heldBy: -1, emote: 0, stun: 0, windup: 0, snared: 0 } as unknown as Player;
    const f = new Feeling(false);
    const go = (secs: number) => { for (let i = 0; i < secs * 60; i++) f.update(p, { scared: 0 }, 1 / 60, i / 60); };
    go(1);
    expect(f.resting).toBe(true);
    p.hp = 2;
    go(0.2);
    expect(f.name).toBe('pain');
    expect(f.now.lid).toBeGreaterThan(0.8);
    go(0.6);
    expect(f.name).toBe('scream');
    // Open, and higher than wide.
    expect(f.now.up + f.now.down).toBeGreaterThan(0.3);
    expect(f.now.up + f.now.down).toBeGreaterThan(f.now.mouth);
    go(5);
    expect(f.resting).toBe(true);
  });

  it('are larger from further off, and never more than a face can do', () => {
    for (const look of Object.values(LOOKS_OF)) {
      expect(bold(look, 2)).toEqual(look);
      const far = bold(look, 8);
      expect(far.mouth).toBeGreaterThanOrEqual(look.mouth);
      expect(far.up + far.down).toBeGreaterThanOrEqual(look.up + look.down);
      expect(far.lid).toBeLessThanOrEqual(1);
      expect(far.down).toBeLessThan(0.7);
      expect(bold(look, 99)).toEqual(far);
    }
    expect(bold(LOOKS_OF.calm, 8)).toEqual(LOOKS_OF.calm);
    expect(bold(LOOKS_OF.scream, 8).down).toBeGreaterThan(LOOKS_OF.scream.down * 1.4);
  });
});
