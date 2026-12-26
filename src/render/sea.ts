/**
 * The sea. A swell rolls over deep water. Near the coast, sets of breakers rise, tip over, run up the
 * sand and slide back, leaving it dark and wet. Everything follows the depth, so every island works.
 * The swamp is the same mesh, but still and murky.
 */
import * as THREE from 'three';
import type { World } from '../sim/game';
import { Pose } from '../sim/move';
import { EDGE, GRID, HEIGHTS, PIER, SOLIDS, landHeight, pierPoint } from '../sim/island';
import { LIFT } from './lift';
import { MIST_AT, MOON_WAY } from './mist';
import { Fresh } from './fresh';
import { Patches } from './patches';
import { Shallows } from './shallows';
import { PLAIN } from './surface';

/** Direction, length in metres, height and speed of each wave in the swell. */
const SWELL = ([[0.8, 0.6, 18, 0.3], [-0.35, 0.94, 11.5, 0.15], [0.98, -0.2, 7.1, 0.07], [-0.7, -0.71, 4.7, 0.035]] as const)
  .map(([x, z, length, high]) => ({ x, z, k: (Math.PI * 2) / length, high, speed: Math.sqrt((9.8 * Math.PI * 2) / length) * 0.62 }));
/** Breakers: metres and seconds from one to the next, and how high the biggest are. */
const GAP = 10.5;
const BEAT = 6.2;
const HIGH = 0.85;
/** How steeply the island goes down under water, and up the beach. */
const DOWN = 0.17;
const UP = 0.09;

const step = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const strength = (n: number, x: number, z: number) => (0.62 + 0.38 * Math.sin(n * 0.9)) * (0.78 + 0.28 * Math.sin(x * 0.21 + n * 2.1) + 0.28 * Math.sin(z * 0.18 + n * 1.3) + 0.17 * Math.sin(x * 0.6 - z * 0.52 + n * 1.7));

/** The seabed as the shader has it, a little rounded off: over the exact one a breaker would come up to a metre too early or too late. */
let [bed, bedOf]: (Float32Array | undefined)[] = [];
function bedHeight(x: number, z: number): number {
  // Another island since then, or no sea made yet.
  if (!bed || bedOf !== HEIGHTS) return landHeight(x, z);
  const [u, v] = [Math.max(0, Math.min(GRID - 1.001, x + EDGE)), Math.max(0, Math.min(GRID - 1.001, z + EDGE))];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [p, q, at] = [u - i, v - j, j * GRID + i];
  return (bed[at] * (1 - p) + bed[at + 1] * p) * (1 - q) + (bed[at + GRID] * (1 - p) + bed[at + GRID + 1] * p) * q;
}

/** How high the sea is here right now. The same sums as in the shader, so what floats sits on the water you see. */
export function swell(x: number, z: number, time: number): number {
  const s = -bedHeight(x, z) / DOWN;
  if (s <= 0) return 0;
  const high = level(x, z, time, true);
  if (s > 18 || high < 0.02) return level(x, z, time);
  // The top of a breaker leans over towards the beach: what is here now has come from further out.
  const [gx, gz] = [bedHeight(x + 3, z) - bedHeight(x - 3, z), bedHeight(x, z + 3) - bedHeight(x, z - 3)];
  const lean = (high * step(1, 5, s)) / (Math.hypot(gx, gz) || 1);
  return level(x - gx * lean, z - gz * lean, time);
}

function level(x: number, z: number, time: number, breaker = false): number {
  const deep = -bedHeight(x, z);
  if (deep <= 0) return 0;
  let h = 0;
  if (!breaker) for (const w of SWELL) h +=(Math.exp(Math.sin((x * w.x + z * w.z) * w.k + time * w.speed) - 1) - 0.466) * 2 * w.high;
  h *= step(0.1, 2.6, deep);
  const s = deep / DOWN;
  const at = s / GAP + time / BEAT + 0.2 * Math.sin(x * 0.06 + 1) + 0.2 * Math.sin(z * 0.051) + 0.11 * Math.sin((x + z) * 0.17);
  const n = Math.floor(at);
  const [back, front] = [(at - n) * GAP, (1 - at + n) * GAP];
  const grow = HIGH * step(18, 8, s) * (0.3 + 0.7 * step(0, 4.5, s)) * step(-1.5, 1, s);
  return h + grow * (strength(n, x, z) * Math.exp(-back * back * 0.17) + strength(n + 1, x, z) * Math.exp(-front * front * 1.5));
}

const f = (n: number) => n.toFixed(4);
const WAVES = `
  uniform float time;
  uniform float edge;
  uniform sampler2D bed;
  uniform sampler2D sand;
  uniform sampler2D spume;
  // Height of the ground, 1 for sea and 0 for still water, and the way to the shore.
  vec4 bedAt(vec2 p) {
    vec2 uv = (p + edge + 0.5) / (2.0 * edge + 1.0);
    vec2 past = max(abs(uv - 0.5) - 0.495, 0.0) * 2.0 * edge;
    vec4 b = texture2D(bed, clamp(uv, 0.0, 1.0));
    b.r -= (past.x + past.y) * 0.15;
    return b;
  }
  // Metres from the resting waterline: positive out to sea, negative up the beach.
  float outFrom(float ground) { return ground < 0.0 ? -ground * ${f(1 / DOWN)} : -ground * ${f(1 / UP)}; }
  // Height, and slope in x and z, of the open swell. Sharp crests and long flat valleys.
  vec3 swellAt(vec2 p) {
    vec3 s = vec3(0.0);
    float a, e;
    ${SWELL.map((w) => `a = (p.x * ${f(w.x)} + p.y * ${f(w.z)}) * ${f(w.k)} + time * ${f(w.speed)}; e = exp(sin(a) - 1.0) * ${f(2 * w.high)}; s += vec3(e - ${f(0.932 * w.high)}, e * cos(a) * vec2(${f(w.k * w.x)}, ${f(w.k * w.z)}));`).join('\n    ')}
    return s;
  }
  float wander(vec2 p) { return 0.2 * sin(p.x * 0.06 + 1.0) + 0.2 * sin(p.y * 0.051) + 0.11 * sin((p.x + p.y) * 0.17); }
  // How big wave number n is on this stretch of coast. They come in sets of seven.
  float strength(float n, vec2 p) { return (0.62 + 0.38 * sin(n * 0.9)) * (0.78 + 0.28 * sin(p.x * 0.21 + n * 2.1) + 0.28 * sin(p.y * 0.18 + n * 1.3) + 0.17 * sin(p.x * 0.6 - p.y * 0.52 + n * 1.7)); }
  // Between two breakers: how far past the last one and before the next, and how strong each is.
  vec4 breakers(vec2 p, float s, float beat) {
    float n = floor(s / ${f(GAP)} + beat), part = s / ${f(GAP)} + beat - n;
    return vec4(part * ${f(GAP)}, (1.0 - part) * ${f(GAP)}, strength(n, p), strength(n + 1.0, p));
  }
  // Height, and slope going out to sea.
  vec2 breakerAt(vec4 b, float s) {
    float grow = ${f(HIGH)} * smoothstep(18.0, 8.0, s) * (0.3 + 0.7 * smoothstep(0.0, 4.5, s)) * smoothstep(-1.5, 1.0, s);
    float back = b.z * exp(-b.x * b.x * 0.17) * grow, front = b.w * exp(-b.y * b.y * 1.5) * grow;
    return vec2(back + front, front * b.y * 3.0 - back * b.x * 0.34);
  }
  // The ground as it is drawn: two flat triangles in every square metre.
  float sandAt(vec2 p) {
    vec2 q = p + edge, c = floor(q), f = q - c;
    float size = 2.0 * edge + 1.0;
    if (f.x + f.y > 1.0) { c += 1.0; f = 1.0 - f; size = -size; }
    vec2 one = vec2(1.0 / size, 0.0), uv = (c + 0.5) / abs(size);
    float a = texture2D(sand, uv).r;
    return a + (texture2D(sand, uv + one.xy).r - a) * f.x + (texture2D(sand, uv + one.yx).r - a) * f.y;
  }
  float lumps(vec2 p) { return 0.24 * sin((texture2D(spume, p * 0.07 + vec2(time * 0.007, -time * 0.01)).g - 0.5) * 7.0); }
  // Where the water at p is right now.
  vec3 placeAt(vec2 p) {
    vec4 b = bedAt(p);
    float s = outFrom(b.r);
    vec4 w = breakers(p, s, time / ${f(BEAT)} + wander(p));
    float high = breakerAt(w, s).x * b.g;
    // Once it has broken the crest tumbles and is lumpy.
    if (high > 0.08) high *= 1.0 + lumps(p) * max(smoothstep(2.0, -2.0, s - mix(-0.5, 8.0, w.w)) * exp(-w.y * w.y), smoothstep(2.0, -2.0, s - mix(-0.5, 8.0, w.z)) * exp(-w.x * w.x * 0.3));
    float y = swellAt(p).x * smoothstep(0.1, 2.6, -b.r) * b.g + high;
    // The top leans over towards the beach.
    vec2 q = p + b.ba * high * smoothstep(1.0, 5.0, s);
    // On the beach it is a thin film that follows the sand.
    if (b.r > -0.9) {
      float under = sandAt(q);
      y = under > 0.95 ? -0.2 : max(y, under + 0.05);
    }
    return vec3(q.x, y, q.y);
  }`;

