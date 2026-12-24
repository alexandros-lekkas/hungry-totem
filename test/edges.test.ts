/** On weak computers and phones flat far trees have hard edges. What is drawn there is the leaf alone, not the leaf mixed with the empty sheet round it. */
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import './measure';

vi.mock('../src/render/quality', async (original) => ({ ...(await original<typeof import('../src/render/quality')>()), PLAIN: true }));
vi.mock('../src/render/warm', () => ({ ahead: async () => undefined, rest: async () => undefined }));
Object.assign(globalThis, { addEventListener() {} });
const { Pictures } = await import('../src/render/pictures');
const { surface } = await import('../src/render/kit');

it('draws the edge of a leaf in the colour of the leaf', async () => {
  // What the two sheets hold where nothing was painted.
  const empty: number[][] = [];
  const card = {
    autoClear: true, getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 0, getRenderTarget: () => null, setRenderTarget() {}, render() {}, clear() {},
    setClearColor: (c: THREE.ColorRepresentation, a: number) => { const { r, g, b } = new THREE.Color().set(c); empty.push([r, g, b, a]); },
  };
  const pictures = new Pictures();
  await pictures.paint(card as never, ['tree'], () => new THREE.BoxGeometry(), () => surface);
  const s = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  pictures.mesh.material.onBeforeCompile(s as never, undefined as never);
  // Bark is not covered in snow: the moon's thin line would be as wide as a dot of the picture.
  expect(s.fragmentShader).toContain('float edge = mix(0.2, 1.0, leafy) * pow(');
  const after = /vec4 way = texture2D\(facing, vPic\);([\s\S]*?)leafy = step/.exec(s.fragmentShader)![1];
  const apart = /diffuseColor\.rgb \/= seenAs\.a \* seenAs\.a;/.test(after) && /way \/= seenAs\.a;/.test(after);
  const read = (thing: number[], i: number, share: number) => thing.map((v, k) => (v * share + empty[i][k] * (1 - share)) / (apart ? share : 1));
  // A leaf in the moon, and bark that looks to the side. Colours are kept as square roots.
  for (const share of [0.4, 0.5, 0.75, 1]) {
    [0.45, 0.62, 0.4].forEach((v, k) => expect(read([0.45, 0.62, 0.4], 0, share)[k] ** 2).toBeCloseTo(v * v, 5));
    [1, 0.5, 0.5, 1].forEach((v, k) => expect(read([1, 0.5, 0.5, 1], 1, share)[k]).toBeCloseTo(v, 5));
  }
});
