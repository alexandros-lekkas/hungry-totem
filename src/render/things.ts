/**
 * Loose things: the totem, the lantern, what you carry, and what lies about. Their shapes are formulas in tools/things/,
 * baked into src/things by `node tools/things.mjs`. This file loads them, gives them their light and moves the totem's face.
 */
import * as THREE from 'three';
import { lost } from '../net/newpage';
import type { ItemKind } from '../sim/game';
import { makeCake } from './twists/cake';
import type { LooseKind } from '../sim/island';
import { PLAIN, WIND, rimmed } from './surface';
import { unpackThing } from './thingfile';
import { slim, thrifty } from './thrift';

const FILES = import.meta.glob<string>('../things/*.bin', { query: '?url', import: 'default', eager: true });

// --- Loading -------------------------------------------------------------------------------------------------

const made = new Map<string, THREE.BufferGeometry>();
const waiting: Promise<void>[] = [];
const IDOLS = new Set(['totem', 'giant', 'idol']);

/** A baked shape. Empty at first, filled in as soon as its file is here. */
function thing(name: string): THREE.BufferGeometry {
  const old = made.get(name);
  if (old) return old;
  const g = new THREE.BufferGeometry();
  g.userData.keep = true;
  made.set(name, g);
  waiting.push(load(name).then((m) => {
    g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
    g.setAttribute('color', new THREE.BufferAttribute(m.color, 4));
    const count = m.position.length / 3;
    const own = new Uint8Array(count * 2);
    const bone = new Uint8Array(count * 4);
    const all = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      own.set([m.extra[i * 3], m.extra[i * 3 + 1]], i * 2);
      bone[i * 4] = m.extra[i * 3 + 2];
      all[i * 4] = 255;
    }
    g.setAttribute('own', new THREE.BufferAttribute(own, 2, true));
    if (IDOLS.has(name)) {
      // The bone and the glow of the cracks share a number.
      const crack = new Uint8Array(count * 4);
      for (let i = 0; i < count; i++) {
        crack[i * 4] = (bone[i * 4] >> 3) * 8.2;
        bone[i * 4] &= 7;
      }
      g.setAttribute('crack', new THREE.BufferAttribute(crack, 4, true));
    }
    if (name === 'totem') g.setAttribute('skinIndex', new THREE.BufferAttribute(bone, 4)).setAttribute('skinWeight', new THREE.BufferAttribute(all, 4, true));
    g.setIndex(new THREE.BufferAttribute(count > 65535 ? m.index : new Uint16Array(m.index), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    slim(g);
  }));
  return g;
}
async function load(name: string): Promise<ReturnType<typeof unpackThing>> {
  for (let wait = 500; ; wait = Math.min(8000, wait * 2)) {
    try {
      const file = await fetch(FILES[`../things/${name}.bin`]);
      if (!file.ok) {
        void lost();
        throw new Error(`${file.status}`);
      }
      return unpackThing(new Uint8Array(await new Response(file.body!.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()));
    } catch {
      await new Promise((done) => setTimeout(done, wait));
    }
  }
}
for (const path of Object.keys(FILES)) thing(path.split('/').pop()!.replace('.bin', ''));
/** Matches wait for this, so nothing is ever missing or half there. */
export const thingsReady = Promise.all(waiting);

// --- What they are made of -------------------------------------------------------------------------------------

/** A thing's own light: its colour, how fast it flickers, how dry and dead it has become, and what shines through its cracks. */
interface Own { light: { value: THREE.Color }; bright: { value: THREE.Color }; flicker: { value: number }; dry: { value: number }; crack: { value: THREE.Color } }
const plainOwn = (color: string, power: number, flicker: number): Own => ({
  light: { value: new THREE.Color(color).multiplyScalar(power) }, bright: { value: new THREE.Color(1, 1, 1) }, flicker: { value: flicker }, dry: { value: 0 }, crack: { value: new THREE.Color(0, 0, 0) },
});

function matter(own: Own): THREE.MeshStandardMaterial {
  const material = rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 0.2, { color: '#8fb2e6' });
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (s, r) => {
    before.call(material, s, r);
    Object.assign(s.uniforms, { ownLight: own.light, ownBright: own.bright, ownFlicker: own.flicker, dry: own.dry, ownCrack: own.crack, ownTime: WIND });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 own;\nattribute float crack;\nvarying vec2 vOwn;\nvarying float vCrack;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = own;\nvCrack = crack;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vOwn;\nvarying float vCrack;\nuniform vec3 ownLight, ownBright, ownCrack;\nuniform float ownFlicker, dry, ownTime;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(vOwn.x, 0.08, 1.0);
        // Without food its colours drain, and the moss goes grey and brown.
        float mossy = smoothstep(0.0, 0.05, diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 0.92);
        diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.35, 0.5, 0.15)) * mix(vec3(0.82, 0.76, 0.8), vec3(0.92, 0.84, 0.62), mossy), dry * 0.75);`)
      .replace('#include <opaque_fragment>', `
        vec3 base = max(diffuseColor.rgb, vec3(0.012));
        // Next to a lamp it gets warm, never white.
        float lum = dot(outgoingLight, vec3(0.3, 0.55, 0.15)) / dot(base, vec3(0.3, 0.55, 0.15));
        outgoingLight *= lum > 0.6 ? (0.6 + (lum - 0.6) / (1.0 + (lum - 0.6) * 1.1)) / lum : 1.0;
        // Coloured light never quite drowns the paint, least of all the green pool in front of the totem's own face.
        vec3 shone = outgoingLight / base;
        outgoingLight = mix(outgoingLight, base * dot(shone, vec3(0.3, 0.55, 0.15)), smoothstep(0.0, 0.8, (shone.g - max(shone.r, shone.b)) / max(shone.g, 0.001)) * 0.7);
        float beat = 1.0 + ownFlicker * (sin(ownTime * 11.0) * 0.5 + sin(ownTime * 23.0 + 1.0) * 0.3 + sin(ownTime * 5.3 + 2.0) * 0.4);
        outgoingLight += ownLight * vOwn.y * beat * (0.12 + sqrt(base)) * (1.0 - shine) + ownCrack * vCrack * vCrack * beat;
        outgoingLight = mix(outgoingLight, outgoingLight * ownBright, shine);
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'thing';
  return material;
}
/** Everything that does not light itself, and embers. */
export const stuff = matter(plainOwn('#ff6a1f', 1.5, 0.12));
const lamplit = matter(plainOwn('#ffae52', 1.15, 0.1));
/** The old one at its landmark. */
export const ancient = matter(plainOwn('#9fd07a', 0.5, 0.3));

