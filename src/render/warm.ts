/**
 * Gets a whole scene onto the graphics card before it is first shown, a few milliseconds at a time, so that neither the
 * first picture nor the first look at something new makes anybody wait. Shaders first, all at once and off to the side,
 * also those of the shadows, which three.js itself leaves until they are needed. Then shapes and pictures, a few per step.
 */
import * as THREE from 'three';

type Drawn = THREE.Mesh | THREE.Points | THREE.Line | THREE.Sprite;
type Program = { isReady(): boolean };

/** `?warm=off` leaves shadows, shapes and pictures for when they are needed. Only for measuring. */
const OFF = new URLSearchParams(location.search).get('warm') === 'off';
/** Milliseconds of work before the page gets a turn. */
const SPEND = 6;
/** A layer nothing else uses. */
const LAYER = 30;
const STAND_IN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
/** As three.js picks the side that throws a shadow. */
const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
/** Same settings as the shadow materials inside three.js, so they share their shaders. Kept, or those would be thrown away. */
const depths = new Map<string, THREE.MeshDepthMaterial>();

/** Lets the browser draw and listen, then carries on. Unlike a timer it is not slowed down in a hidden tab, where a host may be. */
export function breathe(): Promise<void> {
  return new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      done();
    };
    port2.postMessage(0);
  });
}

/** What of a scene the card has already, so that the next match on the same island warms up only its people. */
interface Has {
  /** What all its shaders depend on. */
  under: string;
  shaders: Set<string>;
  shapes: WeakMap<THREE.BufferGeometry, Set<string>>;
}
let has = new WeakMap<THREE.Scene, Has>();
const watched = new WeakSet<THREE.BufferGeometry | THREE.WebGLRenderer>();
function hasOf(renderer: THREE.WebGLRenderer, scene: THREE.Scene, under: string): Has {
  let it = has.get(scene);
  if (it?.under !== under) has.set(scene, (it = { under, shaders: new Set(), shapes: new WeakMap() }));
  if (!watched.has(renderer)) {
    watched.add(renderer);
    renderer.domElement.addEventListener('webglcontextlost', () => void (has = new WeakMap()));
  }
  return it!;
}

const materials = (o: Drawn): THREE.Material[] => (Array.isArray(o.material) ? o.material : [o.material]);
/** What decides, besides the material, which shader an object gets. */
function build(o: Drawn): string {
  const { attributes: a, morphAttributes: m } = o.geometry;
  const i = o as Partial<THREE.InstancedMesh & THREE.SkinnedMesh>;
  return `${o.type} ${!!i.isInstancedMesh} ${!!i.instanceColor} ${!!i.isSkinnedMesh} ${a.color?.itemSize} ${!!a.normal} ${!!a.tangent} ${!!a.uv} ${!!a.uv1} ${m.position?.length} ${o.receiveShadow}`;
}

function shadowOf(o: Drawn, m: THREE.Material): THREE.Material {
  if (o.customDepthMaterial) return o.customDepthMaterial;
  const { map, alphaMap, alphaTest } = m as THREE.MeshStandardMaterial;
  const side = m.shadowSide ?? SHADOW_SIDE[m.side];
  const key = `${side} ${alphaTest} ${map?.uuid} ${alphaMap?.uuid}`;
  let depth = depths.get(key);
  if (!depth) depths.set(key, (depth = Object.assign(new THREE.MeshDepthMaterial(), { side, alphaTest, map: map ?? null, alphaMap: alphaMap ?? null })));
  return depth;
}

/**
 * Out here, because a listener keeps everything its function could see. Some shapes live as long as the tab, and written down
 * where it is needed it kept every mesh of its round with them: 90 MB a round.
 */
function forget(shapes: WeakMap<THREE.BufferGeometry, unknown>, geometry: THREE.BufferGeometry): void {
  geometry.addEventListener('dispose', () => void shapes.delete(geometry));
}

