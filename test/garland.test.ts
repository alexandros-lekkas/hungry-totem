import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Garland, crownedLast, handsOver, gives } from '../src/garland';
import { AWARD, LAST, beats } from '../src/sim/show';
import { makeGarland } from '../src/render/flowers';
import { HEAD } from '../src/render/mould';
import { surface } from '../src/render/kit';
import { dressed } from '../src/wardrobe';

const film = { kind: 'part', at: 5, from: 4, to: 6, who: [0] };
const show = (...who: number[]) => ({ awards: who.map((w) => ({ title: 'gnome', who: w, to: -1, n: 1, film })) });
const ann = { name: 'Ann', role: 'survivor' };
const bob = { name: 'Bob', role: 'traitor' };
const cleo = { name: 'Cleo', role: 'killer' };
const robot = { name: 'Rex', bot: true, role: 'survivor' };
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe('the garland', () => {
  it('goes to whoever the last card about a friend is about', () => {
    const all = [ann, bob, cleo, robot];
    expect(handsOver(show(2, 0, 1), all)).toBe(2);
    expect(handsOver(show(2, 0, 3), all), 'not to computer players').toBe(1);
    expect(handsOver(show(0, 3, 2), all), 'nor to the killer').toBe(0);
    expect(handsOver(show(2, 3), all)).toBe(-1);
    expect(handsOver(show(9), all), 'nobody there').toBe(-1);
  });
  it('is not simply yours when you play alone', () => {
    expect(handsOver(show(3, 0), [ann, robot, robot, robot])).toBe(1);
    expect(handsOver(show(0, 3), [ann, robot, robot, robot])).toBe(-1);
  });
  it('stays with a friend until another takes it over, wherever they sit next time', () => {
    const g = new Garland(memory());
    g.enter('KIWI');
    expect(g.wearer([ann, bob])).toBe(-1);
    g.settle(show(1), [ann, bob, cleo]);
    expect(g.wearer([cleo, ann, robot, bob])).toBe(3);
    g.settle(show(2), [ann, bob, cleo]);
    expect(g.wearer([ann, bob]), 'nobody took it').toBe(1);
    g.settle(show(1, 0), [ann, bob, cleo]);
    expect(g.wearer([ann, bob])).toBe(0);
    expect(g.wearer([{ name: 'Ann', bot: true }, bob]), 'a computer player of that name').toBe(-1);
  });
  it('is the same in every browser that saw the same show, late or not', () => {
    const [one, two] = [new Garland(memory()), new Garland(memory())];
    for (const g of [one, two]) g.enter('KIWI');
    one.settle(show(0), [ann, bob]);
    for (const g of [one, two]) g.settle(show(0, 1), [ann, bob]);
    expect(one.wearer([ann, bob])).toBe(two.wearer([ann, bob]));
  });
  it('outlives a reload, but not the way into another room', () => {
    const m = memory();
    const g = new Garland(m);
    g.enter('KIWI');
    g.settle(show(0), [ann, bob]);
    const again = new Garland(m);
    again.enter('KIWI');
    expect(again.wearer([ann, bob])).toBe(0);
    again.enter('PALM');
    expect(again.wearer([ann, bob])).toBe(-1);
  });
  it('waits under what is new on their head for one match, on every screen alike, and comes after it', () => {
    const [cap, coconut] = [dressed(3, 'cap'), dressed(3, 'coconut')];
    const m = memory();
    const [own, friend] = [new Garland(m), new Garland(memory())];
    for (const g of [own, friend]) {
      g.enter('KIWI');
      // The match was played in the cap. The coconut is won after it.
      g.settle(show(0), [{ ...ann, look: cap }, bob]);
      expect(g.wearer([{ ...ann, look: cap }, bob]), 'nothing new').toBe(0);
      expect(g.wearer([{ ...ann, look: 3 }, bob]), 'took it off').toBe(0);
      expect(g.wearer([bob, { ...ann, look: coconut }]), 'the coconut on top').toBe(-1);
    }
    const again = new Garland(m);
    again.enter('KIWI');
    expect(again.wearer([{ ...ann, look: coconut }, bob]), 'after a reload').toBe(-1);
    // A match later: hers again, or nobody else took it.
    for (const next of [show(0), show(2)]) {
      const g = new Garland(memory());
      g.enter('KIWI');
      g.settle(show(0), [{ ...ann, look: cap }, bob]);
      g.settle(next, [{ ...ann, look: coconut }, bob, cleo]);
      expect(g.wearer([{ ...ann, look: coconut }, bob])).toBe(0);
    }
    // From nothing to a first thing.
    friend.settle(show(1), [ann, { ...bob, look: 5 }]);
    expect(friend.wearer([ann, { ...bob, look: dressed(5, 'cap') }])).toBe(-1);
  });
  it('is not bothered by a broken note, or by none at all', () => {
    for (const junk of ['', 'null', '7', '{"a', '[1]', '["KIWI",{}]']) {
      const g = new Garland({ getItem: () => junk, setItem() { throw new Error('full'); } });
      expect(() => g.enter('KIWI')).not.toThrow();
      expect(g.wearer([ann])).toBe(-1);
      expect(() => g.settle(show(0), [ann, bob])).not.toThrow();
      expect(g.wearer([ann, bob])).toBe(0);
    }
    expect(() => new Garland(undefined).enter('')).not.toThrow();
  });
});