const solid = (name: string, material = stuff): THREE.Mesh => {
  const mesh = new THREE.Mesh(thing(name), material);
  thrifty(mesh);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};

// --- Scenery and things that roll -------------------------------------------------------------------------------

export const barrel = () => thing('barrel');
export const bonfire = () => thing('bonfire');
/** A sheet of paper nailed to a crooked post. */
export const makeNote = () => thing('note');
let old: THREE.BufferGeometry | undefined;
export const tiki = () => {
  if (!old) {
    old = thing('giant').clone().scale(6, 6.1, 6);
    old.computeBoundingSphere();
  }
  return old;
};
/** Its small brothers in stone, light enough to stand about in numbers. */
let small: THREE.BufferGeometry | undefined;
export const idol = () => (small ??= thing('idol').clone());
export const makeProp = (kind: LooseKind): THREE.BufferGeometry => thing(kind);

const FILE: Record<Exclude<ItemKind, 'totem' | 'cake'>, string> = { 'fuel can': 'fuel', battery: 'battery', propeller: 'propeller', coconut: 'coconut', fish: 'fish', bandage: 'bandage', snare: 'snare', musket: 'musket', powder: 'powder' };
export const makeItem = (kind: ItemKind): THREE.Object3D => {
  if (kind === 'totem') return makeTotem().root;
  if (kind === 'cake') return makeCake();
  const mesh = solid(FILE[kind]);
  if (kind === 'fuel can' || kind === 'propeller') {
    const holds = solid(kind === 'propeller' ? 'wedge' : 'chains');
    holds.visible = false;
    mesh.add(holds);
  }
  if (kind === 'musket') mesh.add(solid('cock'));
  return mesh;
};
/** Chains on the fuel can, and a log over the propeller. They rattle whenever somebody works on them. */
export function showStuck(item: THREE.Object3D, stuck: number, time: number): void {
  const holds = item.children[0];
  if (!holds) return;
  holds.visible = stuck > 0;
  const mine = item.userData as { stuck?: number; jolt?: number };
  if (mine.stuck !== undefined && stuck < mine.stuck) mine.jolt = time + 0.25;
  mine.stuck = stuck;
  const left = Math.max(0, (mine.jolt ?? 0) - time) * 4;
  holds.rotation.set(Math.sin(time * 52) * 0.05 * left, Math.sin(time * 44) * 0.05 * left, 0);
}

