/** What an evening leaves behind: match after match on the same page, and nothing of the old ones may stay. */
import { expect, it, vi } from 'vitest';

vi.stubGlobal('location', { search: '' });
vi.stubGlobal('document', { hidden: false });
vi.stubGlobal('addEventListener', () => undefined);
const THREE = await import('three');
const { warm } = await import('../src/render/warm');

it('ten locked houses in a row leave no painted drums behind in the shadows', async () => {
  const shadows = new Set<InstanceType<typeof THREE.MeshDepthMaterial>>();
  const gl = { fenceSync: () => ({}), flush: () => undefined, deleteSync: () => undefined, isContextLost: () => false, getSyncParameter: () => 1, SIGNALED: 1 };
  const renderer = {
    getContext: () => gl, info: { programs: [] }, shadowMap: { type: 0, enabled: true }, toneMapping: 0, domElement: { addEventListener: () => undefined },
    setRenderTarget: () => undefined, initTexture: () => undefined, render: () => undefined,
    compile: (what: { traverse(f: (o: { material: unknown }) => void): void }) => what.traverse(({ material }) => { if (material instanceof THREE.MeshDepthMaterial) shadows.add(material); }),
  };
  for (let match = 0; match < 10; match++) {
    const scene = new THREE.Scene();
    // Every match paints its own, as the drums and the plates of a locked house are.
    for (let k = 0; k < 6; k++) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: new THREE.Texture() }));
      plate.castShadow = true;
      scene.add(plate, Object.assign(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), { castShadow: true }));
    }
    await warm(renderer as never, scene, new THREE.PerspectiveCamera(), new THREE.WebGLRenderTarget(4, 4));
  }
  // One kind of shadow with a picture and one without, however many matches.
  expect([...shadows].map((m) => !!m.map).sort()).toEqual([false, true]);
});
