/** A face that does not change is left alone, and nobody can see that it is. */
import * as THREE from 'three';
import { expect, test } from 'vitest';
import type { Body } from '../src/render/bodies';
import { Face } from '../src/render/faces';
import type { Player } from '../src/sim/game';
import { Emote } from '../src/sim/emotes';

/** How large a pixel is from one metre away, on a screen of 768 lines. */
const PIXEL = 0.0011;
const NECK = 1.3, EYES = 0.16;
/** A round head to put a face on. */
function head(): Body {
  const geometry = new THREE.SphereGeometry(0.16, 40, 30).translate(0, NECK + 0.13, 0);
  const n = geometry.getAttribute('position').count;
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => [0.7, 0.5, 0.4, 3.8][i % 4]), 4));
  return { key: '0', ready: true, geometry, outfit: { eyes: { x: 0.05, y: EYES, w: 0.02, h: 0.03, z: 0.14 } } } as unknown as Body;
}
type Inside = { own?: THREE.BufferGeometry; skin?: THREE.Mesh; made?: unknown; far: number; drawn: number };
/** Plays the same moments on a face that may rest and on one that never does. */
function play(what: (t: number) => { emote?: number; scared?: number; act?: 'win' | 'lose' }, away: (t: number) => number) {
  const faces = [0, 1].map(() => { const f = new Face(head(), new THREE.MeshBasicMaterial(), EYES, NECK, false); new THREE.Group().add(f.eyes); return f; });
  const inside = faces as unknown as Inside[];
  let off = 0, late = 0;
  const from = () => (inside[0].skin?.geometry.getAttribute('position') as THREE.BufferAttribute | undefined)?.version ?? 0;
  for (let i = 0; i < 600; i++) {
    const t = i / 60, { emote = 0, scared = 0, act } = what(t);
    if (i === 300) late = from();
    faces.forEach((f, n) => {
      Object.assign(inside[n], { far: away(t), drawn: 6 }, n ? { made: undefined } : {});
      f.update({ id: 1, status: 'up', hp: 3, carry: -1, grip: -1, heldBy: -1, vx: 0, vy: 0, vz: 0, grounded: true, limp: 0, stun: 0, emote } as unknown as Player, { scared, act }, 1 / 60, t, i % 200 < 8 ? 0.3 : 1, false, false);
    });
    const [a, b] = inside;
    expect(a.skin?.visible).toBe(b.skin?.visible);
    for (const part of ['own', 'skin'] as const) {
      const [p, q] = [a, b].map((x) => (part === 'own' ? x.own : x.skin?.visible ? x.skin.geometry : undefined)?.getAttribute('position').array);
      if (p && q) for (let k = 0; k < p.length; k++) off = Math.max(off, Math.abs(p[k] - q[k]));
    }
  }
  return { off, late: from() - late };
}

test('sitting by the fire, a face is worked out only for a blink', () => {
  const { off, late } = play(() => ({ emote: Emote.sit }), (t) => 6 + 0.2 * Math.sin(t));
  expect(off).toBeLessThan(PIXEL * 6 * 0.2);
  expect(late).toBeLessThan(60);
});

test('everything else a face does stays where it was, from near and from far', () => {
  for (const far of [1, 3, 8]) {
    const { off } = play((t) => (t < 3 ? { scared: 0.4 } : t < 5 ? { act: 'win' } : t < 7 ? { act: 'lose' } : t < 8 ? { emote: Emote.wave } : {}), () => far);
    expect(off).toBeLessThan(PIXEL * far * 0.4);
  }
});
