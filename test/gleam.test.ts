/** The light in the killer's eyes is a warning and a secret: these say when nobody may see it. */
import { beforeAll, expect, it } from 'vitest';
import * as THREE from 'three';
import { Gleam, left, lights, open, strength } from '../src/render/gleam';
import { DECOR, buildIsland, landHeight, sizeFor, solidsAt } from '../src/sim/island';

beforeAll(() => void buildIsland(7, sizeFor(5)));
const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 300);
/** High over the island, where nothing stands: how bright both lights are after half a second. */
function seen({ d = 20, turned = 0, awake = 1, lid = 1, run = 0, ghost = false, look = 'hermit', fps = 60, from = new THREE.Vector3(0, 100, 0) } = {}) {
  const gleam = new Gleam();
  camera.position.copy(from);
  camera.updateMatrixWorld();
  const eyes = new THREE.Group();
  eyes.userData.apart = 0.056;
  const head = new THREE.Group().add(eyes);
  for (let i = 0; i < fps / 2; i++) {
    head.position.set(from.x + (run * i) / fps, from.y, from.z + d);
    head.lookAt(camera.position);
    head.rotateY(turned);
    eyes.scale.y = lid;
    head.updateMatrixWorld(true);
    gleam.update(eyes, camera, 720, camera.position, look, awake, ghost, run, 0.016, 0, 1 / fps, i / fps);
  }
  const { at, tail } = (gleam.mesh.material as THREE.ShaderMaterial).uniforms as Record<string, { value: THREE.Vector4[] }>;
  return { on: gleam.mesh.visible, power: at.value[0].w, apart: at.value[0].clone().sub(at.value[1]).setW(0).length(), trail: tail.value[0].w, long: Math.abs(tail.value[0].x - at.value[0].x), gleam };
}

it('is seen far off when he looks at you, and gone when he looks away, is dazed or shuts his eyes', () => {
  expect(seen().power).toBeGreaterThan(0.6);
  expect(seen({ d: 45 }).power).toBeGreaterThan(0.6);
  for (const no of [{ turned: Math.PI / 2 }, { turned: Math.PI }, { awake: 0 }, { lid: 0 }, { d: 85 }]) expect(seen(no).on, JSON.stringify(no)).toBe(false);
});

it('fades with distance and in thick mist, and never jumps', () => {
  for (let d = 12; d < 90; d++) {
    expect(strength(d + 1, 0.016)).toBeLessThanOrEqual(strength(d, 0.016));
    expect(strength(d, 0.016) - strength(d + 1, 0.016)).toBeLessThan(0.08);
    expect(strength(d, 0.04)).toBeLessThanOrEqual(strength(d, 0.016));
  }
});

it('stays two lights at 45 m, more than four pixels apart', () => {
  const pixel = (2 * Math.tan((70 * Math.PI) / 360) * 45) / 720;
  expect(seen({ d: 45 }).apart / pixel).toBeGreaterThan(4);
});

it('leaves a short trail only when he runs, as long on slow machines as on quick ones', () => {
  expect(seen({ run: 2 }).trail).toBe(0);
  const [quick, slow] = [seen({ run: 6, fps: 60 }), seen({ run: 6, fps: 15 })];
  expect(quick.trail).toBeGreaterThan(0.2);
  expect(quick.long).toBeLessThan(1.6);
  expect(Math.abs(quick.long - slow.long)).toBeLessThan(0.5);
});

it('is hidden by a trunk and by a hill, but not by nothing', () => {
  const tree = DECOR.find((o) => solidsAt(o.x, o.z).some((s) => !s.thin && s.r && s.y1 - s.y0 > 3))!;
  const y = landHeight(tree.x, tree.z) + 1.5;
  const at = (x: number, up = 0) => new THREE.Vector3(tree.x + x, y + up, tree.z);
  expect(open(at(-2), at(2))).toBe(false);
  expect(open(at(-2, 60), at(2, 60))).toBe(true);
  expect(open(new THREE.Vector3(tree.x - 2, -5, tree.z), new THREE.Vector3(tree.x + 2, -5, tree.z))).toBe(false);
});

it('is one draw for both eyes and their trail', () => {
  const { mesh } = seen({ run: 6 }).gleam;
  expect(mesh.children).toHaveLength(0);
  expect(Array.isArray(mesh.material)).toBe(false);
  expect(mesh.geometry.index!.count).toBe(4 * 6);
});

it('lets his body go from about 22 m, the eyes stay, and a lamp beside him shows all of him', () => {
  expect(left(18, 0)).toBe(1);
  expect(left(22, 0)).toBeGreaterThan(0.75);
  expect(left(34, 0)).toBeLessThan(0.15);
  expect(strength(34, 0.016)).toBeGreaterThan(0.7);
  for (const d of [10, 30, 60]) expect(left(d, 1)).toBe(1);
  expect([lights(2), lights(9)]).toEqual([1, 0]);
});
