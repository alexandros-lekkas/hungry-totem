/**
 * Takes walls away that stand between the camera and whom it follows. Up to three planes in the world: whatever lies behind
 * one of them is not drawn, whatever it is made of, and round the edge of the room stands the wall itself, dim and in its own colour.
 *
 * The card leaves those points out by itself (clip distances): every shader that places corners gets the same few lines when it is
 * first made, so nothing is compiled later, and none that colours is touched. For now only `?roomcam=1` in the address turns it on.
 * Everybody else, a browser without that, and one that only says it can and then draws something else (`proven`) keep their walls,
 * and the camera stays on this side of them. Shadows stay whole, and so does everybody: `draw` is told who, with all they wear and hold.
 */
import * as THREE from 'three';
import { SPOTS } from '../sim/island';
import { PHONE } from './quality';

/** Where the card stands: it keeps what lies on the side `normal` points to. Metres to the left, right, up and down of `at` that belong to the room, where the frame round it ends at the sides, and how high it is. */
export interface Plane { normal: THREE.Vector3; at: THREE.Vector3; left: number; right: number; top: number; bottom: number; ends: [number, number]; high: number }

/** How many planes can be taken away here, none in some browsers. Written by `Cutter`, read by camera.ts. */
export const CUTS = { most: 3 };

/** To the horizon: any nearer and a strip of sky shows past the end of a wall one looks along. */
const FAR = 5000;
const DISTANCES = 0x3000;

const MAIN = /void\s+main\s*\(\s*(void)?\s*\)/;
/** In a shader that draws the frame itself, which stays. */
const WHOLE = '// whole';
const DARK = '#040508';
const BLOCK = 'layout(std140) uniform Cut { highp vec4 cuts[3]; };';
const inVertex = (s: string) => `${s.replace(/^(#version 300 es\s*\n)/, '$1#extension GL_ANGLE_clip_cull_distance : require\n').replace(MAIN, 'void drawn()')}
${BLOCK}
out highp float gl_ClipDistance[3];
void main() {
  drawn();
  ${[0, 1, 2].map((i) => `gl_ClipDistance[${i}] = ${s.includes(WHOLE) ? '1.0' : `dot(cuts[${i}], gl_Position)`};`).join('\n  ')}
}
`;

/** Off until real Macs and Windows computers have tried it: `?roomcam=1` tries it anywhere. */
const ON: boolean = false;
/** Once it is on: the three distances take room from what a shader hands on from corners to colours, and small cards have little of it.
 * Phones and tablets keep their walls until a real one has tried it. */
const ROOM = 30;
export const roomy = (gl: WebGL2RenderingContext, touch = PHONE, search = typeof location === 'undefined' ? '' : location.search, on = ON): boolean =>
  new URLSearchParams(search).get('roomcam') === '1' || (on && !touch && (gl.getParameter(gl.MAX_VARYING_VECTORS) as number) >= ROOM);

/** Tries it on four pixels before any shader of the game gets those lines: a card that fails here would show nothing at all. */
export function proven(gl: WebGL2RenderingContext): boolean {
  const made: (() => void)[] = [];
  const undo = <T>(thing: T, f: (it: T) => void): T => { made.unshift(() => f(thing)); return thing; };
  try {
    // Faults from before are not this one's.
    for (let i = 0; i < 9 && gl.getError(); i++);
    for (const k of [gl.SCISSOR_TEST, gl.CULL_FACE, gl.BLEND, gl.DEPTH_TEST, gl.STENCIL_TEST]) if (gl.isEnabled(k)) { gl.disable(k); undo(k, (it) => gl.enable(it)); }
    undo(gl.getParameter(gl.VIEWPORT) as Int32Array, ([x, y, w, h]) => gl.viewport(x, y, w, h));
    undo(gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null, (it) => gl.useProgram(it));
    undo(gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null, (it) => gl.bindVertexArray(it));
    undo(gl.getParameter(gl.RENDERBUFFER_BINDING) as WebGLRenderbuffer | null, (it) => gl.bindRenderbuffer(gl.RENDERBUFFER, it));
    undo(gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null, (it) => gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, it));
    undo(gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null, (it) => gl.bindFramebuffer(gl.READ_FRAMEBUFFER, it));

    const program = undo(gl.createProgram(), (it) => gl.deleteProgram(it));
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, inVertex('#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }')],
      [gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;\nout vec4 color;\nvoid main() { color = vec4(1.0); }'],
    ] as const) {
      const shader = undo(gl.createShader(kind)!, (it) => gl.deleteShader(it));
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    gl.bindVertexArray(undo(gl.createVertexArray(), (it) => gl.deleteVertexArray(it)));
    // Only what is right of the middle stays.
    const planes = undo(gl.createBuffer(), (it) => gl.deleteBuffer(it));
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, planes);
    gl.bufferData(gl.UNIFORM_BUFFER, new Float32Array([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), gl.STATIC_DRAW);
    const target = undo(gl.createRenderbuffer(), (it) => gl.deleteRenderbuffer(it));
    gl.bindRenderbuffer(gl.RENDERBUFFER, target);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 4, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, undo(gl.createFramebuffer(), (it) => gl.deleteFramebuffer(it)));
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, target);
    gl.viewport(0, 0, 4, 1);
    undo(DISTANCES, (it) => gl.disable(it));
    const drawn = (): string => {
      const seen = new Uint8Array(16);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, 4, 1, gl.RGBA, gl.UNSIGNED_BYTE, seen);
      return [0, 4, 8, 12].map((i) => (seen[i] > 250 ? 1 : seen[i] < 5 ? 0 : 'x')).join('');
    };
    gl.enable(DISTANCES);
    const half = drawn();
    // And whole again, as people are drawn.
    gl.disable(DISTANCES);
    return half === '0011' && drawn() === '1111' && !gl.getError();
  } catch {
    return false;
  } finally {
    // The last made goes first, so each is let go before what was there comes back.
    try { for (const f of made) f(); for (let i = 0; i < 9 && gl.getError(); i++); } catch { /* Nothing left to tidy. */ }
  }
}

