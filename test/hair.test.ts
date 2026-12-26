/** Hair swings and never flies off: whatever the pictures do, it stays near the head, comes to rest as sculpted, and is the same on every machine. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Player } from '../src/sim/game';
import './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, bodiesReady, makeBody } = await import('../src/render/person');
const { Hair } = await import('../src/render/hair');
const { LOCK, LOCKS, STYLES, hang, heldBy } = await import('../src/render/locks');
const { Guises } = await import('../src/render/guise');
const { HIMSELF } = await import('../src/sim/gimmick');
const { shapes } = await import('../src/render/shapes');

const LOOKS = ['0', '1', '2', '3', '4', '5', '6', '7', 'clown', 'hermit', 'fisherman'];
const FILES = import.meta.glob<string>('../src/people/*.bin', { query: '?url', import: 'default', eager: true });
/** The furthest any lock may ever be from where it was sculpted, in metres. */
const MOST = 0.4;

beforeAll(async () => {
  for (const k of LOOKS) makeBody(k);
  for (let i = 0; !bodiesReady(); i++) if (i > 500) throw new Error('no bodies'); else await new Promise((r) => setTimeout(r, 20));
});

/** Head, chest and locks alone, moved by hand. */
function rig(key: string) {
  const root = new THREE.Object3D();
  const bones = Array.from({ length: LOCK + LOCKS }, () => new THREE.Bone());
  bones[2].position.y = 1.2;
  bones[1].position.y = 0.8;
  const hair = new Hair(key, 1);
  // How far each lock takes something that hangs a forearm's length below the neck.
  const end = (b: THREE.Bone) => new THREE.Vector3(0, -0.35, 0).applyQuaternion(b.quaternion).add(b.position);
  const off = () => bones.slice(LOCK).map((b, n) => end(b).sub(end(bones[heldBy(LOCK + n)])));
  return { root, bones, hair, off, far: () => Math.max(...off().map((v) => v.length())) };
}

