/**
 * Gets a whole scene onto the graphics card before it is first shown, a few milliseconds at a time, so that neither the
 * first picture nor the first look at something new makes anybody wait. Shaders first, all at once and off to the side,
 * also those of the shadows, which three.js itself leaves until they are needed. Then shapes and pictures, a few per step.
 */
import * as THREE from 'three';

type Drawn = THREE.Mesh | THREE.Points | THREE.Line | THREE.Sprite;
type Program = { isReady(): boolean; getUniforms(): unknown };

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

/** Whether somebody looks at a moving picture meanwhile: the menu. Behind a loading picture everything goes at full speed. */
let onShow = () => false;
export function gently(when: () => boolean): void {
  onShow = when;
}
const nap = () => (document.hidden ? breathe() : new Promise<void>((done) => setTimeout(done, 3)));
/** The longest one wait for the card, in milliseconds. */
const PATIENCE = 6000;
/** Less once a card has let such a wait run out: Chrome sometimes does not pass on for a minute that it is done. Whole again when it answers. */
let patience = PATIENCE;
/** Goes on when the work is done or the time is up. The work itself is not stopped. */
export function within(ms: number, work: Promise<unknown>): Promise<void> {
  return new Promise((done, failed) => {
    const late = setTimeout(done, ms);
    work.then(() => done(), failed).finally(() => clearTimeout(late));
  });
}
/** Until the card has done everything it was given. Whoever asks it something before that stands still until then: a second or two on a first visit. */
async function settled(gl: WebGL2RenderingContext, alive: () => boolean): Promise<void> {
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!mark) return;
  gl.flush();
  const from = performance.now();
  let done = false;
  let late = false;
  do await nap();
  while (alive() && !gl.isContextLost() && !(done = gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.SIGNALED) && !(late = performance.now() - from >= patience));
  if (done) patience = PATIENCE;
  else if (late) patience = 500;
  gl.deleteSync(mark);
}
/** When somebody last typed or pressed something. The page is theirs for a moment then. */
let touched = -1e9;
for (const kind of ['pointerdown', 'keydown'] as const) addEventListener(kind, () => void (touched = performance.now()), { passive: true, capture: true });
const seen1 = () => onShow() && !document.hidden;
const picture = () => new Promise<void>((done) => {
  const late = setTimeout(done, 100);
  // After the picture, not before it.
  requestAnimationFrame(() => (clearTimeout(late), void breathe().then(done)));
});
/** Milliseconds of work in one go, before `rest`. */
export const share = () => (seen1() ? 5 : 8);
/** Lets the page go on. Behind the menu until its next picture, and longer while somebody types or presses. */
export async function rest(): Promise<void> {
  if (!seen1()) return breathe();
  do await picture();
  while (seen1() && performance.now() - touched < 400);
}
/** While somebody looks: the card finishes this, then the menu draws a picture. */
async function between(gl: WebGL2RenderingContext, alive: () => boolean): Promise<void> {
  if (!onShow() || document.hidden) return;
  await settled(gl, alive);
  await rest();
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
  // Not which picture: every match paints new drums and plates, and each would stay here for good. Their shader is the same.
  const key = `${side} ${alphaTest} ${map?.channel} ${alphaMap?.channel}`;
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

/** Until the card has done all it was given, so that the next picture does not wait for it. */
export const drained = (renderer: THREE.WebGLRenderer): Promise<void> => settled(renderer.getContext() as WebGL2RenderingContext, () => true);

/** Builds the shaders of something small off to the side, and comes back when it can be drawn into `target` at once. */
export async function ahead(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget): Promise<void> {
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.compile(scene, camera);
  renderer.setRenderTarget(before);
  const programs = renderer.info.programs as unknown as Program[];
  const from = performance.now();
  while (!programs.every((p) => p.isReady()) && performance.now() - from < PATIENCE) await new Promise((done) => setTimeout(done, 10));
  await settled(renderer.getContext() as WebGL2RenderingContext, () => true);
  for (const p of programs) if (p.isReady()) p.getUniforms();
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
  const gl = renderer.getContext() as WebGL2RenderingContext;
  let from = performance.now();
  const pause = async () => {
    if (onShow() && !document.hidden) {
      await between(gl, alive);
      from = performance.now();
      return;
    }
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

  // What each of them takes: three.js would ask in the picture that first shows it, while the card is still busy with the rest.
  await settled(gl, alive);
  for (const p of [...programs()]) {
    if (p.isReady()) p.getUniforms();
    if (performance.now() - from < SPEND) continue;
    await breathe();
    from = performance.now();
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
  let many = onShow() ? 1 : 2;
  let quarter = 0;
  for (let at = 0; at < line.length && alive(); ) {
    const began = performance.now();
    // A new shader costs the card most at its first use: one for each picture, while somebody looks.
    if (onShow() && at < first.length) many = 1;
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
    many = took < SPEND / 3 ? Math.min(many * 2, onShow() ? 8 : 64) : took > SPEND ? Math.max(1, many >> 1) : many;
    if (onShow() && !document.hidden) {
      await between(gl, alive);
      continue;
    }
    // The card may be a few groups behind, but no more, or all of it would pile up in front of the next picture.
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (mark) marks.push(mark);
    gl.flush();
    const waited = performance.now();
    do await breathe();
    while (marks.length > 4 && !gl.isContextLost() && gl.getSyncParameter(marks[0], gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - waited < (patience < PATIENCE ? 0 : 60) && alive());
    if (marks.length > 4) gl.deleteSync(marks.shift()!);
  }
  marks.forEach((mark) => gl.deleteSync(mark));
  await settled(gl, alive);
  spot.depthTexture?.dispose();
  spot.dispose();
  performance.measure('warm all', 'warm');
  // What the shadow map holds now is rubbish.
  renderer.shadowMap.needsUpdate = true;
}
