import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { onScreen, wipes } from '../src/render/smooth';
import stage from '../src/render/stage.ts?raw';
import view from '../src/render/view.ts?raw';

/** Notes in which order things reach the card, and where. */
function fake() {
  const did: string[] = [];
  let to = 'screen';
  const gl = { READ_FRAMEBUFFER: 1, DRAW_FRAMEBUFFER: 2, COLOR_BUFFER_BIT: 4, NEAREST: 5, blitFramebuffer: (...a: number[]) => did.push(`copy ${a[2]}x${a[3]}`) };
  const renderer = {
    domElement: { width: 640, height: 360 }, properties: { get: () => ({ __webglFramebuffer: {} }) }, state: { bindFramebuffer: () => undefined }, getContext: () => gl,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { to = t ? `buffer ${t.width}x${t.height} smoothed ${t.samples}` : 'screen'; },
  } as unknown as THREE.WebGLRenderer;
  return { did, renderer, draw: () => did.push(`draw on ${to}`) };
}

describe('smooth edges on low', () => {
  it('knows the cards that wipe what was drawn first', () => {
    expect(wipes('ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 3060 Ti/PCIe/SSE2, OpenGL 4.5.0)')).toBe(true);
    for (const card of [
      'ANGLE (NVIDIA, Vulkan 1.4.312 (NVIDIA GeForce RTX 3060 Ti (0x00002489)), NVIDIA)', 'ANGLE (NVIDIA, NVIDIA GeForce MX150 (0x00001D10) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Intel, Mesa Intel(R) UHD Graphics 620 (WHL GT2), OpenGL 4.6)', 'Adreno (TM) 610', 'Mali-G52 MC2', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', '',
    ]) expect(wipes(card), card).toBe(false);
  });
  it('there nothing is drawn on the screen itself: the finished picture is copied over', () => {
    const { did, renderer, draw } = fake();
    onScreen(renderer, draw, true);
    expect(did).toEqual(['draw on buffer 640x360 smoothed 4', 'copy 640x360']);
  });
  it('everybody else draws as before', () => {
    const { did, renderer, draw } = fake();
    onScreen(renderer, draw, false);
    expect(did).toEqual(['draw on screen']);
  });
  it('the match and the menu both go that way', () => {
    expect(view).toContain('antialias: SMOOTHED');
    expect(view).toContain('onScreen(renderer, draw)');
    expect(stage).toContain('onScreen(renderer, () => renderer.render(scene, camera))');
  });
});