export class Cutter {
  /** Round the edge of the room, one for each plane. */
  readonly frames = new THREE.Group();
  private gl: WebGL2RenderingContext;
  private buffer: WebGLBuffer | null = null;
  private data = new Float32Array(12);
  private on = 0;
  /** What is never cut, and whether the card is cutting at this moment. */
  private whole = new Set<THREE.Object3D>();
  private cutting = false;

  constructor(private renderer: THREE.WebGLRenderer) {
    const gl = (this.gl = renderer.getContext() as WebGL2RenderingContext);
    const can = () => gl.getExtension('WEBGL_clip_cull_distance');
    CUTS.most = can() && roomy(gl) && proven(gl) ? 3 : 0;
    if (CUTS.most) {
      const make = gl.shaderSource.bind(gl);
      gl.shaderSource = (shader, source) => make(shader, source.startsWith('#version 300 es') && gl.getShaderParameter(shader, gl.SHADER_TYPE) === gl.VERTEX_SHADER ? inVertex(source) : source);
      this.fill();
      // A lost card comes back empty.
      renderer.domElement.addEventListener('webglcontextrestored', () => { can(); this.fill(); });
      // Shadows are drawn in between, seen from the moon.
      const { shadowMap } = renderer;
      const shadows = shadowMap.render.bind(shadowMap);
      shadowMap.render = (...a: Parameters<typeof shadows>) => { this.set(false); shadows(...a); this.set(true); };
      // Somebody in a doorway reaches through the place where the wall is taken away.
      const one = renderer.renderBufferDirect.bind(renderer);
      renderer.renderBufferDirect = (...a: Parameters<typeof one>) => {
        const spare = this.cutting && this.whole.has(a[4]);
        if (spare) this.clip(false);
        one(...a);
        if (spare) this.clip(true);
      };
    }
    const map = boards();
    for (let i = 0; i < 3; i++) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24), 3).setUsage(THREE.DynamicDrawUsage));
      // An outer square and an inner one.
      g.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(16), 2).setUsage(THREE.DynamicDrawUsage));
      const material = new THREE.MeshBasicMaterial({ color: DARK, map, side: THREE.DoubleSide, fog: false, toneMapped: false });
      material.onBeforeCompile = (s) => { s.vertexShader = `${WHOLE}\n${s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999);')}`; };
      const m = new THREE.Mesh(g, material);
      m.frustumCulled = false;
      m.visible = false;
      this.frames.add(m);
    }
  }

  private fill(): void {
    const { gl } = this;
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.buffer);
    gl.bufferData(gl.UNIFORM_BUFFER, 48, gl.DYNAMIC_DRAW);
    // Every shader looks at the first place unless told otherwise, and nothing else in the game uses these.
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.buffer);
  }
  private clip(on: boolean): void {
    for (let i = 0; i < this.on; i++) if (on) this.gl.enable(DISTANCES + i); else this.gl.disable(DISTANCES + i);
  }
  private set(on: boolean): void {
    const { gl } = this;
    if (!this.on) return;
    this.clip((this.cutting = on));
    if (!on) return;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.buffer);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.data);
  }

  /** Draws the scene without what lies behind the planes. `whole`: people and what they hold, which no plane goes through. */
  draw(planes: readonly Plane[], camera: THREE.PerspectiveCamera, scene: () => void, whole: readonly THREE.Object3D[] = []): void {
    this.frames.children.forEach((m, i) => { m.visible = i < planes.length; if (planes[i]) this.frame(m as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>, planes[i]); });
    if (!planes.length) return scene();
    camera.updateMatrixWorld();
    // In the card's own space, which every shader ends in.
    TO.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert().transpose();
    this.data.fill(0);
    planes.forEach((p, i) => PLANE.set(p.normal.x, p.normal.y, p.normal.z, -p.normal.dot(p.at)).applyMatrix4(TO).toArray(this.data, i * 4));
    this.whole.clear();
    for (const o of whole) o.traverseVisible((q) => this.whole.add(q));
    this.on = planes.length;
    this.set(true);
    // Where the look never comes into the room it is dark too, not the colour of the sky.
    const { renderer } = this, alpha = renderer.getClearAlpha();
    renderer.getClearColor(OLD);
    renderer.setClearColor((this.frames.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.color, 1);
    scene();
    renderer.setClearColor(OLD, alpha);
    this.set(false);
    this.on = 0;
  }

  private frame({ geometry: g, material }: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>, p: Plane): void {
    const at = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute;
    paint(p, material.color);
    const flat = Math.abs(p.normal.y) > 0.7;
    if (flat) ALONG.set(1, 0, 0).addScaledVector(p.normal, -p.normal.x).normalize(); else ALONG.set(p.normal.z, 0, -p.normal.x).normalize();
    UP.crossVectors(p.normal, ALONG);
    if (!flat && UP.y < 0) UP.negate();
    // Boards stay where they are while you walk.
    const [along, up] = [p.at.dot(ALONG) % 2, p.at.dot(UP) % 2];
    const put = (i: number, a: number, u: number) => { SPOT.copy(p.at).addScaledVector(p.normal, -0.012).addScaledVector(ALONG, a).addScaledVector(UP, u); at.setXYZ(i, SPOT.x, SPOT.y, SPOT.z); uv.setXY(i, (a + along) / 2, (u + up) / 2); };
    // At a corner with another plane it ends there, with nothing at that side.
    const [l, r, t, b] = [Math.min(p.left, p.ends[0]), Math.min(p.right, p.ends[1]), Math.min(p.top, p.high), p.bottom].map((v) => Math.min(v, FAR));
    const [from, to] = [-Math.min(p.ends[0], FAR), Math.min(p.ends[1], FAR)];
    put(0, from, -FAR); put(1, to, -FAR); put(2, to, Math.min(p.high, FAR)); put(3, from, Math.min(p.high, FAR));
    put(4, -l, -b); put(5, r, -b); put(6, r, t); put(7, -l, t);
    at.needsUpdate = uv.needsUpdate = true;
  }
}
const [TO, PLANE, OLD] = [new THREE.Matrix4(), new THREE.Vector4(), new THREE.Color()];
const PLANKS = '#e0a47c';
const LAMP = new THREE.Color(1.25, 0.72, 0.5);
const [ALONG, UP, SPOT] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

