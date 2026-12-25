/** The boat leaves in two pictures, and within nine seconds. */
import * as THREE from 'three';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { BOAT, PIER_SIZE, alongPier, pierPoint } from '../src/sim/island';
import { OUTCOME } from '../src/sim/show';
import { moveTo, started } from './play';

vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
let press = (): void => undefined;
vi.stubGlobal('addEventListener', (what: string, f: () => void) => { if (what === 'pointerdown') press = f; });
afterAll(() => vi.unstubAllGlobals());

/** The end of a match: these sail, everybody else is on the island. */
async function leaves(n: number, aboard: number[], me = 1, [w, h] = [1280, 720]) {
  vi.stubGlobal('innerWidth', w);
  vi.stubGlobal('innerHeight', h);
  const { Finale } = await import('../src/render/finale');
  const { world } = started(n, 14);
  world.players.forEach((p, i) => {
    Object.assign(p, { role: i ? 'survivor' : 'killer', status: aboard.includes(i) ? 'escaped' : 'up', hiding: -1 });
    const at = aboard.includes(i) ? BOAT : pierPoint(4 + i, 0);
    moveTo(p, at.x, at.z);
  });
  world.engine = 1;
  const finale = new Finale();
  const boat = new THREE.Group();
  boat.rotation.order = 'YXZ';
  const camera = new THREE.PerspectiveCamera(60, w / h, 0.05, 300);
  const people = world.players.map(() => ({ root: new THREE.Group() })) as never;
  let t = 0;
  const go = (seconds: number, each?: (players: typeof world.players, t: number) => void) => {
    for (let i = 0; i < seconds * 30; i++) {
      t += 1 / 30;
      const seen = finale.step(world, me, camera, people, new THREE.Group(), 1 / 30);
      finale.float(boat, world, 1 / 30, t);
      finale.shoot(camera, t);
      camera.updateProjectionMatrix();
      each?.(seen.players, t);
    }
  };
  world.phase = 'play';
  finale.step(world, me, camera, people, new THREE.Group(), 1 / 30);
  world.phase = 'over';
  finale.held = true;
  return { finale, camera, boat, go, world };
}

describe('the boat leaves', () => {
  it.each([[1280, 720, 8], [390, 844, 8], [1280, 720, 4], [390, 844, 4]])('and shows everybody aboard, and how far behind the pier is, in %i by %i with %i', async (w, h, n) => {
    const aboard = Array.from({ length: n - 1 }, (_, i) => i + 1);
    const { finale, camera, go } = await leaves(n, aboard, 1, [w, h]);
    const outside: string[] = [];
    let [last, tore, most] = [camera.position.clone(), 0, 0];
    go(9, (players, t) => {
      // One picture from the pier out to sea: the camera never jumps.
      if (t > 0.1) most = Math.max(most, camera.position.distanceTo(last));
      last = camera.position.clone();
      if (finale.gone > 0) tore ||= t;
      if (finale.gone < 3) return;
      for (const p of players) {
        const seen = new THREE.Vector3(p.x, p.y + (p.role === 'killer' ? 2 : 1), p.z).project(camera);
        if (Math.abs(seen.x) > 1 || Math.abs(seen.y) > 1) outside.push(`${t.toFixed(1)}: ${p.id}`);
      }
    });
    expect(outside).toEqual([]);
    expect(most).toBeLessThan(0.45);
    expect(tore).toBeGreaterThan(0.8);
    expect(tore).toBeLessThan(2.6);
    expect(finale.out).toBeGreaterThan(14);
    expect(OUTCOME + finale.longer).toBeLessThanOrEqual(9);
  });

  it('says who won only once they are away, and at once when asked', async () => {
    const { finale, go } = await leaves(4, [1, 2, 3]);
    go(5.5);
    expect(finale.beat).toBe('leap');
    go(1);
    expect(finale.beat).toBe('title');
    const other = await leaves(4, [1, 2, 3]);
    other.go(1.5);
    // No show follows: the picture goes on.
    other.finale.release();
    expect(other.finale.beat).toBe('leap');
    press();
    expect(other.finale.beat).toBe('quiet');
  });

  it('leaves whoever stays running down the pier, too late', async () => {
    const { finale, go } = await leaves(4, [1]);
    let [tore, came] = [0, 0];
    go(6, (players, t) => {
      if (finale.gone > 0) tore ||= t;
      if (alongPier(players[2]).out > PIER_SIZE.length - 3) came ||= t;
    });
    expect(came).toBeGreaterThan(tore);
    expect(came).toBeLessThan(6);
  });

  it('shows the totem taking whoever still owes it, before the title', async () => {
    const { finale, camera, go, world } = await leaves(4, [1, 2]);
    Object.assign(world.players[3], { role: 'traitor', status: 'up' });
    moveTo(world.players[3], BOAT.x, BOAT.z);
    world.phase = 'play';
    go(1 / 30);
    world.phase = 'over';
    world.players[3].status = 'ghost';
    let [taken, unseen] = [0, 0];
    go(8, (players, t) => {
      const p = players[3];
      if (p.limp) {
        const seen = new THREE.Vector3(p.x, p.y + 0.6, p.z).project(camera);
        if (Math.abs(seen.x) > 1 || Math.abs(seen.y) > 1) unseen++;
        taken = t;
      }
      if (p.limp) expect(finale.beat).toBe('leap');
    });
    expect(taken).toBeGreaterThan(4);
    expect(unseen).toBe(0);
    expect(OUTCOME + finale.longer).toBeLessThanOrEqual(9);
  });
});
