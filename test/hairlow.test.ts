/** On low nobody's hair costs anything: no lock among the bones, and hats sit as they do elsewhere. (Low chosen while playing: hairchoice.test.ts.) */
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Player } from '../src/sim/game';
import './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
vi.mock('../src/render/quality', async (real) => ({ ...await real<object>(), LEVEL: 'low', PLAIN: true }));
sameLuck();
type Inside = { bones: THREE.Bone[]; mesh: THREE.SkinnedMesh; root: THREE.Object3D };
const { Person, bodiesReady, makeBody } = await import('../src/render/person');
const make = async (key: string) => {
  const body = makeBody(key);
  for (let i = 0; !bodiesReady(); i++) if (i > 500) throw new Error('no body'); else await new Promise((r) => setTimeout(r, 20));
  const killer = Number.isNaN(Number(key));
  const p = { id: 0, role: killer ? 'killer' : 'survivor', look: Number(key) || 0, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, stamina: 100, tired: false,
    grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: false } as unknown as Player;
  const person = new Person(body, killer);
  return { body, p, person, inside: person as unknown as Inside };
};
const { makeGarland } = await import('../src/render/flowers');
const { hang } = await import('../src/render/locks');
const highest = (g: THREE.BufferGeometry) => { let most = 0; const { array } = g.getAttribute('skinIndex'); for (const b of array) most = Math.max(most, b); return most; };

describe('hair on low', () => {
  it('is in one piece with the head on a page that began on low', async () => {
    for (const key of ['2', '5', '6', 'hermit']) {
      const { body, p, person, inside } = await make(key);
      for (let f = 0; f < 20; f++) { p.z += 0.1; person.update(p, 1 / 60, f / 60); }
      expect(inside.mesh.skeleton.bones.length, key).toBe(24);
      expect(inside.root.children.filter((c) => (c as THREE.Bone).isBone).length, key).toBe(24);
      expect(highest(body.geometry), key).toBeLessThan(24);
      expect((person as unknown as { hair?: object }).hair, key).toBeUndefined();
    }
  });

  it('and flowers sit there as they do elsewhere', async () => {
    for (const key of ['0', '5', '6', '7']) {
      const { body: { geometry: g } } = await make(key);
      const list = (name: string) => g.getAttribute(name).array.slice();
      const m = { position: list('position'), color: list('color'), skinIndex: list('skinIndex'), skinWeight: list('skinWeight') } as unknown as Parameters<typeof hang>[1];
      hang(key, m);
      const loose = new THREE.BufferGeometry().setAttribute('position', g.getAttribute('position')).setAttribute('skinIndex', new THREE.BufferAttribute(m.skinIndex!, 4)).setAttribute('skinWeight', new THREE.BufferAttribute(m.skinWeight!, 4));
      expect(highest(loose), key).toBeGreaterThanOrEqual(24);
      const [a, b] = [g, loose].map((q) => makeGarland(q, 0.85, new THREE.Vector3(0, 1.1, 0)).geometry.getAttribute('position').array as Float32Array);
      expect(a.length).toBe(b.length);
      expect(a.reduce((most, x, i) => Math.max(most, Math.abs(x - b[i])), 0), key).toBeLessThan(0.002);
    }
  });
});