/** Foam and wet light, shared by the sea and the rings around things in it. */
const FROTH = `
  uniform vec3 moonWay;
  // Round soft lumps that grow and join up as there is more foam. Old foam has gone thin inside, and only its rims are left.
  // x: how solid, y: lit side of each lump.
  vec2 froth(vec2 p, float amount, float soft, float old) {
    vec2 q = p * 0.17 + (texture2D(spume, p * 0.05 + time * 0.004).ba - 0.5) * 0.06;
    float big = texture2D(spume, q).r, small = texture2D(spume, q * 2.3 + 0.3).r;
    float v = big * 0.62 + small * 0.38;
    #ifndef PLAIN
      // Close to you a third size of bubbles, so the edges are lace and not a blur.
      float close = smoothstep(0.022, 0.005, length(fwidth(p)));
      float bits = texture2D(spume, q * 5.7 + 0.6).r - 0.5;
      v += bits * 0.3 * close * (0.35 + 0.65 * old);
      // Right before you the picture is stretched wide, and soft edges would be dough.
      float here1 = smoothstep(0.009, 0.003, length(fwidth(p)));
      soft *= (1.0 - 0.45 * close) * (1.0 - 0.6 * here1);
    #endif
    float line = 1.04 - amount * 1.12;
    // Bubbles open up in it from the middle of each lump.
    // They grow with age and are quite open: half open ones look like jellyfish. Thin scraps have none, or only their rims would be left.
    // Some are big, most are small.
    float open1 = small - mix(1.0, 0.72 - 0.36 * big, old * smoothstep(0.3, 0.6, amount));
    float hole = smoothstep(0.0, 0.07, open1);
    // Thinner towards every edge, without a line, or old foam is spilt paint.
    float thin = old * (1.0 - smoothstep(line, line + 0.34, v) * smoothstep(0.02, -0.22, open1));
    #ifdef PLAIN
      float lit = 0.68 + 0.45 * big;
    #else
      float lit = clamp(0.88 + (big - texture2D(spume, q + moonWay.xz * 0.03).r) * 0.8 + (small - 0.5) * 0.42 + bits * 0.25 * close, 0.5, 1.15);
      lit = mix(lit, 0.9, 0.75 * here1);
    #endif
    // Two clean tones: the tops of the lumps, and what lies between them.
    lit *= mix(0.74 + 0.3 * smoothstep(line + 0.3, line + 0.3 + soft * 0.8, v), 0.95, old);
    return vec2(smoothstep(line, line + soft, v) * (1.0 - hole) * (1.0 - 0.6 * thin),mix(lit, 0.95, 0.7 * old));
  }`;

const LAMPS_SEEN = PLAIN ? 3 : 8;
const MOVERS = 24;

export class Sea {
  readonly mesh = new THREE.Group();
  /** Middles of the squares of 8 m with ground low enough for water. */
  private wet?: Shallows;
  private uniforms = {
    time: { value: 0 }, edge: { value: 1 }, bed: { value: null as THREE.Texture | null }, sand: { value: null as THREE.Texture | null }, spume: { value: FOAM },
    sky: { value: new THREE.Color() }, moonWay: { value: MOON_WAY }, moonColor: { value: new THREE.Color() }, red: { value: 0 },
    lamps: { value: Array.from({ length: LAMPS_SEEN }, () => new THREE.Vector4(0, 1, 0, 0)) },
    ship: { value: new THREE.Vector4(1e5, 1e5, 0, 1) }, hold: { value: new THREE.Matrix4() }, sailed: { value: 0 }, rush: { value: 0 },
    berth: { value: new THREE.Vector4(1e5, 1e5, 0, 1) },
  };
  private water: THREE.Mesh;
  private patches: Patches;
  private rings: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardMaterial>;
  private fixed: THREE.Vector4[] = [];
  private fresh = new Fresh(this.uniforms);

  constructor() {
    // No factor: it grows with the slope, and the depth it leaves behind showed as a row of dark dashes along a crest.
    const mat = new THREE.MeshStandardMaterial({ color: '#092636', roughness: 0.75, transparent: true, premultipliedAlpha: true, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4 });
    if (PLAIN) mat.defines = { ...mat.defines, PLAIN: '', MISTED: '' };
    mat.customProgramCacheKey = () => 'sea';
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec2 at;\nvarying float level;\n${WAVES}`)
        .replace('#include <begin_vertex>', `
          at = (modelMatrix * vec4(position, 1.0)).xz;
          vec3 transformed = placeAt(at);
          level = transformed.y;
          transformed.xz += position.xz - at;`);
      if (PLAIN) s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec4 vMist;\n${MIST_AT}`)
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n vMist = mistAt(vFogWay, 0.8);');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec2 at;
          varying float level;
          #ifdef MISTED
            varying vec4 vMist;
            const float vSteep = 0.0;
          #endif
          uniform vec3 sky;
          uniform vec3 moonColor;
          uniform float red;
          uniform vec4 lamps[${LAMPS_SEEN}];
          uniform vec4 ship;
          uniform mat4 hold;
          uniform float sailed;
          uniform float rush;
          uniform vec4 berth;
          ${WAVES}
          ${FROTH}
          // How much of a light the water throws at you. A light needs a certain slope to be seen, and ripples spread around the slope we know.
          float glint(vec3 way, vec3 look, vec2 slope, float rough) {
            vec3 h = way + look;
            vec2 need = -h.xz / max(h.y, 0.01);
            float steep = length(need) + 1e-4;
            vec2 to = need / steep;
            // Steeper than needed counts too, or every ripple would show as a hollow ring.
            float along = steep - dot(slope, to), aside = slope.x * to.y - slope.y * to.x;
            along *= along > 0.0 ? 0.9 : 0.4;
            // Under the strokes lies a soft glow where a flat sea would show the light.
            return max(exp(-(along * along + aside * aside * mix(0.6, 1.5, smoothstep(0.35, 0.8, steep))) / (2.0 * rough * rough)), 0.22 * exp(-steep * steep * 16.0));
          }
          vec2 slope;
          float pull1, foam, film, fresnel, away, wave, drained;
          vec3 open;`)
        .replace('#include <color_fragment>', `
          vec4 ground = bedAt(at);
          float sea = ground.g;
          float s = outFrom(ground.r);
          away = length(vViewPosition);
          float near = 1.0 - smoothstep(14.0, 70.0, away);
          float beat = time / ${f(BEAT)} + wander(at);