/** The colour of the wall that is not drawn, as in deep shade. */
function paint(p: Plane, to: THREE.Color): void {
  let best = 3;
  // What is made in one piece, such as the wreck, has no walls to ask: planks in lamplight.
  to.set(PLANKS);
  for (const s of SPOTS) {
    const [dx, dz, sn, cs] = [p.at.x - s.x, p.at.z - s.z, Math.sin(s.turn), Math.cos(s.turn)];
    if (Math.hypot(dx, dz) > 26) continue;
    const [x, z] = [dx * cs - dz * sn, dx * sn + dz * cs];
    for (const b of s.blocks) {
      // Boards, or walls of stone.
      if (Math.min(b.hx, b.hz) > (b.hy > 0.7 && Math.max(b.hx, b.hz) > 0.7 ? 0.55 : 0.2) || b.hy < 0.3 || Math.max(b.hx, b.hz) < 0.3 || b.turn) continue;
      const d = Math.hypot(Math.max(Math.abs(x - b.x) - b.hx, 0), Math.max(Math.abs(z - b.z) - b.hz, 0));
      if (d < best) { best = d; to.set(b.color); }
    }
  }
  // Warm, as lamps make it, and every wall as dim as the next: dark, but to be seen as a wall.
  to.multiply(LAMP);
  to.multiplyScalar(0.026 / Math.max(to.r, to.g, to.b, 1e-3));
}
/** Boards two metres wide and high, light and dark, for the colour to shine through. */
function boards(): THREE.DataTexture {
  const n = 64, data = new Uint8Array(n * n * 4).fill(255);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const row = y >> 3, seam = (x + row * 27) % n;
    const v = y % 8 === 0 || seam === 0 ? 150 : 215 + ((row * 37) % 5) * 7 + (y % 8 === 7 ? 10 : 0);
    data.fill(v, (y * n + x) * 4, (y * n + x) * 4 + 3);
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  [t.magFilter, t.minFilter, t.generateMipmaps] = [THREE.LinearFilter, THREE.LinearMipmapLinearFilter, true];
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Is this point behind one of them, and so not drawn? */
export const isCut = (planes: readonly Plane[], x: number, y: number, z: number): boolean =>
  planes.some(({ normal: n, at }) => (x - at.x) * n.x + (y - at.y) * n.y + (z - at.z) * n.z < 0);
