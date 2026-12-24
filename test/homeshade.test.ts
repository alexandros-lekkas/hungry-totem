import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import './measure';
import type { Post as Passes } from '../src/render/post';
import { buildIsland, EDGE, GRID, HEIGHTS, sizeFor } from '../src/sim/island';

Object.assign(globalThis, { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) });
const { Post } = await import('../src/render/post');
const { Stage } = await import('../src/render/stage');

/** One picture of the sets behind the menus, without a card: which ground the mist pass was given. */
function groundOf(post: Passes, renderer: { render: unknown }, sea: boolean): THREE.DataTexture | null {
  let bed: THREE.DataTexture | null | undefined;
  renderer.render = () => { if (post['quad'].material === post['airPass']) bed = post['airPass'].uniforms.bed.value; };
  const moon = new THREE.DirectionalLight();
  moon.shadow.map = { depthTexture: new THREE.DepthTexture(1, 1) } as never;
  const stage = { view: { tools: { renderer, post } }, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), moon, glare: [], fog: new THREE.FogExp2('#123'), water: { root: { visible: sea } }, bright: 1, exposure: 1, beat: 0 };
  Stage.prototype['draw'].call(stage as never, 0);
  if (bed === undefined) throw new Error('the mist was never drawn');
  return bed;
}

it('takes the camp behind the menu for land, whatever island comes next, and the water at the end for sea', () => {
  const renderer = { render: vi.fn(), setRenderTarget() {}, info: { reset() {} }, shadowMap: {} };
  const post = new Post(renderer as never);
  expect(groundOf(post, renderer, false)).toBeNull();
  for (const map of [7, 8]) {
    buildIsland(map, sizeFor(5));
    post.build();
    // Both sets lie far off the island, where its map goes on as its edge does: as sea.
    for (let k = 0; k < GRID; k++) expect(HEIGHTS[k * GRID + GRID - 1]).toBeLessThan(-0.1);
    expect(EDGE).toBeLessThan(1000);
    expect(groundOf(post, renderer, false)).toBeNull();
    expect(groundOf(post, renderer, true)?.image.width).toBe(GRID);
  }
});