          // Waves.
          open = swellAt(at) * smoothstep(0.1, 2.6, -ground.r) * sea;
          // Further out than 18 m no wave breaks and nothing runs up the sand: all of that comes to nothing there.
          bool coast = s < 18.0;
          vec4 b = vec4(${f(GAP / 2)}, ${f(GAP / 2)}, 0.0, 0.0);
          vec2 rise = vec2(0.0);
          if (coast) {
            b = breakers(at, s, beat);
            rise = breakerAt(b, s) * sea;
          }
          wave = open.x + rise.x;
          slope = open.yz - ground.ba * rise.y * 1.25;
          vec4 r1 = texture2D(spume, at * 0.071 + vec2(time * 0.017, time * 0.011));
          vec2 ripples = (r1.ba - 0.5) * 0.34;
          #ifndef PLAIN
            ripples += (texture2D(spume, at * 0.19 - vec2(time * 0.03, -time * 0.021)).ba - 0.5) * 0.2 * near;
            vec2 tiny = texture2D(spume, at * 0.52 + vec2(time * 0.05, -time * 0.04)).ba - 0.5;
            ripples += tiny * 0.16 * smoothstep(22.0, 4.0, away);
          #endif
          slope += ripples * mix(0.3, 1.0, sea) * (0.3 + 0.7 * smoothstep(-0.5, 2.5, s));

          // How far the last wave has run up the sand.
          float turn = floor(beat), u = beat - turn;
          float reach = 0.7, reached = 0.7;
          if (coast) {
            reach += 3.0 * strength(turn, at);
            reached += 3.0 * strength(turn - 1.0, at);
          }
          float run = reach * 6.75 * u * (1.0 - u) * (1.0 - u);
          // Each picture is read only where it can be seen: most of the sea is deep and plain.
          bool shore = s < 7.0 && sea > 0.0;
          float lobes = shore ? (texture2D(spume, at * 0.045).g - 0.5) * 2.4 + (texture2D(spume, at * 0.12 + 0.4).g - 0.5) * 2.0 : 0.0;
          float covered = s + run + lobes * clamp(run, 0.4, 1.0);
          float over = smoothstep(0.0, 0.1 + away * 0.004, covered);
          // Sand it has left is dark, and dries slowly.
          float most = u < 0.3333 ? run : reach;
          // Its edge is in tongues, as each bit of the wave ran out of breath somewhere else.
          // Round towards the land, with a cusp between each two.
          float tongues = s < 1.0 && shore ? lobes + abs(texture2D(spume, at * 0.24 + 0.2).g - 0.5) * 5.0 - 0.9 : lobes;
          float wet = sea;
          if (coast) wet = max(smoothstep(-0.05, 0.12 + 0.3 * u * u, s + most + mix(lobes, tongues, smoothstep(0.33, 0.5, u)) * clamp(most, 0.4, 1.0)) * (1.0 - 0.35 * smoothstep(0.33, 1.0, u)),
            smoothstep(-0.05, 0.4, s + reached + tongues) * 0.65 * (1.0 - smoothstep(0.1, 1.0, u))) * sea;

          // Foam: a solid front, a trail that breaks up behind it, and what the last wave leaves on the sand.
          float broke1 = smoothstep(2.0, -2.0, s - mix(-0.5, 8.0, b.z)), broke2 = smoothstep(3.2, -2.0, s - mix(-0.5, 8.0, b.w));
          float amount = 0.0;
          float fresh = 1.0 - smoothstep(0.2, 0.75, u);
          if (coast) {
          amount = broke1 * max(smoothstep(1.1 + 2.2 * smoothstep(0.38, 0.62, r1.g), 0.1, b.x), 0.72 * pow(1.0 - b.x / ${f(GAP)}, 1.4));
          amount = max(amount, smoothstep(0.0, 0.75, broke2) * smoothstep(0.45, 0.0, b.y - mix(0.0, 1.35, broke2)));
          amount = max(amount, 0.8 * smoothstep(0.45, 0.0, min(b.x, b.y)) * smoothstep(0.22, 0.45, rise.x));
          amount *= smoothstep(-0.6, 0.6, s);
          float wash = max(0.95 * exp(-max(covered, 0.0) * 1.5) * (1.0 - 0.4 * u), mix(0.16, 0.6, fresh) * smoothstep(5.0, 0.5, covered) * (1.0 - 0.5 * u));
          wash = max(wash, 1.15 * smoothstep(0.55, 0.1, covered) * fresh);
          amount = max(amount, wash * smoothstep(2.2, 0.0, s) * over);
          }
          amount = max(amount, 0.4 * smoothstep(0.3, 0.5, open.x + (r1.g - 0.5) * 0.3));
          amount *= sea;
          float murk = 1.0 - sea;
          drained = (1.0 - over) * sea;

          // The boat, and the wake behind it.
          float trail = 0.0, boil = 0.0, core = 0.0;
          // Where a breaker leans, the water you see here lies further in.
          vec2 rel = at + ground.ba * rise.x * smoothstep(1.0, 5.0, s) - ship.xy;
          vec2 shift = ground.ba * run * smoothstep(8.0, -1.0, s) * 0.4;
          // Foam lies where the wave has leaned to. On the steep front that would pull it long, so there it moves as one with the crest.
          float tall = ${f(HIGH)} * smoothstep(18.0, 8.0, s) * (0.3 + 0.7 * smoothstep(0.0, 4.5, s)) * smoothstep(1.0, 5.0, s) * sea;
          vec2 lace = at - shift + ground.ba * tall * (b.w * smoothstep(7.0, 0.0, b.y) + b.z * exp(-b.x * b.x * 0.17));
          float behind = -dot(rel, ship.zw), across = rel.x * ship.w - rel.y * ship.z, aside = abs(across);
          if (abs(behind) < 3.7 && aside < 2.0) {
            // The hull of 'makeBoat' where this water meets it, as the boat lies now: none inside, and a hem of foam around it.
            vec3 in1 = (hold * vec4(rel.x + ship.x, level, rel.y + ship.y, 1.0)).xyz;
            float t = clamp(in1.z / 6.2 + 0.5, 0.0, 1.0), lift1 = 1.65 * pow(max(t - 0.72, 0.0), 1.4);
            float deep1 = (in1.y + 1.0 - lift1) / (1.0 + 0.22 * (2.0 * t - 0.9) * (2.0 * t - 0.9) - lift1), high1 = clamp(deep1, 0.0, 1.0);
            t = clamp((in1.z - 0.868 * high1 * max(t - 0.7, 0.0)) / 6.2 + 0.5, 0.0, 1.0);
            float half1 = t < 0.45 ? 0.62 + 0.38 * sin(t * 3.4907) : cos(pow((t - 0.45) / 0.55, 1.7) * 1.5708);
            float beside = abs(in1.x) - 1.35 * half1 * (0.16 + 0.84 * pow(sin(min(1.0, high1 * 1.02) * 1.5708), 0.75)), gap = max(beside, abs(behind) - 3.1);
            // Not where the keel hangs above the water: one would look through the hole.
            if (deep1 > 0.0 && beside < 0.0 && in1.z > -3.1) discard;
            amount = max(amount, (0.95 + 0.25 * rush) * smoothstep(0.78 + 0.08 * sin(time * 1.4), 0.28, gap + (r1.g - 0.5) * 0.4));
          }
          if (rush > 0.01 && behind > -3.1 &&behind < sailed + 2.6 && aside < 3.0 + behind * 0.6) {
            // From the bow, and how much is left of it there.
            float b = max(behind + 2.9, 0.0),left = exp(-b * 0.04) * smoothstep(sailed + 2.6, sailed * 0.55, behind);
            float track = dot(at, ship.zw), side = sign(across);
            // Two arms: a sharp outer edge, and foam that thins out towards the middle.
            float wide = 0.2 + min(b * 0.045, 0.75);
            float arm = aside - 0.3 - b * 0.33 + (texture2D(spume, vec2(track * 0.045, side * 0.3)).g - 0.5) * min(b * 0.12, 0.7);
            // The outer edge is frayed, or the arm is a ribbon.
            arm += (texture2D(spume, vec2(track * 0.3, side * 0.3 + 0.6)).r - 0.5) * wide * 0.14 *smoothstep(0.5, 4.0, b);
            float line = max(smoothstep(wide * 0.5, 0.0, arm) * smoothstep(-wide * 1.9, 0.0, arm), 1.35 * smoothstep(wide * 0.45, wide * 0.1, abs(arm + wide * 0.1)) * smoothstep(18.0, 5.0, b)) * smoothstep(0.0, 0.8, b);
            // What the propeller churns up.
            float stern = behind - 3.0, band = 0.5 + stern * 0.05;
            boil = smoothstep(-0.2, 0.6, stern) * smoothstep(band + 0.35, band * 0.4, aside + (r1.g - 0.5) * 0.3) * left;
            float arms = line * left * (0.45 + 0.55 * rush), wash = boil * (0.46 + 0.7 * exp(-stern * 0.14));
            trail = max(arms, wash) * min(1.0, rush * 2.0);
            // Torn along both sides, more so the older it is.
            float torn = texture2D(spume, vec2(track * 0.16, side * 0.3 + arm * 0.1)).r;
            float thin = wide * (0.12 + 0.62 * torn) * exp(-b * 0.05);
            core = (0.72 - 0.62 * smoothstep(0.75, 0.3, torn) * smoothstep(1.0, 7.0, b)) * smoothstep(thin, thin * 0.6, abs(arm + (torn - 0.5) * wide * 0.18)) * smoothstep(0.0, 1.0, b) * smoothstep(22.0, 6.0, b) * smoothstep(0.1, 0.7, rush) * smoothstep(sailed + 2.6, sailed * 0.55, behind);
            // The lumps lie along the arm.
            if (trail > amount) lace = arms > wash ? vec2(track * 0.6, arm * 1.5 + side * 23.0) : vec2(across * 1.2, track * 0.75 - time * 0.25);
            amount = max(amount, trail);
            // The arms are ridges, and between them low waves run across.
            float ridge = arm / (wide * 1.3);
            slope += (vec2(ship.w, -ship.z) * side * -ridge * exp(-ridge * ridge) * 0.85
              - ship.zw * 0.2 * cos(behind * 2.1 + aside * aside * 0.12 - 0.6) * smoothstep(0.3, -0.6, arm) * smoothstep(1.5, 4.0, b)) * left * rush;
          }