// --- The lantern -----------------------------------------------------------------------------------------------

/** Flame, glass and the glow round them, all in one go. Each point knows which of the three it belongs to. */
const lit = (() => {
  const g = new THREE.BufferGeometry();
  const pos: number[] = [], kind: number[] = [], nor: number[] = [], index: number[] = [];
  const rows: [number, number][] = [[0.066, -0.396], [0.08, -0.372], [0.086, -0.33], [0.084, -0.27], [0.076, -0.225], [0.066, -0.206]];
  const sides = 18;
  rows.forEach(([r, y], j) => {
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
      nor.push(Math.sin(a), (j - 2.5) * 0.18, Math.cos(a));
      kind.push(0);
      if (j < rows.length - 1 && i < sides) {
        const q = j * (sides + 1) + i;
        index.push(q, q + 1, q + sides + 2, q, q + sides + 2, q + sides + 1);
      }
    }
  });
  for (const k of [1, 2]) {
    const q = pos.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y, 0); nor.push(0, 0, 1); kind.push(k); }
    index.push(q, q + 1, q + 2, q, q + 2, q + 3);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)).setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1));
  g.setIndex(index);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.3, 0), 0.5);
  g.userData.keep = true;
  return g;
})();
const flame = new THREE.ShaderMaterial({
  // Without the passes over the whole picture, light on light adds up to white.
  defines: PLAIN ? { PLAIN: '' } : {},
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { time: WIND, seed: { value: 0 }, blow: { value: new THREE.Vector3() } },
  vertexShader: `attribute float kind; varying float vKind; varying vec2 at; varying vec3 vN, vV; varying float vSeed; uniform float seed; uniform vec3 blow;
    void main() {
      vKind = kind;
      vSeed = seed;
      vec4 p;
      if (kind < 0.5) { p = modelViewMatrix * vec4(position, 1.0); at = vec2(0.0, position.y); }
      else {
        at = position.xy;
        vec3 c = (modelViewMatrix * vec4(0.0, -0.312, 0.0, 1.0)).xyz;
        if (kind < 1.5) {
          vec3 up = normalize((modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          vec3 side = normalize(cross(up, -c));
          // It cowers and leans away from what it fears.
          float fear = length(blow), high = position.y * 0.5 + 0.5;
          p = vec4(c + side * position.x * 0.062 * (1.0 - 0.35 * fear) + up * (high * 0.158 * (1.0 - 0.5 * fear) - 0.05) + mat3(viewMatrix) * blow * high * high * 0.045, 1.0);
        } else p = vec4(c + vec3(position.xy * 0.34, 0.0) + normalize(-c) * 0.2, 1.0);
      }
      vN = normalize(normalMatrix * normal); vV = -p.xyz;
      gl_Position = projectionMatrix * p;
    }`,
  fragmentShader: `varying float vKind; varying vec2 at; varying vec3 vN, vV; varying float vSeed; uniform float time;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
    void main() {
      float t = time + vSeed * 7.0;
      float beat = 1.0 + 0.1 * sin(t * 11.0) + 0.07 * sin(t * 23.0 + 1.0);
      vec3 c;
      if (vKind < 0.5) {
        // Old glass: warm where the flame is behind it, bright along its edges.
        float edge = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.5);
        float near = exp(-pow((at.y + 0.315) / 0.055, 2.0));
        c = vec3(1.0, 0.5, 0.16) * (0.03 + 0.15 * near) * beat + vec3(1.0, 0.56, 0.22) * edge * (0.07 + 0.15 * near);
      } else if (vKind < 1.5) {
        float y = at.y * 0.5 + 0.5;
        float x = at.x * 1.45 + (noise(vec2(y * 2.0 - t * 2.2, vSeed)) - 0.5) * 1.0 * y * y + sin(t * 3.1) * 0.12 * y;
        float tall = 0.8 + 0.2 * noise(vec2(t * 3.0, 4.0));
        float v = y / tall;
        // A drop: round below, a licking point above.
        float wide = 0.78 * pow(max(0.0, 1.0 - v), 0.62) * smoothstep(-0.02, 0.3, v);
        float in1 = smoothstep(0.0, 0.34, wide - abs(x));
        float core = smoothstep(0.12, 0.6, wide - abs(x) - 0.14 * v);
        c = mix(vec3(1.0, 0.22, 0.03), vec3(1.0, 0.45, 0.07), in1) * in1 * 1.5 + vec3(0.9, 0.7, 0.26) * core * 1.1;
        c += vec3(0.1, 0.22, 0.7) * smoothstep(0.24, 0.05, v) * in1 * 0.7;
      } else {
        float r = length(at);
        c = vec3(1.0, 0.5, 0.16) * pow(max(0.0, 1.0 - r), 3.0) * 0.12 * beat;
      }
      #ifdef PLAIN
        c *= 0.3;
      #endif
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      // Black must add nothing, whatever the grading does to it.
      gl_FragColor.rgb *= smoothstep(0.0, 0.004, c.r);
    }`,
});
/** Hangs from the hand: the middle of its grip is at 0 and runs along x. */
export function makeLantern(): THREE.Object3D {
  const lamp = solid('lantern', lamplit);
  const light = new THREE.Mesh(lit, flame);
  light.renderOrder = 4;
  // One flame for all, so each sets its own before it is drawn. `userData.blow` points away from danger, up to 1 long.
  const seed = Math.random() * 3;
  const blow = (lamp.userData.blow = new THREE.Vector3());
  light.onBeforeRender = () => {
    flame.uniforms.seed.value = seed;
    flame.uniforms.blow.value.copy(blow);
    flame.uniformsNeedUpdate = true;
  };
  lamp.add(light);
  return lamp;
}