describe('hair', () => {
  it('keeps hair and hats within a few centimetres even when landing and turning', () => {
    let most = 0;
    for (const k of LOOKS) {
      const r = rig(k);
      for (let f = 0; f < 240; f++) {
        r.root.position.set(0.3 * Math.sin(f / 9), 0.3 * Math.abs(Math.sin(f / 7)), Math.min(f, 120) * 0.1);
        r.root.rotation.y = Math.sin(f / 12);
        r.hair.update(r.root, r.bones, 1 / 60, f / 60, false);
        for (const v of r.off().slice(0, 5)) most = Math.max(most, v.length());
      }
    }
    expect(most).toBeLessThan(0.055);
  });

  it('has the shape it was sculpted in when nothing moves', async () => {
    for (const k of LOOKS) {
      const { body } = await shapes('moulds', FILES[`../src/people/${k}.bin`]);
      const [bone, much] = [body.skinIndex!.slice(), body.skinWeight!.slice()];
      hang(k, body);
      let loose = 0;
      let worst = 0;
      for (let i = 0; i < body.position.length / 3; i++) {
        // What each bone holds, a lock counted as what it hangs on.
        const sum = new Map<number, number>();
        let all = 0;
        for (let n = i * 4; n < i * 4 + 4; n++) {
          all += body.skinWeight![n];
          if (body.skinIndex![n] >= LOCK && body.skinWeight![n] > 0) loose++;
          for (const [b, w] of [[body.skinIndex![n], body.skinWeight![n]], [bone[n], -much[n]]]) sum.set(heldBy(b), (sum.get(heldBy(b)) ?? 0) + w);
        }
        // The files keep weights in steps of 1/255.
        expect(Math.abs(all - 1)).toBeLessThan(1 / 200);
        for (const w of sum.values()) worst = Math.max(worst, Math.abs(w));
      }
      expect(loose, k).toBeGreaterThan(50);
      expect(worst, k).toBeLessThan(0.05);
    }
  });

  it('comes to rest where it was', () => {
    for (const k of LOOKS) {
      const r = rig(k);
      for (let f = 0; f < 300; f++) {
        r.root.position.z += f < 60 ? 0.11 : 0;
        r.hair.update(r.root, r.bones, 1 / 60, 0, false);
      }
      expect(r.far(), k).toBeLessThan(0.002);
    }
  });

  it('keeps its length where it is long, however it is thrown', () => {
    for (const k of ['5', 'hermit']) {
      const r = rig(k);
      const { hinge = 0 } = STYLES[k][0]!;
      const [from, head] = [new THREE.Vector3(0, 1.2 + hinge, 0), r.bones[2]];
      const long = from.distanceTo(new THREE.Vector3(0, 0.85, 0));
      let most = 0;
      for (let f = 0; f < 400; f++) {
        r.root.position.set(0.3 * Math.sin(f / 9), 0.3 * Math.abs(Math.sin(f / 7)), f < 300 ? f * 0.1 : 30);
        r.hair.update(r.root, r.bones, 1 / 60, 0, false);
        for (const o of r.off().slice(0, 5)) most = Math.max(most, Math.abs(o.add(head.position).add(new THREE.Vector3(0, -0.35, 0)).distanceTo(from) / long - 1));
      }
      expect(most, k).toBeLessThan(0.055);
    }
  });

  it('lags behind a start, goes on at a stop, and hangs down head over heels', () => {
    const r = rig('hermit');
    r.hair.update(r.root, r.bones, 1 / 60, 0, false);
    for (let f = 0; f < 6; f++) { r.root.position.z += 0.1; r.hair.update(r.root, r.bones, 1 / 60, 0, false); }
    expect(r.off()[1].z).toBeLessThan(-0.01);
    for (let f = 0; f < 120; f++) { r.root.position.z += 0.1; r.hair.update(r.root, r.bones, 1 / 60, 0, false); }
    for (let f = 0; f < 6; f++) r.hair.update(r.root, r.bones, 1 / 60, 0, false);
    expect(r.off()[0].z).toBeGreaterThan(0.007);
    r.root.rotation.x = Math.PI;
    for (let f = 0; f < 200; f++) r.hair.update(r.root, r.bones, 1 / 60, 0, false);
    // Towards the top of the head, which is down now.
    expect(r.off()[1].y).toBeGreaterThan(0.009);
  });

  it('is the same at 20 and at 144 pictures a second', () => {
    for (const k of ['0', '2', '5', 'hermit']) {
      const [a, b] = [20, 144].map((rate) => {
        const r = rig(k);
        const way = (t: number) => 5 * t + 0.4 * Math.sin(t * 5);
        r.hair.update(r.root, r.bones, 1 / rate, 0, false);
        // A second is a whole number of pictures at both.
        for (let f = 1; f <= rate * 2; f++) { r.root.position.set(0, 0.1 * Math.sin((f / rate) * 7), way(f / rate)); r.hair.update(r.root, r.bones, 1 / rate, f / rate, false); }
        return r.off();
      });
      for (const [n, v] of a.entries()) expect(v.distanceTo(b[n]), `${k} lock ${n}`).toBeLessThan(0.025);
    }
  });

  it('never leaves the head: long pictures, a pause, being thrown, put elsewhere', () => {
    const luck = (() => { let s = 5; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    for (const k of LOOKS) {
      const r = rig(k);
      for (let f = 0; f < 1500; f++) {
        const dt = [1 / 144, 1 / 60, 0.05, 0.5, 20, 0][Math.floor(luck() * 6)];
        r.root.position.x += (luck() - 0.5) * (luck() < 0.05 ? 400 : 1);
        r.root.position.y = (luck() - 0.5) * 6;
        r.root.quaternion.setFromEuler(new THREE.Euler(luck() * 6, luck() * 6, luck() * 6));
        r.hair.update(r.root, r.bones, dt, f, luck() < 0.3);
        // Its own reach, and a quarter for hair that spreads and brims that fold.
        expect(r.far(), k).toBeLessThan(1.25 * Math.max(...STYLES[k].map((on) => on?.far ?? 0)));
      }
    }
  });

  it('does not notice being put somewhere else', () => {
    const r = rig('5');
    for (let f = 0; f < 200; f++) r.hair.update(r.root, r.bones, 1 / 60, 0, false);
    r.root.position.set(60, 4, -80);
    r.hair.update(r.root, r.bones, 1 / 60, 0, false);
    expect(r.far()).toBeLessThan(0.002);
  });

  it('does not tell a borrowed face from a friend, near or far', () => {
    const who = (id: number, role: string, x: number) => ({
      id, role, look: 5, status: 'up', x, y: 0, z: 0, vx: 0, vy: 0, vz: 6, yaw: 0, aim: 0, speed: 6, hp: 3, food: 0, stamina: 100, tired: false, guise: HIMSELF, emote: 0,
      grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: false,
    }) as unknown as Player;
    for (const [away, moves] of [[8, true], [40, false]] as const) {
      const [clown, friend] = [who(0, 'killer', 0), who(1, 'survivor', 1)];
      const camera = new THREE.PerspectiveCamera();
      const people = [new Person(makeBody('clown'), true), new Person(makeBody('5'), false)];
      for (const q of people) Object.assign(q, { view: camera, watched: true });
      const real = { phase: 'play', killerLook: 'clown', players: [clown, friend], items: [] } as never;
      const seen = { phase: 'play', killerLook: 'clown', players: [{ ...clown, role: 'survivor', look: 5 }, friend], items: [] } as never;
      const guises = new Guises();
      const group = new THREE.Group();
      const most = [0, 0];
      for (let f = 0; f < 120; f++) {
        if (f === 1) clown.guise = 5;
        for (const q of [clown, friend]) q.z += 0.1;
        camera.position.set(0.5, 2, clown.z - away);
        guises.update(seen, real, 1, people, group, camera, false, 1 / 60, f / 60);
        for (const [i, q] of [{ ...clown, role: 'survivor', look: 5 } as Player, friend].entries()) {
          people[i].update(q, 1 / 60, f / 60);
          const { bones } = people[i] as unknown as { bones: THREE.Bone[] };
          if (f > 60) most[i] = Math.max(most[i], ...bones.slice(LOCK).map((b, n) => b.position.distanceTo(bones[heldBy(LOCK + n)].position)));
        }
      }
      expect((people[0] as unknown as { body: { key: string } }).body.key).toBe('5');
      for (const m of most) if (moves) expect(m).toBeGreaterThan(0.005); else expect(m).toBeLessThan(1e-6);
    }
  });

  it('starts at rest after a respawn', () => {
    const p = {
      id: 0, role: 'survivor', look: 5, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 6, yaw: 0, aim: 0, speed: 6, hp: 3, food: 0, stamina: 100, tired: false,
      grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: false,
    } as unknown as Player;
    const person = new Person(makeBody('5'), false);
    const { bones } = person as unknown as { bones: THREE.Bone[] };
    const far = () => Math.max(...bones.slice(LOCK).map((b, n) => b.position.distanceTo(bones[heldBy(LOCK + n)].position)));
    let most = 0;
    for (let f = 0; f < 60; f++) { p.z += 0.1; person.update(p, 1 / 60, f / 60); most = Math.max(most, far()); }
    expect(most).toBeGreaterThan(0.015);
    expect(most).toBeLessThan(MOST);
    Object.assign(p, { x: 40, z: 40, vz: 0, speed: 0 });
    person.update(p, 1 / 60, 1);
    expect(far()).toBeLessThan(0.001);
  });
});