          float fresher = max(min(trail * 1.2, 1.0),max(smoothstep(1.6, 0.2, b.x) * broke1, max(smoothstep(0.0, 0.3, broke2) * smoothstep(2.0, 1.2, b.y), fresh * smoothstep(1.2, 0.3, covered) * smoothstep(1.5, 0.0, s))));
          vec2 white = vec2(0.0, 0.9);
          if (amount > 0.035) white = froth(lace,min(amount * (0.86 + 0.5 * (r1.g - 0.4)), 0.86), 0.1 + 0.45 * (1.0 - near), (1.0 - fresher) * near);
          // The lumps of a broken wave: their tops catch the moon.
          if (max(broke1 * exp(-b.x * b.x * 0.3), broke2 * exp(-b.y * b.y)) > 0.05) white.y *= 1.0 + 0.9 * lumps(at) * max(broke1 * exp(-b.x * b.x * 0.3), broke2 * exp(-b.y * b.y));
          // Thin foam lets the water through.
          // The foot of a breaker is in its own shadow.
          white.y *= mix(1.0, mix(0.62, 1.1, smoothstep(0.02, 0.5, rise.x)), smoothstep(1.6, 0.8, b.y) * smoothstep(0.0, 0.5, b.y) * broke2);
          foam = white.x * smoothstep(0.04, 0.34, amount) * mix(0.8, 0.97, smoothstep(0.35, 0.9, amount));
          // A thin white lip all along the edge on the sand, and an unbroken line in the arms of the wake.
          foam = max(foam, max(0.6 * smoothstep(0.0, 0.03, covered) * smoothstep(0.1 + 1.1 * max(r1.g - 0.38, 0.0), 0.05, covered) * smoothstep(1.5, 0.3, s) * sea, core));

