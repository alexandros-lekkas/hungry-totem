/**
 * Trees and rocks far off in the mist are flat pictures of themselves, all of them in one call. Each kind is painted once,
 * from eight sides: its colours, and which way every bit of it faces. So the moon and the mist light a picture like the real thing.
 */
import * as THREE from 'three';
import { ahead, rest } from './warm';
import type { DecorKind } from '../sim/island';
import { PLAIN, rimmed } from './surface';

/** What is worth a picture, and the size of one side of it in pixels. */
const KINDS: Partial<Record<DecorKind | 'giant', number>> = {
  jungle: 256, giant: 256, tree: 256, palm: 256, dead: 128, bush: 128, boulder: 128, rock: 128,
  tent: 64, suitcase: 64, sign: 64, grave: 64, hammock: 64, cart: 64, rack: 64, dummy: 64, fallen: 64, well: 64, bones: 64, umbrella: 64, lounger: 64, rowboat: 64, trampoline: 64, locker: 64,
};
const SIDES = 8;
const WIDE = 2048;
const HIGH = 1536;
/** Room round the edge of a picture, so its neighbour never shows. */
const PAD = 0.03;
const MOST = 1600;

/** Where each kind has its row in the sheets. */
const PLACE = new Map<DecorKind, [x: number, y: number]>();
let [column, row] = [0, 0];
for (const [kind, size] of Object.entries(KINDS) as [DecorKind, number][]) {
  PLACE.set(kind, [column, row]);
  column += size * SIDES;
  if (column === WIDE) [column, row] = [0, row + size];
}

interface Cell { x: number; y: number; size: number; /** Metres from edge to edge, and the height of its lower edge. */ long: number; low: number }

/** Colours are kept as square roots, or the dark ones would show steps. */
const BAKE = `
  gl_FragColor = side < 0.5 ? vec4(sqrt(max(diffuseColor.rgb, 0.0)), 1.0) : vec4(inverseTransformDirection(normal, viewMatrix) * 0.5 + 0.5, leafy);`;

/**
 * At the edge of a leaf part of what is read is the empty sheet. Where edges are hard that part would stay as a dark line round
 * the tree, and as pale moss on its trunk. So there the sheet is empty at 0, and what is read is divided by the leaf's share of it.
 */
export const UNMIXED = `
          diffuseColor.rgb /= seenAs.a * seenAs.a;
          way /= seenAs.a;`;

