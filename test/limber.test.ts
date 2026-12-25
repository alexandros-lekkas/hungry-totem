/** Once the totem has laughed, the hands for a dance are made in small steps. When everybody then dances, nothing is left to make. */
import * as THREE from 'three';
import { beforeAll, expect, it, vi } from 'vitest';
import { Emote } from '../src/sim/emotes';
import type { KillerLook, Player } from '../src/sim/game';
import { bodies } from './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, makeBody, lookKey } = await import('../src/render/person');
const { Motion } = await import('../src/render/motion');
const { fetched } = await import('../src/render/signs');

beforeAll(async () => {
  for (const look of '01234567') makeBody(look);
  await bodies();
  await vi.waitFor(() => expect(fetched()).toBe(true));
  Motion.ground = (_x, _z, y) => y;
});

const stands = (who: string) => ({ id: 0, role: who.length > 1 ? 'killer' : 'survivor', look: who.length > 1 ? 0 : +who, status: 'up', x: 0, y: 2, z: -3, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, stamina: 100, tired: false, grounded: true,
  pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: false } as unknown as Player);

const crew = [...'01234567'].flatMap((who) => [[who, false], [who, true]] as [string, boolean][]);
it.each([...crew, ['fisherman', false], ['clown', false], ['hermit', false]] as [string, boolean][])('%s dances with what was made before, lantern %s', async (who, lantern) => {
  const p: Player = { ...stands(who), lantern };
  const person = new Person(makeBody(lookKey(p, (who.length > 1 ? who : 'fisherman') as KillerLook)), who.length > 1);
  const { mesh, root } = person as unknown as { mesh: THREE.SkinnedMesh; root: THREE.Group };
  const own = mesh.geometry;
  let time = 0;
  const picture = async () => { await Promise.resolve(); person.update(p, 1 / 30, (time += 1 / 30), { scared: 0 }); };
  for (let n = 0; n < 5; n++) await picture();
  let steps = 0;
  for (const _ of person.limber(p)) if (++steps > 5000) break;
  expect(steps).toBeGreaterThan(8);
  // Nobody sees anything of it yet.
  await picture();
  expect(mesh.geometry).toBe(own);
  const seen = () => root.children.filter((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && o !== mesh && o.visible && (o as THREE.SkinnedMesh).geometry.getAttribute('position').count < 9000).length;
  const before = seen();
  // Everything that is drawn from now on must be older than this.
  const last = new THREE.BufferGeometry().id;
  p.emote = Emote.dance;
  const late = new Set<number>();
  let spoke = false;
  for (let n = 0; n < 3.4 * 30; n++) {
    await picture();
    if (mesh.geometry !== own) spoke = true;
    root.traverse((o) => { const { id } = (o as THREE.Mesh).geometry ?? { id: 0 }; if (id > last) late.add(id); });
  }
  expect(spoke).toBe(true);
  expect(late.size).toBe(0);
  p.emote = 0;
  for (let n = 0; n < 30; n++) await picture();
  expect(mesh.geometry).toBe(own);
  expect(seen()).toBe(before);
});