          // Water: clear at the edge, teal in the shallows, nearly black further out.
          float depth = max(level - ground.r, 0.0) * smoothstep(0.0, 0.3, s) + 0.02;
          vec3 teal = mix(vec3(0.008, 0.15, 0.15), vec3(0.03, 0.007, 0.009), red);
          vec3 water = mix(teal, diffuseColor.rgb, smoothstep(0.1, 3.0, depth)) + teal * 0.6 * smoothstep(0.0, 0.4, open.x);
          float body = mix(0.16, 0.97, 1.0 - exp(-depth * (0.3 + 2.4 * depth)));
          // Clouds of sand and air in the thin top of a wave, so the light in it is not one flat colour.
          float haze = 0.9;
          if (rise.y > 0.2 || wave > 0.12) haze = 0.35 + 1.1 * smoothstep(0.3, 0.75, r1.g * 0.6 + texture2D(spume, at * vec2(0.16, 0.16)).g * 0.4);
          water += teal * 0.6 * haze * smoothstep(0.25, 0.9, rise.y);
          // Air in the water makes it pale under the foam of the wake.
          water = mix(water, mix(vec3(0.05, 0.17, 0.19), vec3(0.12, 0.03, 0.035), red), max(boil * 0.75, trail * 0.4) * min(1.0, rush * 1.5));
          // The rolling foam throws a shadow on the water before it.
          water *= 1.0 - 0.65 * broke2 * smoothstep(2.6, 1.3, b.y) * smoothstep(0.0, 2.0, s) * sea;
          // Dark in the hollow under the lip.
          water *= 1.0 - 0.6 * smoothstep(0.35, 0.8, b.y) * smoothstep(1.7, 1.0, b.y) * smoothstep(0.35, 0.8, b.w) * smoothstep(12.0, 7.0, s) * sea;
          #ifndef PLAIN
            float net = depth > 1.3 || near <= 0.0 ? 0.0 : smoothstep(0.26, 0.0,texture2D(spume, at * 0.5 + ripples * 0.35 - time * 0.02).r);
            water += mix(vec3(0.07, 0.24, 0.21), vec3(0.1, 0.025, 0.025), red) * net * near * smoothstep(0.03, 0.2, depth) * smoothstep(1.3, 0.3, depth) * sea;
          #endif
          // Swamp: brown and thick, with green scum that drifts.
          vec2 scum = vec2(0.0);
          if (murk > 0.0) scum = froth(at * 0.8 + 40.0, 0.6 * smoothstep(0.48, 0.72, texture2D(spume, at * 0.023 + time * 0.0006).g) * murk, 0.08, 0.0);
          water = mix(water, vec3(0.006, 0.013, 0.008), murk);
          body = mix(body, 1.0 - exp(-depth * 6.0), murk) * mix(over, 1.0, murk);
          water = mix(water, vec3(0.075, 0.13, 0.025) * scum.y, scum.x * murk);
          // The current that takes swimmers out (sim/current.ts): long thin streaks that run away from land, on darker water.
          pull1 = 0.0;
          vec2 quay = at - berth.xy;
          float outward1 = dot(quay, berth.zw);
          float drag = sea * smoothstep(8.5, 11.0, s) * smoothstep(75.0, 45.0, away) * smoothstep(12.0, 20.0, length(vec2(outward1 - clamp(outward1, 0.0, 28.0), quay.x * berth.w - quay.y * berth.z)));
          if (drag > 0.02) {
            float hard = smoothstep(9.0, 22.0, s);
            water *= 1.0 - (0.25 + 0.25 * hard) * drag;
            // A picture drawn out along one of 16 ways slides on without a seam. Between two ways one goes over into the other.
            float way1 = atan(-ground.a, -ground.b) * 2.546479, way0 = floor(way1);
            #ifdef PLAIN
              float turned = smoothstep(0.42, 0.58, way1 - way0), quick = 1.0;
            #else
              // Two speeds: slow where it begins, fast where it pulls hardest.
              float turned = smoothstep(0.3, 0.7, way1 - way0), quick = smoothstep(0.25, 0.6, hard);
            #endif
            // Right before the camera there is none. Close by they are short, faint and no wider than a hand; long ones only further off.
            float seen1 = smoothstep(3.0, 8.0, away), close1 = smoothstep(13.0, 9.0, away), line = 0.0, rag = 0.0;
            for (int k = 0; k < 2; k++) {
              float part1 = k == 0 ? 1.0 - turned : turned;
              if (part1 <= 0.0 || seen1 <= 0.0) continue;
              float a1 = (way0 + float(k)) * 0.392699;
              vec2 d1 = vec2(cos(a1), sin(a1));
              // Bend each run around the moving swell. Keep its travel speed in metres per second.
              vec2 lie1 = vec2(at.y * d1.x - at.x * d1.y + 0.48 * wave, dot(at, d1)), q1 = lie1 * vec2(0.235, 0.063) + a1 * vec2(0.73, 0.31);
              if (close1 > 0.0) rag += part1 * texture2D(spume, lie1 * vec2(0.62, 0.16) + a1 - vec2(0.0, time * 0.32)).r;
              if (close1 >= 1.0) continue;
              #ifdef PLAIN
                line += part1 * texture2D(spume, q1 - vec2(0.0, time * 0.121)).r;
              #else
                if (quick < 1.0) line += part1 * (1.0 - quick) * texture2D(spume, q1 - vec2(0.0, time * 0.063)).r;
                if (quick > 0.0) line += part1 * quick * texture2D(spume, q1 + vec2(0.5, 0.2 - time * 0.165)).r;
              #endif
            }
            float least = 0.92 - 0.22 * hard - (r1.g - 0.5) * 0.35;
            #ifdef PLAIN
              float fray = ripples.x;
            #else
              float fray = ripples.x + tiny.y * 0.6;
            #endif
            // Far off thin lines melt into the water. From the beach one should still see where it begins.
            float far1 = smoothstep(least - 0.13, least + 0.45, line + fray * 0.5) * mix(0.57, 1.25, smoothstep(6.0, 24.0, away));
            // Close by they never run dry, or nobody could tell which way it pulls; where two ways mix the picture is paler, so it takes less.
            float some1 = 0.8 - 0.16 * hard - (r1.g - 0.5) * 0.14 - 0.5 * turned * (1.0 - turned);
            float near1 = smoothstep(some1, some1 + 0.42, rag + fray * 0.4) * 0.7 * seen1;
            pull1 = drag * (1.0 - foam) * min(1.0, mix(far1, near1, close1));
          }
          foam *= sea * mix(0.35, 1.0, smoothstep(0.4, 2.0, away));
          // Under the first thin water the sand shows through.
          float damp = max(wet * mix(0.7, 0.45, over), murk * smoothstep(-1.4, -0.1, s) * 0.72);
          // What covers the ground: wet, then water, then foam.
          diffuseColor.a = max(max(body * step(-0.02, s + murk) , damp), max(foam, body));
          if (murk > 0.5) diffuseColor.a = max(damp, body * smoothstep(-0.1, 0.25, s));
          film = max(over * sea, max(wet * 0.8, murk)) * (1.0 - foam) * (1.0 - scum.x * murk * 0.8);
          if (diffuseColor.a < 0.004) discard;
          diffuseColor.rgb = mix(mix(vec3(0.012, 0.012, 0.013), water, max(over, murk)), vec3(0.74, 0.82, 0.85) * white.y, foam);`)
        .replace('#include <normal_fragment_maps>', `
          vec3 up = normalize(vec3(-slope.x, 1.0, -slope.y));
          normal = normalize((viewMatrix * vec4(mix(up, vec3(0.0, 1.0, 0.0), foam * 0.4), 0.0)).xyz);`)
        .replace('#include <opaque_fragment>', `
          vec3 here = vec3(at.x, level, at.y);
          vec2 fine = slope;
          // Ripples lie across the way of the moon, so the light falls apart in flat strokes.
          vec2 crest = vec2(-moonWay.z, moonWay.x) / length(moonWay.xz);
          vec2 flat1 = at - crest * dot(at, crest) * 0.74;
          // Bent by the slow clouds, or the picture shows that it repeats, like cloth.
          flat1 += (r1.gb - 0.5) * vec2(0.5, 0.25);
          #ifndef PLAIN
            fine += (texture2D(spume, flat1 * 1.15 + vec2(time * 0.07, -time * 0.055)).ba - 0.5) * 0.5 * smoothstep(26.0, 3.0, away) * mix(0.35, 1.0, max(sea - drained, 0.0));
          #else
            fine += (texture2D(spume, flat1 * 1.0 + vec2(time * 0.07, -time * 0.055)).ba - 0.5) * 0.5 * smoothstep(30.0, 5.0, away) * mix(0.35, 1.0, max(sea - drained, 0.0));
          #endif
          vec3 look = normalize(cameraPosition - here);
          // The small ripples throw the sky back too, each a little differently. Without them water close by is one smooth sheet.
          vec2 tilt = mix(slope, fine, smoothstep(16.0, 4.0, away));
          vec3 facet = normalize(vec3(-tilt.x, 1.0, -tilt.y));
          fresnel = 0.03 + 0.97 * pow(1.0 - clamp(dot(look, facet), 0.0, 1.0), 5.0);
          vec3 bounce = reflect(-look, facet);
          bounce.y = abs(bounce.y);
          float toMoon = max(dot(bounce, moonWay), 0.0);
          vec3 seen = sky * (1.0 + 1.6 * pow(toMoon, 5.0)) * mix(1.2, 0.2 + 0.55 * drained, smoothstep(0.02, 0.55, bounce.y));
          float mirror = min(fresnel * (1.0 + 0.4 * drained) + (0.2 + 0.42 * r1.g) * drained, 0.85) * film;
          // Foam stays cool under a lantern, or it looks like batter.
          float tan1 = clamp(2.5 * (outgoingLight.r - outgoingLight.b) / (outgoingLight.r + outgoingLight.b + 0.001), 0.0, 1.0);
          outgoingLight = mix(outgoingLight, vec3(0.84, 1.0, 1.2) * dot(outgoingLight, vec3(0.25, 0.6, 0.15)), 0.75 * tan1 * foam * (1.0 - red));
          // Deep water is no floor: a lantern shows on it in streaks, and only a little of its light comes back out of it, cool.
          float inner = dot(outgoingLight, vec3(0.25, 0.6, 0.15));
          outgoingLight = mix(outgoingLight, vec3(0.45, 1.0, 1.08) * inner / (1.0 + 7.0 * inner), (1.0 - foam) * smoothstep(0.3, 1.4, depth) * sea * (1.0 - red));
          outgoingLight = mix(outgoingLight, seen, mirror);
          // Paler than the water by the light of the sky alone: no lantern browns them.
          outgoingLight = mix(outgoingLight, mix(vec3(0.075, 0.115, 0.14), vec3(0.13, 0.035, 0.035), red) + sky * 0.5, 0.6 * pull1);
          // Never quite black, or deep water close by is a hole.
          outgoingLight += mix(vec3(0.001, 0.006, 0.008), vec3(0.005, 0.001, 0.001), red) * film * (1.0 - foam) * (1.0 + 1.2 * smoothstep(0.04, 0.3, depth) * smoothstep(1.6, 0.4, depth) * sea);
          // Light shines through the thin top of a wave.
          outgoingLight += mix(vec3(0.0, 0.052, 0.059),vec3(0.014, 0.002, 0.002), red) * haze * smoothstep(0.15, 0.7, wave - open.x * 0.6) * smoothstep(0.8, 0.15, look.y) * film; // Not from above: there you look into the deep, not through the crest.
          diffuseColor.a = max(diffuseColor.a, mirror);
          #include <opaque_fragment>`)
        .replace('#include <fog_fragment>', `
          #define fogDensity (0.8 * fogDensity)
          #include <fog_fragment>
          #undef fogDensity`)
        .replace('#include <premultiplied_alpha_fragment>', `#include <premultiplied_alpha_fragment>
          // Moon and lamps on the water, bright enough to come through the mist.
          float rough = 0.055 + 0.075 * smoothstep(8.0, 60.0, away) + 0.14 * drained;
          float moonlit = glint(moonWay, look, fine, rough);
          vec3 lights = moonColor * ((smoothstep(0.35, 0.85, moonlit) * 1.0 + smoothstep(0.65, 1.0, moonlit) * 1.7) * (1.0 - drained) * smoothstep(0.0, 2.0, s) + moonlit * 0.6) * exp(-away * 0.009);
          #ifdef PLAIN
            // Nothing here makes bright light spill over into white.
            lights = mix(lights, vec3(dot(lights, vec3(0.3, 0.5, 0.2))), 0.5);
          #endif
          float warm = 0.0;
          for (int i = 0; i < ${LAMPS_SEEN}; i++) {
            if (lamps[i].w <= 0.0 || film < 0.01) break; // They come nearest first, the empty ones last.
            vec3 to = lamps[i].xyz - here;
            float far = length(to);
            float g = glint(to / far, look, fine, rough);
            warm += lamps[i].w * ((smoothstep(0.35, 0.8, g) * 0.5 + smoothstep(0.65, 1.0, g) * 1.3) * (1.0 - 0.8 * drained) + g * (0.3 + 0.35 * drained)) /(1.0 + far * 0.09);
          }
          lights += mix(vec3(1.0, 0.36, 0.08), vec3(1.0, 0.72, 0.34), smoothstep(0.45, 1.3, warm)) * min(warm, 2.0) * exp(-away * 0.014);
          gl_FragColor.rgb += lights * film * (0.1 + 1.1 * fresnel) * (1.0 - 0.4 * drained);`);
      LIFT.sea?.(s);
    };
    this.water = new THREE.Mesh(sheet(PLAIN ? 1 : 0.5), mat);
    this.water.renderOrder = 1;
    // Only where there is water, or beyond the map.
    this.patches = new Patches(this.water, (x, z, r) => Math.max(Math.abs(x), Math.abs(z)) + r > EDGE - 8 || !!this.wet?.near(x, z, r + 8));

    const foam = new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -10 });
    if (PLAIN) foam.defines = { ...foam.defines, PLAIN: '' };
    foam.customProgramCacheKey = () => 'searings';
    foam.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec4 spot;\nattribute vec4 kind;\nvarying vec2 at;\nvarying vec4 about;\nvarying vec4 stands;\n${WAVES}`)
        .replace('#include <begin_vertex>', `
          stands = vec4(spot.xy, min(spot.z, spot.w) * 1.15, step(0.99, kind.w) * step(kind.w, 1.01));
          // Measured from the edge of the thing: position.y goes from 0 there to 1 at the rim.
          vec2 side = position.xz * (spot.zw + position.y * kind.z);
          side = vec2(side.x * kind.y + side.y * kind.x, side.y * kind.y - side.x * kind.x);
          at = spot.xy + side;
          about = vec4(position.y, kind.w, spot.x + spot.y, bedAt(at).g);
          // Breakers lean over, so look for the water that has come to lie here.
          vec2 lean = placeAt(at).xz - at;
          lean = placeAt(at - lean).xz - at + lean;
          vec3 transformed = vec3(at.x, placeAt(at - lean).y + 0.05, at.y);
          if (bedAt(at).r > 0.35) transformed.y = -1.0;`)
        // A little towards you, or the bigger triangles of the sea would hide it.
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 nearer = projectionMatrix * (mvPosition + vec4(0.0, 0.0, min(0.42, -mvPosition.z * 0.1), 0.0));
          gl_Position.z = nearer.z / nearer.w * gl_Position.w;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec2 at;\nvarying vec4 about;\nvarying vec4 stands;\nuniform vec4 ship;\nfloat soft1;\n${WAVES}\n${FROTH}`)
        .replace('#include <color_fragment>', `
          // Drawn a little towards you, the foam behind a post would lie over the post.
          if (stands.w > 0.5) {
            vec2 way1 = at - cameraPosition.xz, post1 = stands.xy - cameraPosition.xz;
            float far1 = length(way1);
            if (dot(post1, way1) < far1 * far1 && abs(post1.x * way1.y - post1.y * way1.x) < far1 * stands.z) discard;
          }
          // None inside the boat, whoever stands in it.
          vec2 rel = at - ship.xy;
          float along = dot(rel, ship.zw) / 3.3, beside = rel.x * ship.w - rel.y * ship.z;
          // Drawn a little towards you, it would show through the far side.
          float eye1 = (cameraPosition.x - ship.x) * ship.w - (cameraPosition.z - ship.y) * ship.z;
          if (eye1 * beside < 0.0) beside *= 0.58;
          if (along * along * along * along + beside * beside * 0.95 < 1.0) discard;
          float t = about.x + (texture2D(spume, at * 0.23 + time * 0.012).g - 0.5) * 0.4;
          float pulse = 0.5 + 0.5 * sin(time * 1.4 + about.z);
          float ring = fract(time * 0.33 + about.z);
          float amount = max(1.2 * smoothstep(0.6 + 0.2 * pulse, 0.08, t), 0.62 * smoothstep(0.13, 0.0, abs(t - 0.15 - ring * 0.8)) * (1.0 - ring));
          vec2 white = froth(at * 1.2, amount * about.y, 0.24, 0.12);
          // Soft where it ends, and gone right before your eyes.
          white *= vec2(smoothstep(0.5, 1.8, length(vViewPosition)), 0.95);
          float out1 = bedAt(at).r;
          diffuseColor = vec4(mix(vec3(0.16, 0.2, 0.12), vec3(0.74, 0.82, 0.85), about.w) * white.y, white.x * smoothstep(0.0, 0.1, amount) * smoothstep(1.0, 0.8, about.x) * smoothstep(0.12, -0.03, out1) * mix(0.35, 0.95, about.w));
          // Round people only a breath of foam that fades out: lumps and holes under a lantern look like a slice of cheese.
          soft1 = step(1.5, about.y);
          if (soft1 > 0.5) {
            float bits = texture2D(spume, at * 0.42 + vec2(time * 0.03, -time * 0.02)).g - 0.5;
            float left = clamp(1.0 - about.x - 0.12 * pulse + bits * 0.7, 0.0, 1.0);
            float ripple1 = 0.24 * smoothstep(0.07, 0.0, abs(about.x + bits * 0.12 - 0.25 - 0.7 * ring)) * (1.0 - ring);
            // Thinner in the middle, but no hole: that would trail a swimmer as a dark disc.
            diffuseColor.a = mix(0.3, 0.6, smoothstep(0.0, 0.45, about.x)) * left * left * (3.0 - 2.0 * left) * smoothstep(1.0, 0.55, about.x) * smoothstep(0.12, -0.03, out1) * smoothstep(0.5, 1.8, length(vViewPosition));
            diffuseColor.a = max(diffuseColor.a, ripple1 * smoothstep(0.12, -0.03, out1));
          }
          if (diffuseColor.a < 0.01) discard;`)
        // A lantern right above it would make it glow.
        .replace('#include <opaque_fragment>', `
          float bright = dot(outgoingLight, vec3(0.25, 0.6, 0.15));
          outgoingLight = mix(outgoingLight, vec3(0.86, 1.0, 1.08) * bright / (1.0 + 2.5 * bright), 0.8 * soft1);
          #include <opaque_fragment>`);
    };
    this.rings = new THREE.Mesh(collar(PLAIN ? 14 : 26, PLAIN ? 2 : 4), foam);
    this.rings.renderOrder = 2;
    for (const m of [this.water, this.rings]) m.frustumCulled = false;
    this.mesh.add(this.water, this.rings, this.fresh.mesh);
  }

  /** What stands in the water for good, and how many swimmers and floating things had foam last time. */
  private posts: number[][] = [];
  private stirred = MOVERS;

  *raise(): Generator<void, void> {
    const maps = yield* seabed();
    for (const old of [this.uniforms.bed, this.uniforms.sand]) old.value?.dispose();
    [this.uniforms.bed.value, this.uniforms.sand.value] = maps;
    this.uniforms.edge.value = EDGE;
    this.uniforms.berth.value.set(PIER.x, PIER.z, Math.sin(PIER.yaw), Math.cos(PIER.yaw));
    this.fresh.build();
    yield;
    this.wet = new Shallows(HEIGHTS, GRID, EDGE);
    this.patches.renew();
    yield;

    // Everything that stands in the water gets a ring of foam.
    const list: number[][] = [];
    const add = (x: number, z: number, a: number, b: number, sin = 0, cos = 1, tall = true) => landHeight(x, z) < 0.2 && list.push([x, z, a, b, sin, cos, 0.75 + Math.min(0.6, a * 0.5), tall ? 1 : 0.98]);
    // Not the boat, whose foam is in the water itself and goes with it, nor what keeps swimmers out from under the pier.
    const [ps, pc] = [Math.sin(PIER.yaw), Math.cos(PIER.yaw)];
    const berth = (x: number, z: number) => { const [out, side] = [x * ps + z * pc, x * pc - z * ps]; return out > 0 && out < 28 && side > -1.6 && side < 5.4; };
    for (const o of SOLIDS) if (o.y0 < 0.1 && o.y1 > 0.15 && !berth(o.x - PIER.x, o.z - PIER.z)) add(o.x, o.z, (o.r || o.hx) * 0.94, (o.r || o.hz) * 0.94, o.sin, o.cos, o.y1 > 1.5);
    this.fixed = [];
    for (let out = 0.6, i = 0; out < 24; out += 3.6, i++) for (const side of [-1.98, 1.98]) {
      const p = pierPoint(out, side);
      add(p.x, p.z, 0.26, 0.26);
      if (i % 2 && side > 0) this.fixed.push(new THREE.Vector4(p.x, 2.88, p.z, 0.8));
    }
    const g = this.rings.geometry;
    const [spot, kind] = [new Float32Array((MOVERS + list.length) * 4), new Float32Array((MOVERS + list.length) * 4)];
    list.forEach((o, i) => (spot.set(o.slice(0, 4), (MOVERS + i) * 4), kind.set(o.slice(4), (MOVERS + i) * 4)));
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(spot, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('kind', new THREE.InstancedBufferAttribute(kind, 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = MOVERS + list.length;
    this.posts = list;
    this.stirred = MOVERS;
  }

  /** `lights` are the lamps being drawn right now. Where the boat is comes from `sail`. */
  update(time: number, x: number, z: number, haze: THREE.Color, moon: THREE.Color, lights: THREE.PointLight[] = [], world?: World): void {
    const u = this.uniforms;
    u.time.value = time;
    u.sky.value.copy(haze);
    u.moonColor.value.copy(moon);
    u.red.value = step(-0.2, 0.7, moon.r - moon.b);
    // In whole steps of the biggest triangles, so the waves do not shimmer as you walk.
    const [wx, wz] = [Math.round(x / 8) * 8, Math.round(z / 8) * 8];
    this.water.position.set(wx, 0, wz);

    const lamps = [...this.fixed, ...lights.filter((l) => l.intensity > 0).map((l) => new THREE.Vector4(l.position.x, l.position.y, l.position.z, Math.min(1, l.intensity / 16)))]
      // Lamps over the water first: those are the ones you see in it.
      .map((l) => ({ l, far: Math.hypot(l.x - x, l.z - z) + (landHeight(l.x, l.z) > 0 ? 14 : 0) }))
      .sort((a, b) => a.far - b.far);
    u.lamps.value.forEach((l, i) => (lamps[i] ? l.copy(lamps[i].l) : l.set(0, 1, 0, 0)));

    const { spot, kind } = this.rings.geometry.attributes as Record<string, THREE.InstancedBufferAttribute>;
    if (!spot) return;
    let n = 0;
    const ring = (px: number, pz: number, r: number, wide: number, much: number) => {
      if (n >= MOVERS) return;
      spot.setXYZW(n, px, pz, r, r);
      kind.setXYZW(n++, 0, 1, wide, much);
    };
    if (world) {
      for (const p of world.players) if (p.status !== 'ghost' && p.status !== 'escaped' && p.y < 0.3 && landHeight(p.x, p.z) < -0.05 && p.y < swell(p.x, p.z, time) + 0.02 && Math.hypot(p.x - x, p.z - z) > 0.9) {
        // A swimmer lies forward. 2: the soft kind. Your own would fill the lower half of the picture.
        const ahead = p.pose === Pose.swim ? 0.3 : 0;
        ring(p.x + Math.sin(p.yaw) * ahead, p.z + Math.cos(p.yaw) * ahead, 0.02, 0.76 + Math.min(0.16, p.speed * 0.05), 2);
      }
      for (const o of world.props) if (o.y < 0.6 && landHeight(o.x, o.z) < -0.25) ring(o.x, o.z, 0.42, 0.55, 0.9);
    }
    // Foam a hand wide is thinner than a pixel at this distance.
    if (PLAIN) this.rings.visible = n > 0 || this.posts.some((o) => Math.abs(o[0] - x) < 45 && Math.abs(o[1] - z) < 45);
    if (!n && !this.stirred) return;
    this.stirred = n;
    while (n < MOVERS) ring(0, 0, 0, 0, 0);
    for (const a of [spot, kind]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, MOVERS * 4);
      a.needsUpdate = true;
    }
  }

  /** Where the boat is, how long its wake is in metres, how strong (0 to 1), and which way it goes. */
  sail(x: number, z: number, out: number, rush = Math.min(1, out * 0.6), yaw = PIER.yaw, boat?: THREE.Object3D): void {
    const { value: hold } = this.uniforms.hold;
    if (boat) boat.updateMatrixWorld();
    // From the world into the boat, which rocks.
    (boat ? hold.copy(boat.matrixWorld) : hold.makeRotationY(yaw).setPosition(x, 0.6, z)).invert();
    this.uniforms.ship.value.set(x, z, Math.sin(yaw), Math.cos(yaw));
    this.uniforms.sailed.value = out;
    this.uniforms.rush.value = rush;
  }
}

/** The ground under the sea as pictures: height without corners, sea or still water, and the way to the shore; and the exact height. */
export function* seabed(): Generator<void, THREE.DataTexture[]> {
  // The sea is all low ground you can reach from the edge of the map.
  const open = new Uint8Array(GRID * GRID);
  const next = [0];
  open[0] = 1;
  while (next.length) {
    const at = next.pop()!;
    const i = at % GRID;
    for (let k = 0; k < 4; k++) {
      const to = k === 0 ? (i > 0 ? at - 1 : -1) : k === 1 ? (i < GRID - 1 ? at + 1 : -1) : k === 2 ? at - GRID : at + GRID;
      if (to < 0 || to >= open.length || open[to] || HEIGHTS[to] > 0.6) continue;
      open[to] = 1;
      next.push(to);
    }
  }
  yield;
  const data = new Uint16Array(GRID * GRID * 4);
  const exact = new Uint16Array(GRID * GRID);
  const half = THREE.DataUtils.toHalfFloat;
  // Rounded off, so that the waterline does not run along the triangles of the sand.
  let round = Float32Array.from(HEIGHTS);
  for (const step of [1, GRID, 1, GRID]) {
    yield;
    const last = round;
    round = last.map((v, at) => (at < GRID * 2 || at >= last.length - GRID * 2 || v > 4 ? v : (last[at - step] + 2 * v + last[at + step]) / 4));
  }
  [bed, bedOf] = [round, HEIGHTS];
  const h = (i: number, j: number) => Math.max(-6.9, HEIGHTS[Math.min(GRID - 1, Math.max(0, j)) * GRID + Math.min(GRID - 1, Math.max(0, i))]);
  for (let j = 0, at = 0; j < GRID; j++) {
    if (j % 24 === 0) yield;
    for (let i = 0; i < GRID; i++, at++) {
    // In deep water there is no slope to follow: head for the middle of the island.
    const deep = HEIGHTS[at] < -6;
    const gx = deep ? EDGE - i : h(i + 3, j) - h(i - 3, j);
    const gz = deep ? EDGE - j : h(i, j + 3) - h(i, j - 3);
    const l = Math.sqrt(gx * gx + gz * gz) || 1;
    data[at * 4] = half(round[at]);
    exact[at] = half(HEIGHTS[at]);
    data[at * 4 + 1] = half(open[at] || nearSea(open, i, j) ? 1 : 0);
    data[at * 4 + 2] = half(gx / l);
    data[at * 4 + 3] = half(gz / l);
  }
  }
  const maps = [new THREE.DataTexture(data, GRID, GRID, THREE.RGBAFormat, THREE.HalfFloatType), new THREE.DataTexture(exact, GRID, GRID, THREE.RedFormat, THREE.HalfFloatType)];
  maps[0].minFilter = maps[0].magFilter = THREE.LinearFilter;
  for (const map of maps) map.needsUpdate = true;
  return maps;
}
const nearSea = (open: Uint8Array, i: number, j: number) => {
  const at = j * GRID + i;
  return open[at + 2] || open[at - 2] || open[at + 2 * GRID] || open[at - 2 * GRID];
};

/** A picture that repeats: round lumps of foam, soft clouds, and the slope of smooth ripples. */
const FOAM_SIZE = PLAIN ? 128 : 256;
/** Foam and ripples, the same for every sea. Empty until paintFoam has been through: nobody sees water in the menu. */
export const FOAM = new THREE.DataTexture(new Uint8Array(FOAM_SIZE * FOAM_SIZE * 4), FOAM_SIZE, FOAM_SIZE, THREE.RGBAFormat);
let painted = false;
/** Works it out a few rows at a time, once. */
export function* paintFoam(): Generator<void, void> {
  if (painted) return;
  const size = FOAM_SIZE;
  let seed = 7;
  const rand = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  const cells = 9;
  const soft = 7;
  const dots = Array.from({ length: cells * cells }, () => [rand(), rand(), 0.75 + rand() * 0.5]);
  const lumps = new Float32Array(size * size);
  // Clouds and ripples are sums of waves that fit the picture a whole number of times.
  const waves = (least: number, most: number, count: number) => Array.from({ length: count }, () => {
    const a = rand() * Math.PI * 2;
    const k = least + rand() * (most - least);
    return [Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k), rand() * Math.PI * 2];
  });
  const [clouds, ripples] = [waves(1, 4, 9), waves(3, 9, 12)];
  const data = FOAM.image.data as Uint8Array;
  // So each wave takes only `size` different values, worked out once.
  const cloudAt = clouds.map(([, , c]) => Float64Array.from({ length: size }, (_, n) => Math.sin((n / size) * Math.PI * 2 + c)));
  const rippleAt = ripples.map(([, , c]) => Float64Array.from({ length: size }, (_, n) => Math.cos((n / size) * Math.PI * 2 + c)));
  const long = ripples.map(([a, b]) => Math.hypot(a, b));
  const wrap = size - 1;
  for (let j = 0, at = 0; j < size; j++) for (let i = 0; i < size; i++, at++) {
    if (!i && j % 8 === 0) yield;
    const x = i / size;
    const y = j / size;
    const cx = Math.floor(x * cells);
    const cy = Math.floor(y * cells);
    let near = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const d = dots[((cy + b + cells) % cells) * cells + ((cx + a + cells) % cells)];
      near += Math.exp((-soft * Math.hypot(cx + a + d[0] - x * cells, cy + b + d[1] - y * cells)) / d[2]);
    }
    // Neighbours melt together instead of meeting in a crease.
    lumps[at] = Math.log(near);
    let cloud = 0;
    let sx = 0;
    let sy = 0;
    for (let n = 0; n < clouds.length; n++) cloud += cloudAt[n][(clouds[n][0] * i + clouds[n][1] * j) & wrap];
    for (let n = 0; n < ripples.length; n++) {
      const [a, b] = ripples[n];
      const v = rippleAt[n][(a * i + b * j) & wrap];
      sx += (a * v) / long[n];
      sy += (b * v) / long[n];
    }
    data[at * 4 + 1] = Math.max(0, Math.min(255, 128 + cloud * 26));
    data[at * 4 + 2] = Math.max(0, Math.min(255, 128 + sx * 36));
    data[at * 4 + 3] = Math.max(0, Math.min(255, 128 + sy * 36));
  }
  // By rank, so that half the foam is half the picture.
  yield;
  const order = Float32Array.from(lumps).sort();
  const levels = Array.from({ length: 256 }, (_, i) => order[Math.floor((i / 256) * order.length)]);
  for (let at = 0; at < lumps.length; at++) {
    let [lo, hi] = [0, 255];
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (levels[mid] <= lumps[at]) lo = mid;
      else hi = mid - 1;
    }
    data[at * 4] = lo;
  }
  FOAM.wrapS = FOAM.wrapT = THREE.RepeatWrapping;
  FOAM.magFilter = THREE.LinearFilter;
  FOAM.minFilter = THREE.LinearMipmapLinearFilter;
  FOAM.generateMipmaps = true;
  FOAM.anisotropy = PLAIN ? 1 : 4;
  FOAM.needsUpdate = true;
  painted = true;
}