/** `target`: where the scene is drawn in the end, or nothing for the canvas. `alive`: false once nobody needs this any more. `told` hears how much is done. */
export async function warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target?: THREE.WebGLRenderTarget, alive: () => boolean = () => true, told: (share: number) => void = () => undefined): Promise<void> {
  if (OFF) {
    renderer.setRenderTarget(target ?? null);
    const ready = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await ready;
    return;
  }
  const all: Drawn[] = [];
  const lights: THREE.Light[] = [];
  scene.traverse((o) => {
    if ((o as THREE.Light).isLight) lights.push(o as THREE.Light);
    // Somebody whose shape is still on its way: a shader made for a shape without colours does not work.
    else if (!Object.keys((o as THREE.Mesh).geometry?.attributes ?? { none: 1 }).length) return;
    else if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite) all.push(o as Drawn);
  });
  performance.mark('warm');
  let from = performance.now();
  const pause = async () => {
    if (performance.now() - from < SPEND) return;
    await breathe();
    from = performance.now();
  };

  // Shaders. A stand-in for the scene, so that only these few objects are looked at.
  const only = (list: Drawn[]) => ({ traverse: (f: (o: Drawn) => void) => list.forEach(f), traverseVisible: () => undefined }) as unknown as THREE.Object3D;
  // The shadows are drawn without a scene, so without mist, but with as many lights.
  const dark = { isScene: true, fog: null, environment: null, traverseVisible: (f: (o: THREE.Object3D) => void) => lights.forEach(f) } as unknown as THREE.Scene;
  const had = hasOf(renderer, scene, [lights.map((l) => `${l.type}${l.castShadow}`), renderer.shadowMap.type, renderer.shadowMap.enabled, renderer.toneMapping, !!scene.fog, !!scene.environment, target?.texture.type, target?.samples].join());
  const { shaders: seen } = had;
  for (const o of all) {
    const kind = build(o);
    for (const m of materials(o)) {
      const key = `${m.uuid} ${m.version} ${kind}`;
      if (seen.has(key)) continue;
      seen.add(key);
      renderer.setRenderTarget(target ?? null);
      renderer.compile(only([Object.create(o, { material: { value: m } }) as Drawn]), camera, scene);
      renderer.setRenderTarget(null);
      await pause();
      if (!alive()) return;
      if (!o.castShadow) continue;
      const depth = shadowOf(o, m);
      const other = `${depth.uuid} ${kind}`;
      if (seen.has(other)) continue;
      seen.add(other);
      renderer.setRenderTarget(target ?? null);
      renderer.compile(only([Object.create(o, { material: { value: depth } }) as Drawn]), camera, dark);
      renderer.setRenderTarget(null);
      await pause();
      if (!alive()) return;
    }
  }
  const programs = () => renderer.info.programs as unknown as Program[];
  while (!programs().every((p) => p.isReady())) {
    await new Promise((done) => setTimeout(done, 10));
    if (!alive()) return;
  }

  performance.measure('warm shaders', 'warm');
  told(0.4);
  // Pictures. The largest are the painted clothes, which would otherwise be sent when somebody first comes near.
  const pictures = new Set<THREE.Texture>();
  for (const o of all) for (const m of materials(o)) for (const v of Object.values(m)) if ((v as THREE.Texture | null)?.isTexture && !(v as THREE.Texture).isRenderTargetTexture) pictures.add(v as THREE.Texture);
  for (const picture of pictures) {
    renderer.initTexture(picture);
    await pause();
    if (!alive()) return;
  }
  performance.measure('warm pictures', 'warm');
  // Shapes and pictures, by really drawing them, where nobody sees it. The same kind of picture as the real one:
  // some cards finish a shader only when they know where it draws to.
  const spot = new THREE.WebGLRenderTarget(4, 4, target ? { type: target.texture.type, format: target.texture.format as THREE.PixelFormat, samples: target.samples, depthTexture: new THREE.DepthTexture(4, 4, target.depthTexture?.type ?? THREE.UnsignedIntType) } : {});
  const eye = camera.clone();
  eye.layers.set(LAYER);
  for (const light of lights) light.layers.enable(LAYER);
  scene.updateMatrixWorld();
  const gl = renderer.getContext() as WebGL2RenderingContext;
  // One of each kind: two crates share their shape and their shader. The new shaders go first and in small groups, as
  // each costs time at its first use, everything else is only copied.
  const once = new Set<string>();
  const kinds = new Set<string>();
  const first: Drawn[] = [];
  const rest: Drawn[] = [];
  for (const o of all) {
    const look = materials(o).map((m) => m.uuid).join();
    const own = (o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.SkinnedMesh).isSkinnedMesh ? o.uuid : '';
    if (once.has(`${o.geometry.uuid} ${look} ${own}`)) continue;
    once.add(`${o.geometry.uuid} ${look} ${own}`);
    if (had.shapes.get(o.geometry)?.has(`${look} ${own}`)) continue;
    const kind = `${look} ${build(o)}`;
    (kinds.has(kind) ? rest : first).push(o);
    kinds.add(kind);
  }
  const line = [...first, ...rest];
  const marks: WebGLSync[] = [];
  let many = 2;
  let quarter = 0;
  for (let at = 0; at < line.length && alive(); ) {
    const began = performance.now();
    const batch = line.slice(at, at + many);
    at += many;
    const back: (() => void)[] = [];
    for (const o of batch) {
      const { frustumCulled, layers: { mask } } = o;
      o.frustumCulled = false;
      o.layers.enable(LAYER);
      back.push(() => {
        o.frustumCulled = frustumCulled;
        o.layers.mask = mask;
      });
      for (let p: THREE.Object3D | null = o; p; p = p.parent) {
        if (p.visible) continue;
        const hidden = p;
        hidden.visible = true;
        back.push(() => void (hidden.visible = false));
      }
      if (!target) for (const m of materials(o)) for (const v of Object.values(m)) if ((v as THREE.Texture | null)?.isTexture) renderer.initTexture(v as THREE.Texture);
    }
    const { overrideMaterial, matrixWorldAutoUpdate } = scene;
    // Straight to the canvas means other shaders than to a picture, and those are not wanted here.
    if (!target) scene.overrideMaterial = STAND_IN;
    scene.matrixWorldAutoUpdate = false;
    try {
      renderer.setRenderTarget(spot);
      renderer.render(scene, eye);
    } finally {
      renderer.setRenderTarget(null);
      Object.assign(scene, { overrideMaterial, matrixWorldAutoUpdate });
      back.reverse().forEach((undo) => undo());
    }
    for (const o of batch) {
      const { geometry } = o;
      let looks = had.shapes.get(geometry);
      if (!looks) had.shapes.set(geometry, (looks = new Set()));
      const own = (o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.SkinnedMesh).isSkinnedMesh ? o.uuid : '';
      looks.add(`${materials(o).map((m) => m.uuid).join()} ${own}`);
      if (watched.has(geometry)) continue;
      watched.add(geometry);
      // Taken off the card, for simpler triangles or for good.
      forget(had.shapes, geometry);
    }
    if (Math.floor((at / line.length) * 4) > quarter) told(0.5 + ++quarter / 8);
    const took = performance.now() - began;
    many = took < SPEND / 3 ? Math.min(many * 2, 64) : took > SPEND ? Math.max(1, many >> 1) : many;
    // The card may be a few groups behind, but no more, or all of it would pile up in front of the next picture.
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (mark) marks.push(mark);
    gl.flush();
    const waited = performance.now();
    do await breathe();
    while (marks.length > 4 && !gl.isContextLost() && gl.getSyncParameter(marks[0], gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - waited < 60 && alive());
    if (marks.length > 4) gl.deleteSync(marks.shift()!);
  }
  marks.forEach((mark) => gl.deleteSync(mark));
  spot.depthTexture?.dispose();
  spot.dispose();
  performance.measure('warm all', 'warm');
  // What the shadow map holds now is rubbish.
  renderer.shadowMap.needsUpdate = true;
}