export class Pictures {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardMaterial>;
  private cells = new Map<DecorKind, Cell>();
  private spots = new Float32Array(MOST * 4);
  private frames = new Float32Array(MOST * 4);
  /** Turn, how tall against how wide, and which way it leans. */
  private turns = new Float32Array(MOST * 4);
  private n = 0;
  private sheets: THREE.WebGLRenderTarget[] = [];

  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, data, wide] of [['spot', this.spots, 4], ['frame', this.frames, 4], ['turn', this.turns, 4]] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(data, wide).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    const m = rimmed(new THREE.MeshStandardMaterial({ roughness: 0.92, alphaTest: 0.4, alphaToCoverage: !PLAIN }));
    const make = m.onBeforeCompile;
    m.onBeforeCompile = (s, renderer) => {
      make.call(m, s, renderer);
      s.uniforms.paint = { value: this.sheets[0]?.texture };
      s.uniforms.facing = { value: this.sheets[1]?.texture };
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          attribute vec4 spot; attribute vec4 frame; attribute vec4 turn; varying vec2 vPic; varying vec2 vTurn;`)
        // Upright, and always square to whoever looks.
        .replace('#include <project_vertex>', `
          vec2 to = normalize(cameraPosition.xz - spot.xz);
          transformed = spot.xyz + vec3(to.y * position.x + turn.z * position.y, turn.y * position.y, -to.x * position.x + turn.w * position.y) * spot.w;
          float a = (atan(to.x, to.y) - turn.x) / 6.2831853 * ${SIDES}.0;
          a = mod(floor(a + 0.5), ${SIDES}.0);
          vPic = frame.xy + vec2(a + ${PAD} + (position.x + 0.5) * ${1 - 2 * PAD}, ${PAD} + position.y * ${1 - 2 * PAD}) * frame.zw;
          vTurn = vec2(sin(turn.x), cos(turn.x));
          #include <project_vertex>`);
      s.fragmentShader = s.fragmentShader
        .replace('varying float vUp;', 'float vUp = 0.0;')
        .replace('#include <common>', '#include <common>\nuniform sampler2D paint; uniform sampler2D facing; varying vec2 vPic; varying vec2 vTurn; vec3 outward;')
        .replace('#include <alphatest_fragment>', `
          vec4 seenAs = texture2D(paint, vPic);
          diffuseColor = vec4(seenAs.rgb * seenAs.rgb, seenAs.a);
          #include <alphatest_fragment>
          vec4 way = texture2D(facing, vPic);${PLAIN ? UNMIXED : ''}
          leafy = step(0.5, way.a);
          way.xyz = way.xyz * 2.0 - 1.0;
          outward = normalize(vec3(way.x * vTurn.y + way.z * vTurn.x, way.y, way.z * vTurn.y - way.x * vTurn.x) + vec3(0.0, 1e-4, 0.0));
          vUp = outward.y;`)
        // The moon's thin line along a trunk is as wide as a whole dot of the picture here, and looked like snow.
        .replace('float edge = pow(', PLAIN ? 'float edge = mix(0.2, 1.0, leafy) * pow(' : 'float edge = pow(')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mat3(viewMatrix) * outward);');
    };
    m.customProgramCacheKey = () => 'pictures';
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'pictures';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  has(kind: DecorKind): boolean {
    return this.cells.has(kind);
  }

  /** Paints the kinds this island has and that were not painted yet. Later islands use the same sheets. */
  paint(renderer: THREE.WebGLRenderer, kinds: Iterable<DecorKind>, shape: (kind: DecorKind) => THREE.BufferGeometry, materialOf: (kind: DecorKind) => THREE.Material): Promise<void> {
    // One after the other: whoever comes second finds the first one's pictures.
    return (this.painting = this.painting.catch(() => undefined).then(() => this.paintAll(renderer, kinds, shape, materialOf)));
  }
  private painting: Promise<void> = Promise.resolve();
  /** The card has lost its memory, and the pictures with it. Until they are painted again whoever asks `has` draws the real thing. */
  forget(): void {
    this.cells = new Map();
    this.blank = true;
    this.lost++;
  }
  private blank = true;
  private lost = 0;
  /** Which of the two sheets is painted, and the paints. Kept: the card takes most of a second to get them ready. */
  private side = { value: 0 };
  private bakes = new Map<THREE.Material, THREE.Material>();
  private async paintAll(renderer: THREE.WebGLRenderer, kinds: Iterable<DecorKind>, shape: (kind: DecorKind) => THREE.BufferGeometry, materialOf: (kind: DecorKind) => THREE.Material): Promise<void> {
    const fresh = [...kinds].filter((kind) => PLACE.has(kind) && !this.cells.has(kind));
    if (!fresh.length) return;
    const scale = PLAIN ? 0.5 : 1;
    const { side, bakes } = this;
    const bake = (from: THREE.MeshStandardMaterial): THREE.Material => {
      const m = from.clone();
      m.defines = { ...from.defines };
      m.fog = false;
      m.onBeforeCompile = (s, r) => {
        from.onBeforeCompile(s, r);
        s.uniforms.side = side;
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float side;').replace('#include <dithering_fragment>', BAKE);
      };
      m.customProgramCacheKey = () => `bake ${from.customProgramCacheKey()}`;
      return m;
    };
    const { lost } = this;
    if (!this.sheets.length) this.sheets = [0, 1].map(() => new THREE.WebGLRenderTarget(WIDE * scale, HIGH * scale, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 1 }));
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera();
    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>();
    mesh.frustumCulled = false;
    scene.add(mesh);
    // The shaders first, while others go on drawing.
    for (const kind of fresh) {
      const from = materialOf(kind) as THREE.MeshStandardMaterial;
      if (bakes.has(from)) continue;
      bakes.set(from, bake(from));
      mesh.material = bakes.get(from)!;
      mesh.geometry = shape(kind);
      await ahead(renderer, scene, camera, this.sheets[0]);
    }
    // Lost meanwhile: whoever comes next in the line clears the sheets and paints them all.
    if (lost !== this.lost) return;
    // Between two kinds the page draws its own picture, so everything is put back each time.
    const clear = new THREE.Color();
    let [alpha, auto, before] = [0, true, null as THREE.WebGLRenderTarget | null];
    const begin = () => {
      renderer.getClearColor(clear);
      alpha = renderer.getClearAlpha();
      auto = renderer.autoClear;
      before = renderer.getRenderTarget();
      renderer.autoClear = false;
    };
    const end = () => {
      renderer.setRenderTarget(before);
      renderer.autoClear = auto;
      renderer.setClearColor(clear, alpha);
    };
    begin();
    if (this.blank) for (const [i, sheet] of this.sheets.entries()) {
      renderer.setRenderTarget(sheet);
      // What shows between leaves when a picture gets small: dark green, facing up. Nothing where it is taken out again.
      renderer.setClearColor(PLAIN ? 0 : i ? new THREE.Color(0.5, 1, 0.5) : new THREE.Color(0.18, 0.24, 0.14), 0);
      renderer.clear();
    }
    end();
    this.blank = false;
    const cells = new Map(this.cells);
    for (const kind of fresh) {
      await rest();
      if (lost !== this.lost) return;
      begin();
      const size = KINDS[kind]!;
      const [x, y] = PLACE.get(kind)!;
      const g = shape(kind);
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      const round = Math.max(-min.x, -min.z, max.x, max.z);
      const long = Math.max(round * 2, max.y - min.y);
      cells.set(kind, { x, y, size, long, low: min.y });
      mesh.geometry = g;
      const from = materialOf(kind) as THREE.MeshStandardMaterial;
      mesh.material = bakes.get(from)!;
      const out = 0.5 + PAD / (1 - 2 * PAD);
      Object.assign(camera, { left: -long * out, right: long * out, top: long * out, bottom: -long * out, near: 0.1, far: round * 4 + 2 });
      camera.updateProjectionMatrix();
      for (let k = 0; k < SIDES; k++) {
        const a = (k / SIDES) * Math.PI * 2;
        const far = round * 2 + 1;
        camera.position.set(Math.sin(a) * far, min.y + long / 2, Math.cos(a) * far);
        camera.lookAt(0, min.y + long / 2, 0);
        for (const [i, sheet] of this.sheets.entries()) {
          side.value = i;
          // The smaller copies only once everything is painted.
          sheet.texture.generateMipmaps = kind === fresh.at(-1) && k === SIDES - 1;
          sheet.viewport.set((x + k * size) * scale, y * scale, size * scale, size * scale);
          renderer.setRenderTarget(sheet);
          renderer.render(scene, camera);
        }
      }
      end();
    }
    this.cells = cells;
  }

  begin(): void {
    this.n = 0;
  }
  /** `m` holds the place of the thing from number `at` on. */
  add(kind: DecorKind, turn: number, m: Float32Array, at: number): void {
    const cell = this.cells.get(kind)!;
    const { n } = this;
    if (n >= MOST) return;
    this.n++;
    // Hundreds of these in every frame you walk, so nothing is made here, only written.
    const { spots, frames, turns } = this;
    const to = n * 4;
    const wide = Math.sqrt(m[at] * m[at] + m[at + 1] * m[at + 1] + m[at + 2] * m[at + 2]);
    spots[to] = m[at + 12]; spots[to + 1] = m[at + 13] + cell.low * m[at + 5]; spots[to + 2] = m[at + 14]; spots[to + 3] = cell.long * wide;
    frames[to] = cell.x / WIDE; frames[to + 1] = cell.y / HIGH; frames[to + 2] = cell.size / WIDE; frames[to + 3] = cell.size / HIGH;
    turns[to] = turn; turns[to + 1] = m[at + 5] / wide; turns[to + 2] = m[at + 4] / wide; turns[to + 3] = m[at + 6] / wide;
  }
  done(): void {
    const { geometry: g } = this.mesh;
    g.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const name of ['spot', 'frame', 'turn']) {
      const a = g.getAttribute(name) as THREE.InstancedBufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
