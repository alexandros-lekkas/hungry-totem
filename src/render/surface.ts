/** How surfaces look up close. */
import * as THREE from 'three';
import { PLAIN } from './quality';
import { CHEAP, GRAINS } from './thrift';
import { TILE_UNIFORMS } from './tiles';

/** Seconds, for everything that moves in the wind. */
export const WIND = { value: 0 };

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
  if (CHEAP) material.defines = { ...material.defines, CHEAP: '' };
  material.onBeforeCompile = (s) => {
    s.uniforms.rim = { value: new THREE.Color(color).multiplyScalar(strength) };
    Object.assign(s.uniforms, TILE_UNIFORMS, GRAINS, { wind: WIND });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        varying vec3 vRest;
        varying float vUp;
        varying vec3 vSide;
        varying float vOdd;
        uniform float wind;
        #ifdef LAND
          attribute vec3 soil;
          varying vec3 vSoil;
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
        // A number of its own for each plant and rock, so no two have the same moss.
        vOdd = 0.0;
        #ifdef USE_INSTANCING
          vOdd = fract((instanceMatrix[3].x + instanceMatrix[3].z) * 0.37) * 23.0;
        #endif
        #ifdef LAND
          vSoil = soil;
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
              // Grass and small plants right before your eyes make way.
              float off = length(root.xz - cameraPosition.xz);
              if (position.y < 0.55 && dot(position.xz, position.xz) < 0.4) transformed *= smoothstep(0.35, 1.1, off);
              else if (position.y < 2.3 && dot(position.xz, position.xz) < 2.6) transformed *= smoothstep(0.35, 0.95, off);
            #endif
            float when = wind - (root.x * 0.7 + root.z * 0.4) * 0.35;
            float gust = 0.55 + 0.45 * sin(when * 0.37) * sin(when * 0.23 + 1.0);
            float slow = sin(when * 1.15 + position.y * 0.25), quick = sin(when * 2.9 + position.x * 2.3 + position.z * 1.9);
            transformed += loose * gust * vec3(slow * 0.17 + quick * 0.05, quick * 0.045 - abs(slow) * 0.03, slow * 0.09 - quick * 0.05);
          }
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 rim;
        varying vec3 vRest;
        varying float vUp;
        varying vec3 vSide;
        varying float vOdd;
        #ifdef LAND
          varying vec3 vSoil;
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
        float leafy = 0.0;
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
        float cut(vec3 p, float thin) { return 1.0 - smoothstep(thin * 0.45, thin, abs(noise3(p) - 0.5)); }
        #ifdef LAND
          vec2 hash2(vec2 p) { vec3 a = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
          // Fallen leaves: how much, and which.
          vec2 litter(vec2 p, float some) {
            vec2 cell = floor(p), f = fract(p);
            vec2 h = hash2(cell + 13.0), k = hash2(cell + 57.0);
            if (k.x > some) return vec2(0.0);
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
              vec2 h = hash2(cell + c), k = hash2(cell + c + 71.0);
              if (k.x > some) continue;
              vec2 d = f - c - 0.25 - 0.5 * h;
              float a = k.y * 6.28, r = 0.09 + 0.36 * h.x * h.y + 0.05 * k.y;
              d = vec2(d.x * cos(a) - d.y * sin(a), (d.x * sin(a) + d.y * cos(a)) * 1.35);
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
        if (worn > 13.9 && worn < 15.0) {
          leafy = 1.0;
          diffuseColor.rgb *= 0.86 + 0.28 * noise3(vRest * 1.7);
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
            float ragged = vSoil.x + (noise3(vRest * 1.1) - 0.5) * 0.45 + (noise3(vRest * 3.7) - 0.5) * 0.16;
            float path = smoothstep(0.3, 0.52, ragged);
            float road = path * smoothstep(0.35, 0.8, (worn - 8.0) / 0.4 + (noise3(vRest * 0.9 + 4.0) - 0.5) * 0.5);
            float rest1 = (1.0 - path) / max(1.0 - vSoil.x, 0.02);
            vec2 other = min(vSoil.yz * rest1, vec2(1.0 - path));
            float grassy = max(0.0, 1.0 - path - other.x - other.y);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.105, 0.094, 0.058), vec3(0.2, 0.172, 0.112), road), path) * (1.0 - 1.1 * path * (1.0 - path));
            c = vec3(0.0);
            if (grassy > 0.02) c += grassy * tile(1, 0.42, flatly, pdx, pdy) * (0.45 + 0.55 * tile(1, 0.09, flatly, pdx, pdy));
            if (path > 0.02) c += path * tile(0, 0.36, flatly, pdx, pdy) * (0.5 + 0.5 * tile(0, 0.083, flatly, pdx, pdy));
            #ifndef PLAIN
              if (path > 0.5 && away < 34.0) {
                float some = smoothstep(34.0, 24.0, away) * 0.95 * smoothstep(0.56, 0.68, noise3(vec3(vRest.xz * 0.6, 4.0)) + 0.06 * road);
                vec2 flat1 = stones(vRest.xz * 1.7, some);
                flat1.x *= smoothstep(0.6, 0.95, path);
                bump *= flat1.x;
                c *= 1.0 - 0.32 * seat * path;
                c = mix(c, vec3(1.05, 1.08, 1.12) * flat1.y, flat1.x * 0.8);
              }
            #endif
            // Damp and mossy patches, so no wide stretch is one tone.
            float patchy = noise3(vec3(vRest.xz * 0.23, 9.0)) * 0.75 + noise3(vec3(vRest.xz * 0.8, 2.0)) * 0.25;
            float soft = path * smoothstep(0.48, 0.56, patchy + 0.06 * (noise3(vRest * 4.0) - 0.5));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.1, 0.03), soft * 0.8 * (1.0 - road));
            c *= 1.0 - 0.5 * (path + grassy) * smoothstep(0.46, 0.3, patchy);
            #ifndef PLAIN
              if (away < 26.0) {
              float many = 0.1 + 0.8 * smoothstep(0.46, 0.66, noise3(vec3(vRest.xz * 0.3, 17.0)));
              many *= (1.0 - 0.75 * road) * smoothstep(26.0, 17.0, away);
              vec2 fallen = litter(vRest.xz * 2.6, many) * vec2((path + grassy), 1.0);
              vec2 more = litter(vRest.zx * 3.7 + 5.0, many) * vec2((path + grassy), 1.0);
              if (more.x > fallen.x) fallen = more;
              diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.19, 0.105, 0.04), vec3(0.11, 0.13, 0.04), fallen.y), fallen.x);
              c = mix(c, vec3(1.0), fallen.x * 0.8);
              }
            #endif
            if (other.x > 0.02) c += other.x * tile(2, 0.3, flatly, pdx, pdy) * (0.5 + 0.5 * tile(2, 0.07, flatly, pdx, pdy));
            if (other.y > 0.02) c += other.y * tile(3, 0.22, side, pdx, pdy);
          #else
            float mossy = 0.0, laid = 0.0, groove = 0.0;
            if (worn < 6.5) { c = 0.6 + 0.4 * tile(4, 0.5, side, pdx, pdy); mossy = 1.0; stony = 1.0; laid = max(worn - 6.0, 0.0) / 0.44;
              // A few cracks.
              if (laid > 0.02) {
                // Two long crooked splits right across.
                float bend = 0.9 * noise3(vRest * 1.4) + 0.16 * noise3(vRest * 6.0);
                float far1 = abs(dot(vRest, vec3(0.82, 0.3, 0.49)) + bend - 0.8), far2 = abs(dot(vRest, vec3(-0.45, 0.42, 0.79)) + bend - 1.1);
                far1 = min(far1, far2);
                groove = 1.0 - smoothstep(0.012, 0.035, far1);
                // A dark crack with a pale rubbed edge beside it.
                c *= (1.0 - 0.62 * groove) * (1.0 + 0.25 * smoothstep(0.03, 0.045, far1) * smoothstep(0.09, 0.045, far1));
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
            if (mossy > 0.0) {
              float moss = smoothstep(0.42, 0.66, vUp * 0.4 + noise3(q * 1.9) * 0.52 + noise3(q * 5.0) * 0.11) * mossy;
              // Rocks say themselves where their moss is.
              float plump = 0.5;
              if (laid > 0.02) {
                #ifndef PLAIN
                  if (away < 18.0 && laid > 0.12) plump = mix(plump, cushions(vRest * 4.6 + 2.4 * noise3(vRest * 2.3) + 0.9 * noise3(vRest.zxy * 7.0)), smoothstep(18.0, 11.0, away));
                #endif
                laid += (plump - 0.5) * 0.3 * smoothstep(0.85, 0.6, laid);
                // Only the edge wanders: no holes in the middle of a coat.
                laid += ((noise3(q * 3.2) - 0.5) * 0.44 + (noise3(q * 9.0) - 0.5) * 0.2) * smoothstep(0.8, 0.55, laid);
                moss = smoothstep(0.46, 0.51, laid);
                c *= 1.0 - 0.4 * smoothstep(0.3, 0.47, laid);

              }
              // Soft cushions, brighter on top and along a raised lip.
              vec3 soft = (0.62 + 0.38 * tile(8, 0.5, side, pdx, pdy)) * (0.68 + 0.34 * noise3(q * 0.9) + 0.16 * noise3(q * 5.0) + 0.16 * noise3(q.zxy * 3.1 + q.yzx * 1.7)) * (0.85 + 0.3 * max(vUp, 0.0));
              if (laid > 0.02) {
                soft *= 0.84 + 0.32 * smoothstep(0.1, 0.9, plump);
                soft *= 1.0 + 0.3 * smoothstep(0.47, 0.52, laid) * smoothstep(0.66, 0.54, laid);
              }
              // The moss on a rock takes the tone of the face under it, so the planes stay clear.
              if (stony > 0.5 && laid > 0.02) soft *= clamp(dot(diffuseColor.rgb, vec3(0.333)) / 0.13, 0.55, 1.7);
              // Darker where a trunk meets the ground, so it stands in it.
              if (worn > 15.5) { float foot = 0.55 + 0.45 * smoothstep(-0.15, 0.75, vRest.y); soft *= foot; c *= foot; }
              c = mix(c, mix(vec3(0.042, 0.1, 0.042), vec3(0.055, 0.114, 0.038), noise3(q * 0.8)) / max(diffuseColor.rgb, vec3(0.02)) * soft, moss);
            }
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
        // Fine relief only shimmers from far away.
        worn *= 1.0 - smoothstep(12.0, 32.0, length(vViewPosition));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (leafy > 0.5) roughnessFactor = 0.62;`)
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        /float dotNL = saturate\([^;]*directLight\.direction[^;]*;/,
        // Light goes round the edges of leaves and through them.
        `float facing = dot( geometryNormal, directLight.direction );
        float dotNL = mix( saturate( facing ), max( facing * 0.75 + 0.25, -facing * 0.4 ), leafy );`))
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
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
        float edge = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
        outgoingLight += rim * edge * mix(0.35 + 0.65 * diffuseColor.rgb, 4.0 * diffuseColor.rgb, leafy) * (0.5 + 0.5 * normalize(normal).y);
        #ifdef USE_FOG
          // The mist glows faintly from every side, so nothing is pure black.
          #ifdef PLAIN
            const vec3 LEAF_FILL = vec3(0.07, 0.1, 0.1);
          #else
            const vec3 LEAF_FILL = vec3(0.11, 0.18, 0.2);
          #endif
          outgoingLight += diffuseColor.rgb * mix(vec3(0.04, 0.055, 0.08) * (1.0 + 1.2 * stony), LEAF_FILL, leafy) * (0.72 + 0.4 * vUp);
          outgoingLight += diffuseColor.rgb * pow(fogColor, vec3(2.2)) * mix(1.3 - 0.9 * vUp, 9.0, leafy);
        #endif
        #ifdef USE_COLOR_ALPHA
          outgoingLight = mix(outgoingLight, vColor.rgb * 1.7, shine);
        #endif
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `surface${rest}${land}`;
  return material;
}
