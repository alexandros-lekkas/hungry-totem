/** The menu may draw a smaller picture than the match. Colour and depth of it have to stay equally large, or the card throws every picture of the match away. */
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';

it('the depth is thrown away and made as large as the picture at every new size, also when nothing was drawn in between', async () => {
  const pen: any = new Proxy({}, { get: (_, k) => (k === 'createImageData' || k === 'getImageData' ? (...a: number[]) => ({ data: new Uint8ClampedArray(a.at(-1)! * a.at(-2)! * 4) }) : () => pen), set: () => true });
  vi.stubGlobal('document', { addEventListener: () => undefined, createElement: () => ({ width: 1, height: 1, getContext: () => pen }) });
  const { Post } = await import('../src/render/post');
  const post = new Post({} as THREE.WebGLRenderer);
  const depth = post.scene.depthTexture!;
  let gone = 0;
  depth.addEventListener('dispose', () => gone++);
  // The last one is no new size: a picture may stand there, and its depth is still needed.
  for (const [w, h, times] of [[640, 400, 1], [384, 240, 2], [640, 400, 3], [640, 400, 3]]) {
    post.resize(w, h);
    expect([depth.image.width, depth.image.height, gone]).toEqual([w, h, times]);
  }
});
