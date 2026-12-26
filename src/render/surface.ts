/** How surfaces look up close. */
import * as THREE from 'three';
import { MIST_AT, MOON_WAY } from './mist';
import { LIFT } from './lift';
import { PLAIN } from './quality';
import { CHEAP, GRAINS } from './thrift';
import { TILE_UNIFORMS } from './tiles';
import { EYES_GLSL, TREADS, TREAD_GLSL } from './tread';
import { VEIL_GLSL, VEIL_LIFT } from './veil';

/** Seconds, for everything that moves in the wind. */
export const WIND = { value: 0 };
/** The campfire, and how high it burns. Its own light ends after a few steps; this is the glow on the edge of the clearing. */
export const HEARTH = { value: new THREE.Vector4(0, -999, 0, 0) };
/** Whom the camera follows, x and z. Plants between the two make way. */
export const SEEN = { value: new THREE.Vector2() };
/** Does a plant that stands here make way for the camera? The same sum as in the shader below, without what it does for others. */
export function makesWay(x: number, z: number, cam: { x: number; z: number }): boolean {
  const [gx, gz] = [SEEN.value.x - cam.x, SEEN.value.y - cam.z];
  const reach = gx * gx + gz * gz;
  let off = Math.hypot(x - cam.x, z - cam.z);
  if (reach > 1) {
    const along = Math.min(1, Math.max(0, ((x - cam.x) * gx + (z - cam.z) * gz) / reach));
    off = Math.min(Math.max(off - 0.3, off * 0.55), Math.hypot(cam.x + gx * along - x, cam.z + gz * along - z) * (0.4 + 0.35 * along * along) + 0.1);
  }
  return off < 1;
}
/** 1 while you lie on the ground and look through your own eyes. */
export const PRONE = { value: 0 };
/** The nearest tree to climb: its trunk (x, z, and how far off a plant still belongs to it). While you sit in it, which way you look and how far its leaves make way. */
export const NEST = { at: { value: new THREE.Vector3() }, eye: { value: new THREE.Vector4() } };
/** Somebody else you must not lose behind a leaf: x, z and how much (0 is nobody). */
export const FACED = { value: new THREE.Vector3() };

/** Phones and weak computers draw a simpler version. */
export { PLAIN } from './quality';

/**
 * One material for everything that is not water or sky: a soft edge light, so things stand out against
 * the night, and a pattern picked by the fourth number of the colour (see patterns.ts).
 */