// --- The hungry one ----------------------------------------------------------------------------------------------

export interface Mood {
  /** 0 to 100. */
  belly: number;
  /** Seconds it still wants to talk. */
  talk: number;
  bloodMoon: boolean;
  /** Where it looks, from -1 to 1. Without it, wherever it likes. */
  gaze?: { x: number; y: number };
}
export interface Totem {
  root: THREE.Group;
  update(mood: Mood, dt: number, time: number): void;
}
/** Where each moving part turns: stone, jaw, the coals in the eyes, what drips. The same order as in tools/things/totem.ts. */
const PIVOTS: [number, number, number][] = [[0, 0, 0], [0, 0.4, 0.1], [0.19, 0.886, 0.16], [-0.19, 0.886, 0.16], [0.13, 0.475, 0.455]];
const [JAW, COAL, DRIP] = [1, 2, 4];
const FED = new THREE.Color('#9fd873'), WEAK = new THREE.Color('#c2b45c'), MAD = new THREE.Color('#ff2a10');

/** Smoke that seeps from its eyes and mouth, or dust and crumbs that fall while the stone grinds. One draw. */
function makeMotes(smoke: boolean): THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  const g = new THREE.InstancedBufferGeometry();
  const count = smoke ? 12 : 16;
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('puff', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: count }, (_, i) => i)), 1));
  g.instanceCount = count;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { time: WIND, amount: { value: 0 } }, defines: smoke ? { SMOKE: '' } : {},
    vertexShader: `attribute float puff; uniform float time, amount; varying vec2 at; varying float fade;
      void main() {
        #ifdef SMOKE
          float life = fract(time * 0.4 + puff * 0.0833);
          float from = mod(puff, 3.0);
          vec3 c = from < 0.5 ? vec3(0.19, 0.95, 0.4) : from < 1.5 ? vec3(-0.19, 0.95, 0.4) : vec3(0.06 * sin(puff * 5.0), 0.6, 0.44);
          c += vec3(sin(puff * 2.4 + life * 4.0) * 0.05 * life, life * 0.62, 0.1 * sqrt(life));
          float size = 0.03 + 0.12 * life;
          fade = smoothstep(0.0, 0.15, life) * (1.0 - life) * amount;
        #else
          float life = fract(time * (0.9 + 0.3 * fract(puff * 0.37)) + puff * 0.413);
          float under = mod(puff, 3.0) < 1.0 ? 1.0 : 0.0;
          vec3 c = vec3((fract(puff * 0.618) - 0.5) * 0.56, mix(0.45, 1.0, under), mix(0.5, 0.45, under));
          c += vec3(0.0, -life * life * 0.55, 0.05 * life);
          float crumb = step(0.7, fract(puff * 0.29));
          float size = mix(0.012 + 0.05 * life, 0.006, crumb);
          fade = smoothstep(0.0, 0.05, life) * (1.0 - life) * amount * mix(0.5, 1.6, crumb);
        #endif
        vec4 p = modelViewMatrix * vec4(c, 1.0);
        float a = puff + life * 2.0;
        p.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * size * length(modelMatrix[1].xyz);
        at = position.xy;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `varying vec2 at; varying float fade;
      void main() {
        float r = length(at);
        #ifdef SMOKE
          r = length(at + 0.12 * sin(at.yx * 5.0));
          gl_FragColor = vec4(vec3(0.16, 0.12, 0.13), smoothstep(1.0, 0.1, r) * fade * 0.7);
        #else
          gl_FragColor = vec4(vec3(0.2, 0.18, 0.18), smoothstep(1.0, 0.1, r) * min(1.0, fade * 0.6));
        #endif
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 5;
  return mesh;
}