/** A flat sheet of squares, small near the middle and twice as big in each ring around it, joined without gaps. */
function sheet(least: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  const known = new Map<number, number>();
  const at = (x: number, z: number) => {
    const key = (x * 4 + 2048) * 4096 + z * 4 + 2048;
    let i = known.get(key);
    if (i === undefined) {
      known.set(key, (i = pos.length / 3));
      pos.push(x, 0, z);
    }
    return i;
  };
  const cells = 24;
  let inner = 0;
  const rings: { inner: number; from: number }[] = [];
  for (let size = least, reach = least * cells * 2; inner < 168; size *= 2, reach = size >= 8 ? 168 : size * cells * 2) {
    rings.push({ inner, from: index.length });
    for (let z = -reach; z < reach; z += size) for (let x = -reach; x < reach; x += size) {
      if (x >= -inner && x < inner && z >= -inner && z < inner) continue;
      const mid = size / 2;
      // Sides that touch the smaller squares need the point half way.
      const inX = x >= -inner && x < inner;
      const inZ = z >= -inner && z < inner;
      const ring = [at(x, z)];
      if (inZ && x === inner) ring.push(at(x, z + mid));
      ring.push(at(x, z + size));
      if (inX && z + size === -inner) ring.push(at(x + mid, z + size));
      ring.push(at(x + size, z + size));
      if (inZ && x + size === -inner) ring.push(at(x + size, z + mid));
      ring.push(at(x + size, z));
      if (inX && z === inner) ring.push(at(x + mid, z));
      // Cut the same way as the ground, so the film of water lies on it exactly.
      if (ring.length === 4) index.push(ring[0], ring[1], ring[3], ring[3], ring[1], ring[2]);
      else {
        const c = at(x + mid, z + mid);
        ring.forEach((p, i) => index.push(c, p, ring[(i + 1) % ring.length]));
      }
    }
    inner = reach;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  g.userData.rings = rings;
  return g;
}

/** A flat ring. x and z go around, y goes from the inside to the outside. */
function collar(around: number, out: number): THREE.InstancedBufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= out; r++) for (let a = 0; a <= around; a++) {
    const t = (a / around) * Math.PI * 2;
    pos.push(Math.sin(t), r / out, Math.cos(t));
    if (r < out && a < around) {
      const i = r * (around + 1) + a;
      index.push(i, i + around + 1, i + 1, i + 1, i + around + 1, i + around + 2);
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  return g;
}