export function rimmed(material: THREE.MeshStandardMaterial, strength = 0.5, { color = '#9fb8dc', rest = false, land = false } = {}): THREE.MeshStandardMaterial {
  if (rest) material.defines = { ...material.defines, REST: '' };
  if (land) material.defines = { ...material.defines, LAND: '' };
  if (PLAIN) material.defines = { ...material.defines, PLAIN: '' };
  // The ground fills the most pixels. On weak computers its points, a metre or two apart, do whatever changes slowly.
  if (PLAIN && land) material.defines = { ...material.defines, MISTED: '' };
  if (CHEAP) material.defines = { ...material.defines, CHEAP: '' };
  material.onBeforeCompile = (s) => {
    s.uniforms.rim = { value: new THREE.Color(color).multiplyScalar(strength) };
    Object.assign(s.uniforms, { nest: NEST.at, nested: NEST.eye });
    Object.assign(s.uniforms, TILE_UNIFORMS, GRAINS, { wind: WIND, seen: SEEN, faced: FACED, prone: PRONE, hearth: HEARTH, treads: TREADS });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        varying vec3 vRest;
        varying float vUp;
        varying vec3 vSide;
        varying float vOdd;
        varying float vRoom;
        uniform float wind;
        uniform vec2 seen;
        ${VEIL_GLSL}
        uniform vec3 faced;
        uniform vec3 nest;
        uniform vec4 nested;
        uniform float prone;
        uniform vec4 treads[4];
        #ifdef LAND
          attribute vec4 soil;
          varying vec4 vSoil;
        #endif
        #ifdef MISTED
          varying vec4 vMist;
          varying float vSteep;
          varying vec3 vBroad;
          uniform highp sampler3D grains;
          float broad(vec3 x) { vec3 i = floor(x), f = fract(x); return textureLod(grains, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 32.0, 0.0).r; }
          ${MIST_AT}
        #endif
        #ifdef REST
          attribute vec3 rest;
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef REST
          vRest = rest;
        #else
          vRest = position;
        #endif
        vSide = normal;
        // How far indoors it is comes with the number of the pattern.
        vRoom = 0.0;
        #if defined(USE_COLOR_ALPHA) && defined(REST)
          float shell = floor(color.a / 32.0);
          vRoom = shell / 3.0;
          vColor.a -= shell * 32.0;
        #endif
        // A number of its own for each plant and rock, so no two have the same moss.
        vOdd = 0.0;
        #ifdef USE_INSTANCING
          vOdd = fract((instanceMatrix[3].x + instanceMatrix[3].z) * 0.37) * 23.0;
        #endif
        #ifdef LAND
          vSoil = soil;
        #endif
        #ifdef MISTED
          vSteep = step(normal.y, 0.8);
          vBroad = vec3(broad(vec3(position.xz * 0.5, 31.0)), broad(vec3(position.xz * 0.28, 3.0)), broad(vec3(position.xz * 0.23, 9.0)));
        #endif
        vec3 upright = normal;
        #ifdef USE_INSTANCING
          upright = mat3(instanceMatrix) * upright;
        #endif
        vUp = normalize(mat3(modelMatrix) * upright).y;
        #if defined(USE_COLOR_ALPHA) && !defined(REST)
          // Leaves: how far each point swings is the fraction of its pattern number.
          if (color.a > 13.9 && color.a < 15.0) {
            float loose = max(color.a - 14.0, 0.0);
            vec3 root = modelMatrix[3].xyz;
            #ifdef USE_INSTANCING
              root += instanceMatrix[3].xyz;
            #endif
            #if defined(USE_INSTANCING) && !defined(LAND)
              // What hangs from a tree to climb makes way upwards: drawn to its root it would hang down in strips.
              bool hangs = position.y > 1.6 && length(root.xz - nest.xy) < nest.z + 0.8;
              // Grass and small plants right before your eyes make way.
              float off = length(root.xz - cameraPosition.xz);
              // From behind, so do those that stand between the camera and whom it follows.
              vec2 gap = seen - cameraPosition.xz;
              float reach = dot(gap, gap);
              if (reach > 1.0) {
                float along = clamp(dot(root.xz - cameraPosition.xz, gap) / reach, 0.0, 1.0);
                off = min(max(off - 0.3, off * 0.55), length(cameraPosition.xz + gap * along - root.xz) * mix(0.4, 0.75, along * along) + 0.1);
                if (faced.z > 0.0) {
                  vec2 to = faced.xy - cameraPosition.xz;
                  float at = clamp(dot(root.xz - cameraPosition.xz, to) / max(dot(to, to), 0.01), 0.0, 1.0);
                  off = min(off, length(cameraPosition.xz + to * at - root.xz) * 0.6 + 0.1 + 2.0 * (1.0 - faced.z));
                }
              }
              if (hangs) transformed = mix(vec3(0.0, 3.6, 0.0), transformed, mix(smoothstep(0.38, 1.05, length(root.xz - cameraPosition.xz)), 1.0, smoothstep(2.5, 3.2, position.y)));
              else if (position.y < 0.55 && dot(position.xz, position.xz) < 0.4) transformed *= smoothstep(0.35, 1.1, off);
              else transformed *= mix(1.0, smoothstep(0.38, 1.05, off), (1.0 - smoothstep(2.5, 3.2, position.y)) * (1.0 - smoothstep(2.4, 3.8, dot(position.xz, position.xz) * (reach > 1.0 ? 0.3 : 1.0))));
            #endif
            float when = wind - (root.x * 0.7 + root.z * 0.4) * 0.35;
            float gust = 0.55 + 0.45 * sin(when * 0.37) * sin(when * 0.23 + 1.0);
            float slow = sin(when * 1.15 + position.y * 0.25), quick = sin(when * 2.9 + position.x * 2.3 + position.z * 1.9);
            transformed += loose * gust * vec3(slow * 0.17 + quick * 0.05, quick * 0.045 - abs(slow) * 0.03, slow * 0.09 - quick * 0.05);
            #if defined(USE_INSTANCING) && !defined(LAND)
              ${TREAD_GLSL}
              if (!hangs) {${EYES_GLSL}
              }
              // The leaves of the tree you sit in hang short where you look out: an arch round what you see.
              if (nested.w > 0.0 && length(root.xz - nest.xy) < nest.z + 0.8) {
                mat3 m = mat3(modelMatrix) * mat3(instanceMatrix);
                vec3 there = root + m * transformed - cameraPosition;
                float along = dot(there, nested.xyz);
                if (along > -0.4) {
                  vec3 right = normalize(cross(nested.xyz, vec3(0.0, 1.0, 0.0))), over = cross(right, nested.xyz);
                  float deep = max(along, 0.25), aside = dot(there, right) / deep, high = dot(there, over);
                  float least = deep * (0.4 + 0.1 * sin(aside * 9.0) - 0.5 * aside * aside);
                  if (abs(aside) < 1.1 && high < least) transformed += transpose(m) * (over * (least - high) * nested.w) / dot(m[1], m[1]);
                }
              }
              // A long leaf of a plant that stands well aside bows down where it would cross somebody you must see.
              if (reach > 1.0 && !hangs) {
                mat3 m = mat3(modelMatrix) * mat3(instanceMatrix);
                vec3 tip = m * transformed;
                vec2 here = root.xz + tip.xz - cameraPosition.xz;
                float at = dot(here, gap) / reach;
                float bows = (1.0 - smoothstep(0.45, 0.95, length(here - gap * at))) * smoothstep(-0.1, 0.1, at) * (1.0 - smoothstep(1.02, 1.12, at));
                if (faced.z > 0.0) {
                  vec2 to = faced.xy - cameraPosition.xz;
                  at = dot(here, to) / max(dot(to, to), 0.01);
                  bows = max(bows, faced.z * (1.0 - smoothstep(0.6, 1.1, length(here - to * at))) * smoothstep(-0.1, 0.1, at) * (1.0 - smoothstep(0.95, 1.1, at)));
                }
                if (bows > 0.0) transformed -= transpose(m) * vec3(0.0, max(0.0, tip.y) * 0.8 * bows * (1.0 - smoothstep(2.0, 3.2, tip.y)), 0.0) / dot(m[1], m[1]);
              }
              // Not in the film before a match: seen from above it would pull the crowns below up into the picture.
              if (faced.z >= 0.0) {${VEIL_LIFT}}
            #endif
          }
        #endif`);
    if (PLAIN && land) {
      s.vertexShader = s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n#ifdef USE_FOG\n vMist = mistAt(vFogWay, 1.0);\n#endif');
      s.fragmentShader = s.fragmentShader
        // Dry ground has no gloss worth a look into a table.
        .replace('#include <lights_physical_fragment>', THREE.ShaderChunk.lights_physical_fragment.replace(/#ifdef STANDARD[\s\S]*?dfgLUT[\s\S]*$/, ''))
        .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        // The same light as RE_Direct_Physical gives something perfectly rough, where most of its sums cancel out.
        void RE_Direct_Ground(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
          float facing = dot(geometryNormal, directLight.direction);
          float straight = saturate(facing);
          float half1 = sqrt(saturate(0.5 + 0.5 * dot(directLight.direction, geometryViewDir)));
          float gloss = 0.04 + 0.96 * exp2((-5.55473 * half1 - 6.98316) * half1);
          vec3 light = directLight.color * RECIPROCAL_PI;
          reflectedLight.directSpecular += light * (straight * gloss * 0.52 / max(straight + saturate(dot(geometryNormal, geometryViewDir)), EPSILON));
          reflectedLight.directDiffuse += light * material.diffuseContribution * (saturate((facing + wrap) / (1.0 + wrap)) * (1.0 - gloss));
        }
        void RE_IndirectDiffuse_Ground(const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
          reflectedLight.indirectDiffuse += irradiance * RECIPROCAL_PI * 0.965 * material.diffuseContribution;
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Ground
        #undef RE_IndirectDiffuse
        #define RE_IndirectDiffuse RE_IndirectDiffuse_Ground
        #undef RE_IndirectSpecular`);
    }
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        #ifdef MISTED
          varying vec4 vMist;
          varying float vSteep;
          varying vec3 vBroad;
        #endif
        #ifdef TREE
          uniform vec2 seen;
          uniform vec3 faced;
        #endif
        uniform vec3 rim;
        uniform vec4 hearth;
        varying vec3 vRest;
        varying float vUp;
        varying vec3 vSide;
        varying float vOdd;
        varying float vRoom;
        // How much of the night gets to it. What is right before your eyes keeps its tone.
        #ifdef LAND
          const float leafy = 0.0;
          float night() { return 1.0; }
        #else
          float leafy = 0.0;
          float night() { return 1.0 - 0.86 * vRoom * (1.0 - exp(-0.35 * dot(vViewPosition, vViewPosition))); }
        #endif
        #ifdef LAND
          varying vec4 vSoil;
          float wet = 0.0;
        #endif
        #ifdef CHEAP
          uniform highp sampler3D grains;
        #endif
        uniform mediump sampler2DArray tiles;
        uniform vec3 means[10];
        // A picture from three sides, blended by which way the surface faces.
        vec3 tile(int layer, float scale, vec3 side, vec3 dx, vec3 dy) {
          vec3 p = vRest * scale;
          dx *= scale;
          dy *= scale;
          vec3 c = vec3(0.0);
          if (side.x > 0.03) c += side.x * textureGrad(tiles, vec3(p.z, -p.y, layer), vec2(dx.z, -dx.y), vec2(dy.z, -dy.y)).rgb;
          if (side.y > 0.03) c += side.y * textureGrad(tiles, vec3(p.xz, layer), dx.xz, dy.xz).rgb;
          if (side.z > 0.03) c += side.z * textureGrad(tiles, vec3(p.x, -p.y, layer), vec2(dx.x, -dx.y), vec2(dy.x, -dy.y)).rgb;
          return c / means[layer];
        }
        float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float noise3(vec3 x) {
          vec3 i = floor(x), f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          #ifdef CHEAP
            return texture(grains, (i + f + 0.5) / 32.0).r;
          #endif
          return mix(mix(mix(hash3(i),hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float worn = 0.0;
        float creases = 0.0;
        float shine = 0.0;
        float stony = 0.0;
        // Long lines that wander, join and part.
        // Round cushions: 1 in the middle of each, 0 between them.
        float cushions(vec3 p) {
          vec3 i = floor(p - 0.5);
          float d = 1.0;
          for (int k = 0; k < 8; k++) {
            vec3 c = i + vec3(k & 1, (k >> 1) & 1, k >> 2);
            vec3 o = c + 0.25 + 0.5 * vec3(hash3(c), hash3(c + 19.0), hash3(c + 47.0)) - p;
            d = min(d, dot(o, o));
          }
          return 1.0 - smoothstep(0.0, 0.62, d);
        }
        #ifdef LAND
          vec2 hash2(vec2 p) { vec3 a = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
          // Fallen leaves: how much, and which.
          vec2 litter(vec2 p, float some) {
            vec2 cell = floor(p), f = fract(p);
            vec2 k = hash2(cell + 57.0);
            if (k.x > some) return vec2(0.0);
            vec2 h = hash2(cell + 13.0);
            vec2 d = f - 0.35 - 0.3 * h;
            float a = k.y * 6.28;
            d = vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a)) / (0.2 + 0.12 * h.x);
            float w = 0.42 * (1.0 - d.x * d.x);
            return vec2(smoothstep(0.0, 0.08, w - abs(d.y)) * (0.75 + 0.25 * smoothstep(0.02, 0.07, abs(d.y))), h.y);
          }
          vec2 bump = vec2(0.0);
          float seat = 0.0;
          // Flat stones pressed into the ground, no two alike: how much stone is here, and its shade. Leaves its slope in bump.
          vec2 stones(vec2 p, float some) {
            vec2 cell = floor(p), f = fract(p);
            vec2 got = vec2(0.0);
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
              vec2 c = vec2(float(i), float(j));
              vec2 k = hash2(cell + c + 71.0);
              if (k.x > some) continue;
              vec2 h = hash2(cell + c);
              vec2 d = f - c - 0.25 - 0.5 * h;
              float a = k.y * 6.28, r = 0.09 + 0.36 * h.x * h.y + 0.05 * k.y;
              d = vec2(d.x * cos(a) - d.y * sin(a), (d.x * sin(a) + d.y * cos(a)) * 1.35);
              // Too far for the stone and for the dent it sits in.
              if (dot(d, d) > 2.98 * r * r) continue;
              float turn = atan(d.y, d.x);
              float l = length(d) / (r * (1.0 + 0.09 * sin(turn * 3.0 + a) + 0.06 * sin(turn * 5.0 + a * 3.0)));
              float on = smoothstep(1.0, 0.86, l);
              seat = max(seat, smoothstep(1.5, 0.95, l));
              if (on > got.x) {
                got = vec2(on, 0.8 + 0.4 * h.y);
                vec2 way = d / max(length(d), 0.001);
                way = vec2(way.x * cos(a) + way.y * sin(a), -way.x * sin(a) + way.y * cos(a));
                bump = way * smoothstep(0.35, 0.95, l) * on;
              }
            }
            return got;
          }
        #endif
        float ridge(float v) { v = 1.0 - abs(v * 2.0 - 1.0); return v * v; }`)
      .replace('#include <color_fragment>', `
        #ifdef USE_COLOR_ALPHA
          diffuseColor.rgb *= vColor.rgb;
          worn = vColor.a;
        #elif defined(USE_COLOR)
          diffuseColor.rgb *= vColor;
        #endif
        vec3 q = vRest + 5.0 + vOdd;
        vec3 pdx = dFdx(vRest), pdy = dFdy(vRest);
        // Small things are only worked out where they can be seen.
        float away = length(vViewPosition);
        #ifdef TREE
          // The trunk can lean well away from its roots. Test the actual bark, branches and leaves.
          // A fixed screen pattern softens the edge without sorting transparent triangles.
          if (away < 8.0 && faced.z >= 0.0) {
            vec2 gap = seen - cameraPosition.xz;
            float reach = length(gap);
            if (reach > 0.5 && reach < 8.0) {
              vec2 here = (-vViewPosition * mat3(viewMatrix)).xz;
              float along = dot(here, gap) / reach;
              // Cover both the player and the middle of the picture when looking over a shoulder.
              float side = min(abs(vViewPosition.x), abs(here.x * gap.y - here.y * gap.x) / reach);
              float cut = smoothstep(0.5, 1.0, reach) * (1.0 - smoothstep(reach - 0.45, reach, along))
                * (1.0 - smoothstep(0.68, 1.24, side));
              if (cut > fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))))) discard;
            }
          }
        #endif
        #ifdef MISTED
          // The ground as below, without what is too small or too faint to miss. vBroad: soft noise with cells of 2, 3.6 and 4.3 m.
          float paved = (worn - 8.0) / 0.4;
          worn = 0.0;
          vec3 flatly = vec3(0.0, 1.0, 0.0);
          float lane = abs(vSoil.w);
          float jump = max(abs(dFdx(vSoil.w)) / max(length(pdx.xz), 1e-5), abs(dFdy(vSoil.w)) / max(length(pdy.xz), 1e-5));
          float lone = smoothstep(1.7, 1.2, jump) * smoothstep(0.3, 0.05, vSoil.x - paved);
          float ragged = vSoil.x - 0.62 * lone * smoothstep(0.9, 2.3, lane) * smoothstep(4.0, 3.2, lane);
          if (vSoil.x < 0.75) ragged += ((noise3(vRest * 0.9) - 0.5) * 0.75 + (noise3(vRest * 3.1) - 0.5) * 0.3) * smoothstep(0.75, 0.5, vSoil.x);
          if (away < 26.0 && abs(ragged - 0.4) < 0.18) ragged += (noise3(vRest * 9.0) - 0.5) * 0.16 * smoothstep(26.0, 12.0, away);
          float path = smoothstep(0.3, 0.5, ragged);
          float rest1 = (1.0 - path) / max(1.0 - vSoil.x, 0.02);
          vec2 other = min(vSoil.yz * rest1, vec2(1.0 - path));
          float grassy = max(0.0, 1.0 - path - other.x - other.y);
          float patchy = vBroad.z * 0.75 + noise3(vec3(vRest.xz * 0.8, 2.0)) * 0.25;
          vec3 c = vec3(0.0);
          float dark = 1.0;
          if (path > 0.0) {
            float road = path * smoothstep(0.35, 0.8, paved + (noise3(vRest * 0.9 + 4.0) - 0.5) * 0.5);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.105, 0.094, 0.058), vec3(0.158, 0.146, 0.108), road), path) * (1.0 - 1.1 * path * (1.0 - path));
            float worn2 = abs(lane + (vBroad.x - 0.5) * 0.5 - 0.62);
            float rut = road * lone * smoothstep(0.3, 0.05, worn2) * smoothstep(0.3, 0.55, vBroad.y);
            if (path > 0.6 && lane < 50.0) {
              float hollow = noise3(vec3(vRest.xz * 0.72, 21.0)) * 0.78 + noise3(vec3(vRest.xz * 1.9, 5.0)) * 0.22 + 0.13 * rut;
              dark = 1.0 - 0.39 * smoothstep(0.54, 0.79, hollow) * smoothstep(0.6, 0.95, path);
              wet = smoothstep(0.735, 0.88, hollow) * smoothstep(0.75, 1.0, path);
            }
            c = path * tile(0, 0.36, flatly, pdx, pdy) * (0.3 + 0.7 * tile(0, 0.083, flatly, pdx, pdy));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.1, 0.03), path * smoothstep(0.42, 0.62, patchy) * 0.6 * (1.0 - road));
            dark *= (1.0 - 0.42 * rut) * (1.0 + 0.16 * lone * road * smoothstep(0.42, 0.34, worn2) * smoothstep(0.24, 0.32, worn2));
          }
          if (grassy > 0.02) c += grassy * tile(1, 0.42, flatly, pdx, pdy) * (0.45 + 0.55 * tile(1, 0.09, flatly, pdx, pdy));
          c *= (1.0 - 0.4 * (path + grassy) * smoothstep(0.5, 0.26, patchy)) * dark;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.048, 0.042, 0.035), wet);
          if (other.x > 0.02) c += other.x * tile(2, 0.3, flatly, pdx, pdy) * (0.5 + 0.5 * tile(2, 0.07, flatly, pdx, pdy));
          if (other.y > 0.02) {
            vec3 side = vSide * vSide;
            side = max(side * side / max(dot(side, side), 1e-4) - 0.02, 0.0);
            c += other.y * tile(3, 0.22, side / (side.x + side.y + side.z), pdx, pdy);
          }
          diffuseColor.rgb *= c;
        #else
        if (worn > 13.9 && worn < 15.0) {
          #ifndef LAND
            leafy = 1.0;
          #endif
          diffuseColor.rgb *= (0.86 + 0.28 * noise3(vRest * 1.7)) * mix(0.5, 1.0, smoothstep(0.7, 3.4, away));
          worn = 0.0;
        } else if (worn > 16.5 && worn < 18.5) {
          // Painted plaster and canvas: clean, with broad soft changes of tone.
          float broad = noise3(vRest * 0.55 + 3.0);
          if (worn < 17.5) diffuseColor.rgb *= 0.88 + 0.2 * broad + 0.05 * noise3(vRest * 2.1);
          else diffuseColor.rgb *= 0.86 + 0.16 * broad + 0.1 * noise3(vRest * vec3(2.6, 0.35, 2.6));
          worn = 0.0;
        } else if (worn > 5.5 && (worn < 9.5 || worn > 10.5)) {
          #ifdef REST
            vec3 side = abs(normalize(cross(pdx, pdy) + 1e-9));
          #else
            vec3 side = abs(normalize(vSide));
          #endif
          side = side * side * side * side;
          side = max(side - 0.02, 0.0);
          side /= side.x + side.y + side.z;
          vec3 c;
          #ifdef LAND
            vec3 flatly = vec3(0.0, 1.0, 0.0);
            // Paths end in a soft wavy edge with a slight step down.
            // Roads are trodden narrow in the middle, and plants creep in from the sides.
            float lane = abs(vSoil.w);
            // Only the edge wanders: no holes where the ground is all trodden.
            float ragged = vSoil.x + ((noise3(vRest * 0.9) - 0.5) * 0.75 + (noise3(vRest * 3.1) - 0.5) * 0.3) * smoothstep(0.75, 0.5, vSoil.x);
            // Where two roads meet the side changes at once. Neither there nor on the open ground of a camp are there edges or ruts.
            float jump = max(abs(dFdx(vSoil.w)) / max(length(dFdx(vRest.xz)), 1e-5), abs(dFdy(vSoil.w)) / max(length(dFdy(vRest.xz)), 1e-5));
            float lone = smoothstep(1.7, 1.2, jump) * smoothstep(0.3, 0.05, vSoil.x - (worn - 8.0) / 0.4);
            ragged -= 0.62 * lone * smoothstep(0.9, 2.3, lane) * smoothstep(4.0, 3.2, lane);
            // A crumbling edge: the ground breaks off where the grass ends.
            float path = smoothstep(0.3, 0.5, ragged + (noise3(vRest * 9.0) - 0.5) * 0.16 * smoothstep(26.0, 12.0, away));
            float road = path * smoothstep(0.35, 0.8, (worn - 8.0) / 0.4 + (noise3(vRest * 0.9 + 4.0) - 0.5) * 0.5);
            float rest1 = (1.0 - path) / max(1.0 - vSoil.x, 0.02);
            vec2 other = min(vSoil.yz * rest1, vec2(1.0 - path));
            float grassy = max(0.0, 1.0 - path - other.x - other.y);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.105, 0.094, 0.058), vec3(0.158, 0.146, 0.108), road), path) * (1.0 - 1.1 * path * (1.0 - path));
            // Two wheel ruts that come and go, and hollows that hold water. None where the last number of the soil says so.
            float worn2 = lane + (noise3(vec3(vRest.xz * 0.5, 31.0)) - 0.5) * 0.5;
            float rut = road * lone * smoothstep(0.3, 0.05, abs(worn2 - 0.62)) * smoothstep(0.3, 0.55, noise3(vec3(vRest.xz * 0.28, 3.0)));
            float hollow = noise3(vec3(vRest.xz * 0.72, 21.0)) * 0.78 + noise3(vec3(vRest.xz * 1.9, 5.0)) * 0.22 + 0.13 * rut;
            float brim = smoothstep(0.54, 0.79, hollow) * smoothstep(0.6, 0.95, path) * step(lane, 50.0);
            wet = smoothstep(0.735, 0.88, hollow + 0.03 * (noise3(vRest * 6.0) - 0.5)) * smoothstep(0.75, 1.0, path) * step(lane, 50.0);
            c = vec3(0.0);
            if (grassy > 0.02) c += grassy * tile(1, 0.42, flatly, pdx, pdy) * (0.45 + 0.55 * tile(1, 0.09, flatly, pdx, pdy));
            if (path > 0.02) c += path * tile(0, 0.36, flatly, pdx, pdy) * (0.3 + 0.7 * tile(0, 0.083, flatly, pdx, pdy));
            #ifndef PLAIN
              if (path > 0.5 && away < 34.0) {
                float some = smoothstep(34.0, 24.0, away) * 0.95 * smoothstep(0.56, 0.68, noise3(vec3(vRest.xz * 0.6, 4.0)) + 0.06 * road);
                if (some > 0.0) {
                vec2 flat1 = stones(vRest.xz * 1.7, some);
                flat1.x *= smoothstep(0.6, 0.95, path);
                bump *= flat1.x;
                c *= 1.0 - 0.32 * seat * path;
                c = mix(c, vec3(1.05, 1.08, 1.12) * flat1.y, flat1.x * 0.8);
                }
              }
            #endif
            // Damp and mossy patches, so no wide stretch is one tone.
            float patchy = noise3(vec3(vRest.xz * 0.23, 9.0)) * 0.75 + noise3(vec3(vRest.xz * 0.8, 2.0)) * 0.25;
            float soft = path * smoothstep(0.42, 0.62, patchy + 0.08 * (noise3(vRest * 4.0) - 0.5));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.1, 0.03), soft * 0.6 * (1.0 - road));
            c *= 1.0 - 0.4 * (path + grassy) * smoothstep(0.5, 0.26, patchy);
            #ifndef PLAIN
              if (away < 26.0 && wet < 0.9) {
              float many = 0.1 + 0.8 * smoothstep(0.46, 0.66, noise3(vec3(vRest.xz * 0.3, 17.0)));
              many *= (1.0 - 0.75 * road) * smoothstep(26.0, 17.0, away);
              vec2 fallen = litter(vRest.xz * 2.6, many) * vec2((path + grassy), 1.0);
              vec2 more = litter(vRest.zx * 3.7 + 5.0, many) * vec2((path + grassy), 1.0);
              if (more.x > fallen.x) fallen = more;
              diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.19, 0.105, 0.04), vec3(0.11, 0.13, 0.04), fallen.y), fallen.x);
              c = mix(c, vec3(1.0), fallen.x * 0.8);
              }
            #endif
            c *= (1.0 - 0.42 * rut) * (1.0 + 0.16 * lone * road * smoothstep(0.42, 0.34, abs(worn2 - 0.62)) * smoothstep(0.24, 0.32, abs(worn2 - 0.62))) * (1.0 - 0.39 * brim);
            if (wet > 0.0) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.048, 0.042, 0.035), wet); bump *= 1.0 - wet; }
            if (other.x > 0.02) c += other.x * tile(2, 0.3, flatly, pdx, pdy) * (0.5 + 0.5 * tile(2, 0.07, flatly, pdx, pdy));
            if (other.y > 0.02) c += other.y * tile(3, 0.22, side, pdx, pdy);
          #else
            float mossy = 0.0, laid = 0.0, groove = 0.0;
            if (worn < 6.5) { c = 0.6 + 0.4 * tile(4, 0.5, side, pdx, pdy); mossy = 1.0; stony = 1.0; laid = max(worn - 6.0, 0.0) / 0.44;
              // Lighter on top. Painted cracks were tried: they close into loops.
              if (laid > 0.02) {
                c *= 0.88 + 0.22 * smoothstep(0.2, 0.9, vUp);
              }
            }
            else if (worn < 7.5) { c = tile(8, 0.62, side, pdx, pdy); c *= c * 0.6 + 0.4; }
            else if (worn < 9.5) c = tile(6, 0.55, side, pdx, pdy);
            else if (worn < 11.5) { c = tile(5, 0.3, side, pdx, pdy); mossy = 0.8; }
            else if (worn < 12.5) { c = tile(9, 0.8, side, pdx, pdy); }
            else if (worn < 13.5) c = tile(7, 0.55, side, pdx, pdy);
            else if (worn < 18.5) {
              // Broad smooth ridges between dark grooves, and thick moss round the foot.
              c = 0.55 + 0.45 * tile(7, 0.4, side, pdx, pdy);
              float across = cos(atan(vRest.x, vRest.z) * 9.0 + 17.0 * noise3(vRest * vec3(1.1, 0.8, 1.1) + 20.0) + 2.0 * noise3(vRest * vec3(1.5, 2.2, 1.5)));
              float split = noise3(vRest * vec3(2.6, 1.3, 2.6) + 7.0);
              // A thin leaning trunk has no room for them near the middle line.
              float room = smoothstep(0.16, 0.42, length(vRest.xz));
              across *= room;
              groove = smoothstep(0.5, 0.86, -across) * smoothstep(0.36, 0.5, split);
              c *= (1.0 - 0.68 * groove) * (0.8 + 0.22 * smoothstep(-0.6, 0.9, across) + 0.26 * smoothstep(-0.55, -0.3, across) * smoothstep(0.15, -0.2, across));
              laid = max(worn - 16.0, 0.0) / 0.44;
              mossy = 0.001;
            }
            else c = tile(8, 0.7, side, pdx, pdy);
            if (mossy > 0.002 || laid > 0.02) {
              float moss = 0.0;
              if (laid <= 0.02) {
                float base = vUp * 0.4 + noise3(q * 1.9) * 0.52;
                // Too little or too much for the small noise to count.
                if (base > 0.31) moss = (base > 0.66 ? 1.0 : smoothstep(0.42, 0.66, base + noise3(q * 5.0) * 0.11)) * mossy;
              }
              // Rocks say themselves where their moss is.
              float plump = 0.5;
              if (laid > 0.02) {
                #ifndef PLAIN
                  if (away < 18.0 && laid > 0.12) plump = mix(plump, cushions(vRest * 4.6 + 2.4 * noise3(vRest * 2.3) + 0.9 * noise3(vRest.zxy * 7.0)), smoothstep(18.0, 11.0, away));
                #endif
                laid += (plump - 0.5) * 0.12 * smoothstep(0.85, 0.6, laid);
                // Only the edge wanders: no holes in the middle of a coat.
                if (laid < 0.85) laid += ((noise3(q * 3.2) - 0.5) * 0.44 + (noise3(q * 9.0) - 0.5) * 0.2 + (noise3(q * vec3(26.0, 9.0, 26.0)) - 0.5) * 0.26) * smoothstep(0.85, 0.55, laid);
                moss = smoothstep(0.43, 0.58, laid);
                c *= 1.0 - 0.4 * smoothstep(0.3, 0.47, laid);

              }
              if (moss > 0.0) {
              // Soft cushions, brighter on top and along a raised lip.
              vec3 soft = (0.62 + 0.38 * tile(8, 0.5, side, pdx, pdy)) * (0.68 + 0.34 * noise3(q * 0.9) + 0.16 * noise3(q * 5.0) + 0.16 * noise3(q.zxy * 3.1 + q.yzx * 1.7)) * (0.85 + 0.3 * max(vUp, 0.0));
              if (laid > 0.02) {
                soft *= 0.84 + 0.32 * smoothstep(0.1, 0.9, plump);
                soft *= 1.0 + 0.16 * smoothstep(0.5, 0.58, laid) * smoothstep(0.78, 0.62, laid);
              }
              // The moss on a rock takes the tone of the face under it, so the planes stay clear.
              if (stony > 0.5 && laid > 0.02) soft *= clamp(dot(diffuseColor.rgb, vec3(0.333)) / 0.13, 0.55, 1.7);
              c = mix(c, mix(vec3(0.042, 0.1, 0.042), vec3(0.055, 0.114, 0.038), noise3(q * 0.8)) / max(diffuseColor.rgb, vec3(0.02)) * soft, moss);
              }
            }
            // Darker where a trunk meets the ground, so it stands in it.
            if (worn > 15.5 && worn < 18.5) c *= 0.55 + 0.45 * smoothstep(-0.15, 0.75, vRest.y);
          #endif
          diffuseColor.rgb *= c;
          // Smooth like a toy: the picture has its own soft light and shade, so no relief.
          worn = 0.0;
        } else {
        #ifdef PLAIN
          if (worn > 9.5) shine = 1.0;
          else if (worn > 0.3) diffuseColor.rgb *= 0.7 + 0.6 * noise3(q * vec3(5.0, 3.0, 5.0));
          worn = 0.0;
        #else
        if (worn > 1.5) {
          // Wood, iron or hair, each with its own pattern.
          float cloud = noise3(q * 9.0);
          if (worn < 3.5) {
            vec3 along = worn < 2.5 ? vec3(3.0, 1.0, 1.0) : vec3(1.0, 1.0, 3.0);
            vec3 g = (worn < 2.5 ? q.yzx : q.xyz) * vec3(24.0, 24.0, 2.0);
            float grain = noise3(g + noise3(q * along * 4.0) * 3.0);
            float crack = smoothstep(0.62, 0.92, ridge(noise3(g * vec3(0.42, 0.42, 0.6) + 7.0)));
            // Sawn ends show rings instead.
            float sawn = worn < 2.5 ? smoothstep(0.215, 0.232, abs(vRest.x)) : 0.0;
            float turns = noise3(vec3(length(vRest.yz - vec2(0.0, 0.62)) * 42.0, cloud * 2.0, 1.0));
            grain = mix(grain, turns, sawn);
            crack *= 1.0 - sawn;
            creases = -crack * 0.004;
            diffuseColor.rgb *= (0.78 + 0.26 * grain + 0.2 * cloud) * (1.0 - 0.4 * crack);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))) * 1.25, 0.35 * cloud);
          } else if (worn < 4.5) {
            float rust = smoothstep(0.42, 0.62, noise3(q * 8.0));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.065, 0.03), rust * 0.45);
          } else if (worn > 9.5) shine = 1.0;
          else {
            vec3 g = q * vec3(30.0, 3.0, 30.0) + noise3(q * 8.0) * 4.0;
            float strand = noise3(g);
            creases = strand * 0.01;
            diffuseColor.rgb *= 0.5 + 0.95 * strand * (0.7 + 0.5 * cloud);
          }
          worn = 1.0 - shine;
        } else if (worn > 0.01) {
          float big = noise3(q * 6.0) * 0.6 + noise3(q * 15.0) * 0.4;
          // Folds with sharp crests, bent by a slower wave.
          vec3 bent = q * vec3(8.0, 5.0, 8.0) + noise3(q * 5.0) * 1.6;
          float fold = ridge(noise3(bent)) * 0.7 + ridge(noise3(bent * 2.3 + 3.0)) * 0.3;
          creases = fold * 0.013;
          float tone = 0.68 + big * 0.42 + fold * 0.2;
          diffuseColor.rgb *= mix(1.0, tone, worn);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.53, 0.46), worn * smoothstep(0.5, 0.78, noise3(q * 5.0 + 9.0)));
        }
        #endif
        }
        #endif
        // Fine relief only shimmers from far away.
        worn *= 1.0 - smoothstep(12.0, 32.0, length(vViewPosition));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (leafy > 0.5) roughnessFactor = 0.62;
        #ifdef LAND
          #ifndef PLAIN
            roughnessFactor = mix(roughnessFactor, 0.16, wet);
          #endif
        #endif`)
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        /float dotNL = saturate\([^;]*directLight\.direction[^;]*;/,
        // Light goes round the edges of leaves and through them.
        `float facing = dot( geometryNormal, directLight.direction );
        float dotNL = mix( saturate( facing ), max( facing * 0.75 + 0.25, -facing * 0.4 ), leafy );`))
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef LAND
          // Water shows the fire and the lamps.
          #ifndef PLAIN
            material.specularColor = mix(material.specularColor, vec3(0.55), wet);
          #endif
        #endif`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= night();
        // Only the lit upper parts of leaves are glossy, not the dark stalks.
        if (leafy > 0.5) reflectedLight.directSpecular *= 0.22 * min(1.0, 9.0 * diffuseColor.g);`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        // Both sides of a leaf are lit alike.
        if (leafy > 0.5) {
          vec3 seen = normalize(vViewPosition);
          normal = normalize(vNormal);
          normal = normalize(normal + seen * max(0.0, 0.2 - dot(normal, seen)));
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifdef LAND
          normal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, bump.y, 0.0)).xyz * 0.55);
          if (wet > 0.0) normal = normalize(mix(normal, viewMatrix[1].xyz, wet));
        #endif
        if (worn > 0.01) {
          vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition);
          vec3 r1 = cross(py, normal), r2 = cross(normal, px);
          float det = dot(px, r1) * faceDirection;
          float h = creases * worn * 1.5;
          vec3 slope = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
          normal = normalize(max(abs(det), 1e-9) * normal + slope);
        }`)
      .replace('#include <opaque_fragment>', `
        #ifdef LAND
          float wetness = wet;
        #else
          const float wetness = 0.0;
        #endif
        float edge = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
        #ifdef LAND
          // Water is no blue paint: what it shows is added below.
          outgoingLight *= mix(vec3(1.0), vec3(0.55, 0.51, 0.48), wet);
        #endif
        outgoingLight += night() * (1.0 - wetness) * rim * edge * mix(0.35 + 0.65 * diffuseColor.rgb, 4.0 * diffuseColor.rgb, leafy) * (0.5 + 0.5 * normalize(normal).y);
        #ifdef USE_FOG
          // The mist glows faintly from every side, so nothing is pure black.
          #ifdef PLAIN
            const vec3 LEAF_FILL = vec3(0.07, 0.1, 0.1);
          #else
            const vec3 LEAF_FILL = vec3(0.09, 0.145, 0.168);
          #endif
          outgoingLight += night() * diffuseColor.rgb * mix(vec3(0.04, 0.055, 0.08) * (1.0 + 1.2 * stony), LEAF_FILL, leafy) * (0.72 + 0.4 * vUp);
          outgoingLight += night() * diffuseColor.rgb * pow(fogColor, vec3(2.2)) * mix(1.5 - 0.9 * vUp, 7.0, leafy);
          vec3 toFire = hearth.xyz - cameraPosition - vFogWay;
          float fireFar = length(toFire);
          if (fireFar < 21.0) {
            float facing = dot(normalize(normal), (viewMatrix * vec4(toFire / fireFar, 0.0)).xyz);
            float glow = hearth.w * smoothstep(18.0, 5.0, fireFar) * smoothstep(2.0, 7.0, fireFar) * mix(0.3, 0.6, leafy);
            #ifdef LAND
              glow *= 0.5 * (1.0 - wet);
            #endif
            outgoingLight += diffuseColor.rgb * vec3(1.0, 0.4, 0.12) * glow * (0.9 * clamp(facing * 0.8 + 0.2, 0.0, 1.0) + 1.6 * edge * smoothstep(-0.2, 0.5, facing));
          }
          #ifdef LAND
            if (wet > 0.0) {
              // Still water: the night sky, and the moon where it stands.
              vec3 eye = normalize(vFogWay);
              vec3 ripple = vec3(noise3(vRest * 7.0) - 0.5, 0.0, noise3(vRest.zyx * 7.0) - 0.5) * 0.12;
              float skin = smoothstep(0.15, 1.0, wet);
              vec3 back = reflect(eye, normalize(vec3(0.0, 1.0, 0.0) + ripple));
              float glance = 0.1 + 0.9 * pow(1.0 - clamp(-eye.y, 0.0, 1.0), 3.0);
              #ifdef PLAIN
                // Without the soft glow of the stronger machines a mirrored moon is a white hole: only a little sky, and the fire.
                const float STREAK = 0.05;
                outgoingLight += skin * (0.25 + glance) * vec3(0.022, 0.03, 0.041);
              #else
              const float STREAK = 0.16;
              float disc = max(dot(back, vec3(${MOON_WAY.toArray().map((v) => v.toFixed(4)).join(', ')})), 0.0);
              // Trees stand in it too, so the sky shows only in torn pieces.
              float gaps = smoothstep(0.4, 0.66, noise3(vec3(vRest.xz * 0.55 + back.xz * 1.6, 40.0)));
              outgoingLight += skin * (0.25 + glance) * (vec3(0.034, 0.043, 0.056) * (0.25 + 1.0 * gaps) + fogColor * (0.25 * pow(disc, 5.0) + 8.0 * pow(disc, 60.0) + 60.0 * pow(disc, 900.0)));
              #endif
              #if NUM_POINT_LIGHTS > 0
                // Every fire and lamp stands in the water as a long broken streak in a faint glow. Wider than the puddle, it would fill it like dough.
                vec3 seen = (viewMatrix * vec4(back, 0.0)).xyz;
                for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
                  vec3 to = pointLights[i].position + vViewPosition;
                  float off = length(to);
                  vec3 miss = seen - to / off;
                  miss -= viewMatrix[1].xyz * dot(miss, viewMatrix[1].xyz) * 0.72;
                  outgoingLight += skin * (0.3 + 0.7 * glance) * pointLights[i].color * vec3(1.0, 0.8, 0.6) * min(STREAK, 8.1 * STREAK / max(pointLights[i].color.r, 0.001)) * (0.05 * exp(-dot(miss, miss) * 26.0) + 1.2 * smoothstep(0.35, 0.8, exp(-dot(miss, miss) * 300.0))) * smoothstep(26.0, 6.0, off);
                }
              #endif
            }
          #endif
        #endif
        #ifdef USE_COLOR_ALPHA
          outgoingLight = mix(outgoingLight, vColor.rgb * 1.7, shine);
        #endif
        #include <opaque_fragment>`);
    LIFT.surface?.(s);
  };
  material.customProgramCacheKey = () => `surface${rest}${land}`;
  return material;
}