it('comes with the last card, and that one is the big one', () => {
  const players = [{ name: 'Ann' }, { name: 'Bob' }, { name: 'Kai', role: 'killer' }, { name: 'Rob', bot: true }];
  const of = (...who: number[]) => ({ start: 0, awards: who.map((w) => ({ who: w, title: 'swim', to: -1, n: 1, film: { kind: 'part', at: 1, from: 0, to: 2, who: [w] } })) });
  const order = (...who: number[]) => crownedLast(of(...who), players).awards.map((a) => a.who);
  expect(order(0, 1, 3)).toEqual([0, 3, 1]);
  expect(order(0, 1, 2)).toEqual([0, 2, 1]);
  expect(order(2, 0, 1)).toEqual([2, 0, 1]);
  expect(order(2, 3)).toEqual([2, 3]);
  const from = beats(of(0, 1)).map((b) => b.from);
  expect(from[1] - from[0]).toBeCloseTo(AWARD);
  expect(from[2] - from[1]).toBeCloseTo(AWARD + LAST);
});
it('gives nobody away: in a match it is seen only by the wearer\'s own light', () => {
  const p = { lantern: true, status: 'up', hiding: -1 };
  expect(gives(p, 'play')).toBe(true);
  for (const dark of [{ lantern: false }, { status: 'down' }, { hiding: 3 }]) {
    expect(gives({ ...p, ...dark }, 'play')).toBe(false);
    expect(gives({ ...p, ...dark }, 'over')).toBe(true);
  }
});

describe('its shape', () => {
  const body = new THREE.CylinderGeometry(0.16, 0.16, 0.6, 40, 40).translate(0, 1.1, 0);
  const n = body.attributes.position.count;
  body.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n * 4).fill(0).map((_, i) => (i % 4 ? 0 : HEAD)), 4));
  body.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Array(n * 4).fill(0).map((_, i) => (i % 4 ? 0 : 1)), 4));
  // A head of 55 cm on a neck at 0.85, 16 cm from the middle all round.
  const mesh = makeGarland(body, 0.85, new THREE.Vector3(0, 1.1, 0));
  const [at, color] = [mesh.geometry.attributes.position, mesh.geometry.attributes.color];
  it('lies on the hat: the stem half sunk into it, every flower outside, and the front higher than the back', () => {
    const [stem, gold]: number[][] = [[], []];
    let [front, back, most] = [0, 9, 0];
    for (let i = 0; i < at.count; i++) {
      const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)];
      const far = Math.hypot(at.getX(i), at.getZ(i));
      expect(Number.isFinite(far + at.getY(i))).toBe(true);
      most = Math.max(most, far);
      if (g > r) {
        stem.push(far);
        if (at.getZ(i) > 0.1) front = Math.max(front, at.getY(i));
        if (at.getZ(i) < -0.1) back = Math.min(back, at.getY(i));
      } else if (b < r * 0.2) gold.push(far);
    }
    expect(Math.min(...stem)).toBeGreaterThan(0.13);
    expect(Math.max(...stem)).toBeGreaterThan(0.16);
    expect(gold.length).toBeGreaterThan(100);
    expect(Math.min(...gold)).toBeGreaterThan(0.16);
    expect(most).toBeLessThan(0.3);
    expect(front - back).toBeGreaterThan(0.05);
  });
  it('costs a weak computer next to nothing: one small shape, no shader and no shadow of its own', () => {
    expect(at.count / 3).toBeLessThan(1300);
    expect(mesh.material).toBe(surface);
    expect(mesh.castShadow).toBe(false);
    expect(mesh.geometry.attributes.color.itemSize).toBe(4);
    expect(makeGarland(body, 0.85, new THREE.Vector3()).geometry).toBe(mesh.geometry);
  });
});