/** It is stone: nothing on it bends. It has a slab that grinds, a dim light far inside its eyes, and cracks. */
export function makeTotem(): Totem {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  // It is carried around, so it is a little smaller than the formula.
  inner.scale.setScalar(0.93);
  root.add(inner);
  const own: Own = { ...plainOwn('#ffffff', 1, 0.1), light: { value: FED.clone() }, bright: { value: FED.clone() } };
  const mesh = new THREE.SkinnedMesh(thing('totem'), matter(own));
  thrifty(mesh);
  mesh.castShadow = mesh.receiveShadow = true;
  // Its parts never leave the space round the stone.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.65, 0), 1.05);
  mesh.boundingBox = new THREE.Box3(new THREE.Vector3(-0.8, -0.1, -0.8), new THREE.Vector3(0.8, 1.4, 0.8));
  const bones = PIVOTS.map((p, i) => {
    const b = new THREE.Bone();
    b.position.set(...p);
    if (i === DRIP) b.position.sub(new THREE.Vector3(...PIVOTS[JAW]));
    return b;
  });
  bones.forEach((b, i) => i && bones[i === DRIP ? JAW : 0].add(b));
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  const smoke = makeMotes(true), dust = makeMotes(false);
  inner.add(mesh, smoke, dust);

  const now = { hunger: 0.4, mad: 0, jaw: 0, x: 0, y: 0, coal: 0.5, voice: 0 };
  const look = { x: 0, y: 0, next: 0, dim: 6, out: 0 };
  const light = new THREE.Color();
  return {
    root,
    update({ belly, talk, bloodMoon, gaze }, dt, time) {
      const ease = (k: keyof typeof now, to: number, speed: number) => (now[k] += (to - now[k]) * (1 - Math.exp(-speed * dt)));
      const hunger = ease('hunger', Math.min(1, Math.max(0, 1 - belly / 78)), 2);
      const mad = ease('mad', belly < 18 || bloodMoon ? 1 : 0, 1.6);
      const voice = ease('voice', talk > 0 ? 1 : 0, 6);
      // --- Eyes: the light moves in the dark, slowly, and then stays on something for a long time ---
      if (time > look.next) {
        look.next = time + 2.5 + Math.random() * (mad > 0.5 ? 2 : 5);
        look.x = (Math.random() - 0.5) * 0.036;
        look.y = (Math.random() - 0.5) * 0.02;
      }
      // Now and then it gutters, as if there were nobody in there.
      if (time > look.dim) {
        look.dim = time + 5 + Math.random() * 8;
        look.out = 0.5;
      }
      look.out -= dt;
      ease('x', gaze ? gaze.x * 0.075 : look.x, 3);
      ease('y', gaze ? -gaze.y * 0.05 : look.y, 3);
      const speech = voice * (0.35 + 0.65 * Math.abs(Math.sin(time * 9.5) * Math.sin(time * 4.1 + 1)));
      ease('coal', look.out > 0 && mad < 0.5 ? 0.12 : 0.42 - hunger * 0.15 * (1 - mad) + voice * 0.2 + speech * 0.3 + mad * 0.75, look.out > 0 ? 9 : 5);
      for (const i of [0, 1]) {
        const coal = bones[COAL + i];
        coal.position.set(PIVOTS[COAL + i][0] + now.x, PIVOTS[COAL + i][1] + now.y, PIVOTS[COAL + i][2]);
        coal.scale.setScalar((0.75 + now.coal * 0.55) * (1 + 0.05 * Math.sin(time * 1.7 + i * 2.4)));
      }
      // --- The slab: it drops a finger's width and grinds from side to side ---
      const jaw = ease('jaw', Math.max(speech * 0.75, hunger * hunger * 0.25, mad * 0.8), 18);
      bones[JAW].position.set(voice * Math.sin(time * 6.7) * 0.006 + mad * Math.sin(time * 57) * 0.002, PIVOTS[JAW][1] - jaw * 0.055, PIVOTS[JAW][2]);
      // Something dark gathers on the lip, grows long and lets go.
      const drop = (time * (0.22 + mad * 0.3)) % 1;
      const falls = Math.max(0, drop - 0.82) / 0.18;
      const wet = hunger > 0.5 ? 1 : 1e-3;
      bones[DRIP].scale.set(wet, wet * Math.max(0.05, falls ? 0.5 : (drop / 0.82) ** 2 * 1.5), wet);
      bones[DRIP].position.y = PIVOTS[DRIP][1] - PIVOTS[JAW][1] - (falls ? 0.1 + falls * falls * 0.42 : 0);
      // --- Light: a dim old green, then a thin yellow, then red that beats ---
      const beat = Math.max(0, Math.sin(time * 4.6)) ** 3;
      light.copy(FED).lerp(WEAK, hunger * 0.8).lerp(MAD, mad);
      own.light.value.copy(light).multiplyScalar(now.coal * (1 + mad * 0.5 * beat));
      own.bright.value.copy(light).multiplyScalar(0.35 + now.coal * 1.1 + mad * 0.5 * beat);
      own.crack.value.copy(light).multiplyScalar(Math.max(0, hunger - 0.35) * 0.3 * (1 - mad) + mad * (0.75 + 0.8 * beat));
      own.flicker.value = 0.08 + hunger * 0.25 * (1 - mad);
      own.dry.value = Math.max(hunger - 0.25, 0) * 1.1 * (1 - mad * 0.4);
      // --- The whole stone trembles, it never dances ---
      const shake = mad * 0.007 * (0.4 + 0.6 * beat) + speech * 0.002;
      mesh.position.set(Math.sin(time * 61) * shake, Math.max(0, Math.sin(time * 47)) * shake, Math.cos(time * 53) * shake);
      smoke.visible = mad > 0.03;
      smoke.material.uniforms.amount.value = mad;
      dust.visible = voice > 0.03 || mad > 0.03;
      dust.material.uniforms.amount.value = Math.max(voice, mad * 0.7);
    },
  };
}
