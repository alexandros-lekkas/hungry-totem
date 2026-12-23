/** Fresh water: the streams in the ravine, the waterfall and the pool under it. One mesh, one draw. */
import * as THREE from 'three';
import { FALLS, STREAMS, landHeight } from '../sim/island';
import { Clay } from './clay';
import { STONE } from './patterns';
import { PLAIN } from './surface';

/** What each part of the mesh is. A stream goes from 0 in the middle to -1 at the edge. */
const STREAM = 0;
const FALL = 1;
const POOL = 2;

export class Fresh {
  readonly mesh: THREE.Mesh;

  /** `shared` comes from the sea: time, colours and the picture of foam. */
  constructor(shared: Record<string, THREE.IUniform>) {
    const mat = new THREE.MeshStandardMaterial({ color: '#06161c', roughness: 0.5, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    if (PLAIN) mat.defines = { ...mat.defines, PLAIN: '' };
    mat.customProgramCacheKey = () => 'fresh';
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          // Metres along and across, metres of water (or how far down a fall, 0 to 1), and how fast it drops.
          attribute vec4 flow;
          attribute float part;
          varying vec4 vFlow;
          varying float vPart;
          varying vec2 ground;
          varying vec3 here;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vFlow = flow;
          vPart = part;
          here = (modelMatrix * vec4(position, 1.0)).xyz;
          ground = here.xz;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec4 vFlow;
          varying float vPart;
          varying vec2 ground;
          varying vec3 here;
          uniform vec3 moonWay;
          uniform vec3 moonColor;
          uniform float time;
          uniform float red;
          uniform vec3 sky;
          uniform sampler2D spume;
          float foam, glow;
          vec2 bend;`)
        .replace('#include <color_fragment>', `
          float along = vFlow.x, across = vFlow.y, drop = vFlow.w;
          bool falling = vPart > 0.5 && vPart < 1.5;
          vec4 a, b;
          float amount, body, damp = 0.0;
          if (falling) {
            // Long soft strands, wide ones slow and thin ones fast, breaking up near the foot.
            a = texture2D(spume, vec2(across * 0.17 + 0.2, (along - time * 4.6) * 0.028));
            b = texture2D(spume, vec2(across * 0.42, (along - time * 6.4) * 0.05));
            float edge = 1.0 - smoothstep(0.5, 0.95, abs(vFlow.w) + (a.g - 0.5) * 0.9 + (b.r - 0.5) * 0.25);
            amount = 0.54 + 0.16 * smoothstep(0.4, 1.0, vFlow.z) + 0.08 * smoothstep(0.12, 0.0, vFlow.z);
            foam = smoothstep(1.0 - amount, 1.25 - amount, a.r * 0.45 + b.r * 0.25 + a.g * 0.3) * edge;
            // The foot dissolves into round spray.
            vec4 spray = texture2D(spume, vec2(across * 0.5, (along - time * 3.0) * 0.3));
            foam = max(foam, 0.95 * edge * smoothstep(0.78, 1.0, vFlow.z + (spray.r - 0.5) * 0.3));
            // Solid where it comes over the lip, or the sky would show through above the rock.
            body = mix(0.98, 0.72, smoothstep(0.1, 0.5, vFlow.z)) * edge;
            // The sheets in front come out of the one behind, or their upper ends would be a collar round the lip.
            // That one comes out of the stream.
            float born = vPart > 0.9 ? smoothstep(0.0, 0.7, along + (a.g - 0.5) * 0.4) : smoothstep(0.02, 0.2, vFlow.z - 0.15 * a.g);
            foam *= born;
            body *= born;
            glow = born;
          } else if (vPart > 1.5) {
            // Foam that boils where it lands and is pushed out in broken rings.
            a = texture2D(spume, ground * 0.21 + time * 0.01);
            b = texture2D(spume, ground * 0.52 - time * 0.015);
            float beat = 0.5 + 0.5 * sin((along + (b.g - 0.5) * 0.8 - time * 1.1) * 3.4);
            float ragged = along + (a.g - 0.5) * 3.0 + (b.g - 0.5) * 2.0;
            amount = smoothstep(4.4, 0.5, ragged) * (0.5 + 0.5 * mix(beat, 1.0, smoothstep(1.9, 0.9, ragged)));
            float line = 1.02 - amount * 1.05;
            // Two soft tones, or it is cut out of paper.
            float lump = a.r * 0.6 + b.r * 0.4;
            foam = (0.5 * smoothstep(line - 0.04, line + 0.12, lump) + 0.42 * smoothstep(line + 0.14, line + 0.34, lump)) * smoothstep(0.02, 0.3, amount) * smoothstep(0.0, 0.07, vFlow.z);
            body = smoothstep(-0.03, 0.1, vFlow.z) * smoothstep(1.0, 0.75, vFlow.w) * 0.8;
            glow = amount;
          } else {
            // Clear dark water with moonlight on it, and foam only where it drops or meets the bank.
            a = texture2D(spume, vec2(across, along - time * 1.5) * vec2(0.42, 0.26));
            b = texture2D(spume, vec2(across, along - time * 1.5) * vec2(1.05, 0.6) + 0.3);
            float rand = -vPart + (texture2D(spume, vec2(across, along) * 0.13 + 0.5).g - 0.5) * 0.7;
            float side = smoothstep(0.9, 0.84, rand);
            // Along the banks only here and there.
            float hem = max(smoothstep(0.62, 0.88, rand), smoothstep(0.12, 0.03, vFlow.z)) * smoothstep(0.4, 0.62, texture2D(spume, vec2(sign(across) * 0.3, along * 0.06)).g);
            amount = clamp(0.74 * smoothstep(0.22, 0.75, drop) + 0.58 * hem, 0.0, 0.92);
            float line = 1.03 - amount * 1.08;
            foam = 0.92 * smoothstep(line, line + 0.09, a.r * 0.6 + b.r * 0.4) * smoothstep(0.03, 0.3, amount);
            foam *= side * (0.72 + 0.28 * smoothstep(line + 0.25, line + 0.32, a.r * 0.6 + b.r * 0.4));
            // Soft streaks that the water draws out along its way.
            // They wind from side to side, and come in groups.
            // They part round the stones of build().
            float cell = floor(along / 3.2);
            vec2 stone = vec2(across - (fract(cell * 0.75488 + 0.4) - 0.5) * 1.5, along - (cell + 0.25 + 0.3 * fract(cell * 0.61803 + 0.2)) * 3.2);
            float big1 = 0.2 + 0.22* fract(cell * 0.38197), out1 = length(stone) - big1;
            float wind = across - stone.x * exp(-dot(stone, stone) * 1.6) * 0.8 + (texture2D(spume, vec2(across * 0.04, (along - time * 0.4) * 0.05)).g - 0.5) * 2.2;
            float drawn = texture2D(spume, vec2(wind * 0.8, (along - time * 1.5) * 0.045)).r;
            foam = max(foam, smoothstep(0.84, 0.95, drawn) * smoothstep(0.4, 0.6, texture2D(spume, vec2(across * 0.12, (along - time * 1.5) * 0.04 + 0.4)).g + 0.5 * smoothstep(0.1, 0.4, drop)) * smoothstep(0.95, 0.55, rand) * (0.26 + 0.5 * smoothstep(0.08, 0.5, drop)));
            // A clear edge with a thin broken white lip, and the bed showing through where it is shallow.
            float rim1 = min(vFlow.z * 10.0, (0.9 - rand) * 7.0);
            if (cell > 0.5) {
              // Foam where the water runs up against a stone, and two lines that trail behind it.
              float ragged1 = (b.g - 0.5) * 0.16;
              foam = max(foam, 0.6 * smoothstep(0.16, 0.04, out1 + ragged1 * 1.6 + 0.12 * smoothstep(-0.1, 0.3, stone.y)));
              float tail = abs(abs(stone.x) - big1 * 0.85 - stone.y * 0.13) + ragged1 * 0.6;
              foam = max(foam, 0.55 * smoothstep(0.075, 0.02, tail) * smoothstep(0.0, 0.15, stone.y) * smoothstep(1.3, 0.3, stone.y));
            }
            foam = max(foam, 0.36 * smoothstep(0.0, 0.12, rim1) * smoothstep(0.55, 0.2, rim1) * smoothstep(0.42, 0.56, a.g + b.r * 0.2));
            // Not clear right round a stone, or its foot would show as a pedestal.
            body = smoothstep(0.0, 0.2, rim1) * max(mix(0.42, 0.88, smoothstep(0.08, 0.6, vFlow.z)), cell > 0.5 ? 0.97 * smoothstep(0.3, 0.12, out1) : 0.0);
            damp = smoothstep(-0.2, -0.02, vFlow.z) * 0.55 * smoothstep(1.0, 0.8, -vPart);
            glow = 0.2 + smoothstep(0.2, 0.7, drop);
            // Ripples that run with the water, longer than they are wide.
            a = texture2D(spume, vec2(across, along - time * 1.3) * vec2(0.36, 0.09));
            b = texture2D(spume, vec2(across, along - time * 1.7) * vec2(0.62, 0.2) + 0.6);
            // It comes out of the pool, not out of a straight line.
            float begun = smoothstep(0.0, 2.2, along + (a.g - 0.5) * 2.0);
            foam *= begun;
            body *= begun;
            damp *= begun;
          }
          bend = ((a.ba - 0.5) * 0.42 + (b.ba - 0.5) * 0.2) * smoothstep(0.0, 0.4, body);
          foam *= vPart < 0.5 ? smoothstep(0.0, 0.02, vFlow.z) : 1.0;
          diffuseColor.a = max(max(foam, body), damp);
          if (diffuseColor.a < 0.01) discard;
          vec3 teal = mix(vec3(0.012, 0.1, 0.105), vec3(0.03, 0.008, 0.01), red);
          diffuseColor.rgb = mix(mix(diffuseColor.rgb, teal, 0.9 * smoothstep(0.0, 0.3, body)) + teal * (falling ? 1.6 : 0.9 * smoothstep(0.12, 0.45, vFlow.z)), vec3(0.72, 0.82, 0.86), foam);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.95;')
        .replace('#include <normal_fragment_maps>', `
          normal = normalize(normal + (viewMatrix * vec4(bend.x, 0.0, bend.y, 0.0)).xyz * (1.0 - 0.5 * foam));`)
        .replace('#include <opaque_fragment>', `
          float rim = falling ? pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 4.0) * smoothstep(0.02, 0.2, vFlow.z) : 0.0;
          outgoingLight = mix(outgoingLight, sky, rim * 0.6 * (1.0 - foam) * (falling ? 1.0 : 0.0));
          // Moonlight in clean strokes, as on the sea.
          if (vPart < 0.5 || vPart > 1.5) {
            vec3 look = normalize(cameraPosition - here), way = moonWay + look;
            // The sky lies in every ripple that leans away.
            float tip = 1.0 - clamp(dot(look, normalize(vec3(-bend.x * 1.5, 1.0, -bend.y * 1.5))), 0.0, 1.0);
            float shine = 0.05 + 0.5 * tip * tip * tip + 0.3 * smoothstep(0.5, 0.6, tip);
            outgoingLight = mix(outgoingLight, sky * 1.25, shine * (1.0 - foam) * smoothstep(0.1, 0.5, body));
            vec2 need = -way.xz / max(way.y, 0.01);
            float steep = length(need) + 1e-4;
            vec2 to = need / steep, tilt = bend * 1.1;
            float up = steep - dot(tilt, to), beside = tilt.x * to.y - tilt.y * to.x;
            up *= up > 0.0 ? 0.9 : 0.4;
            float lit = exp(-(up * up + beside * beside * 0.55) * 60.0);
            outgoingLight += moonColor * (smoothstep(0.3, 0.55, lit) * 0.22 + smoothstep(0.65, 0.9, lit) * 0.4 + 0.05 * exp(-steep * steep * 9.0)) * (1.0 - foam) * smoothstep(0.1, 0.5, body);
            diffuseColor.a = max(diffuseColor.a, 0.9 * smoothstep(0.3, 0.55, lit) * smoothstep(0.1, 0.5, body));
          }
          // The stream and the pool are blue against the brown of their banks, or they would be a road.
          if (vPart < 0.5 || vPart > 1.5) outgoingLight += mix(vec3(0.0, 0.017, 0.024), vec3(0.014, 0.002, 0.003), red) * (0.25 + 1.5 * smoothstep(0.4, 0.68, b.g * 0.6 + a.g * 0.4)) * smoothstep(0.05, 0.6, body) * (1.0 - foam);
          // White water catches what light there is, so it reads in the dark.
          outgoingLight += mix(vec3(0.035, 0.07, 0.085), vec3(0.06, 0.018, 0.018), red) * glow * (0.25 + 0.75 * foam) * smoothstep(0.0, 0.4, max(body, foam));
          #include <opaque_fragment>`);
    };
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.renderOrder = 1;
  }

  build(): void {
    this.mesh.geometry.dispose();
    const pos: number[] = [];
    const flow: number[] = [];
    const part: number[] = [];
    const index: number[] = [];
    /** Joins the last two rows of points. */
    const join = (row: number) => {
      const from = pos.length / 3 - row * 2;
      for (let i = 0; i < row - 1; i++) index.push(from + i, from + i + 1, from + row + i, from + i + 1, from + row + i + 1, from + row + i);
    };
    const across = PLAIN ? 7 : 13;
    const stones = new Clay(41);
    for (const points of STREAMS) {
      // Three steps between points, so the edge follows the bank.
      const line = points.flatMap((p, i) => {
        const q = points[i + 1];
        return q ? [0, 1, 2].map((k) => ({ x: p.x + ((q.x - p.x) * k) / 3, z: p.z + ((q.z - p.z) * k) / 3, y: p.y + ((q.y - p.y) * k) / 3, w: p.w + ((q.w - p.w) * k) / 3 })) : [p];
      });
      let far = 0;
      line.forEach((p, i) => {
        const [a, b] = [line[Math.max(0, i - 3)], line[Math.min(line.length - 1, i + 3)]];
        const long = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const [dx, dz] = [(b.x - a.x) / long, (b.z - a.z) / long];
        const step = i ? Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z) : 0;
        far += step;
        // Low wet stones. The shader finds them again by the same sum.
        const cell = Math.floor(far / 3.2), at = (cell + 0.25 + 0.3 * ((cell * 0.61803 + 0.2) % 1)) * 3.2;
        if (cell > 0 && at <= far && at > far - step) {
          const side = ((cell * 0.75488 + 0.4) % 1 - 0.5) * 1.5, r = 0.2 + 0.22 *((cell * 0.38197) % 1), back = far - at;
          const [x, z] = [p.x - dz * side - dx * back, p.z + dx * side - dz * back];
          if (landHeight(x, z) < p.y - 0.09) stones.blob([x, p.y - 0.12, z], [r * 1.05, r * 0.5, r * 1.3], { color: '#4a5054', pattern: STONE, lump: 0.13, fine: PLAIN ? 8 : 14, turn: [0, cell * 1.7, 0] });
        }
        for (let k = 0; k < across; k++) {
          // Wider than the water, so it always reaches the banks.
          const side = (k / (across - 1) - 0.5) * (p.w * 1.3 + 0.8);
          const [x, z] = [p.x - dz * side, p.z + dx * side];
          // Past the edge it lies on the bank, as wet ground.
          const [y, bank] = [p.y - 0.07, landHeight(x, z)];
          pos.push(x, Math.max(y, Math.min(bank + 0.03, y + 0.3)), z);
          flow.push(far, side, y - bank, Math.max(0, a.y - b.y) / long);
          part.push(STREAM - Math.abs(k / (across - 1) - 0.5) * 2);
        }
        if (i) join(across);
      });
    }
    for (const f of FALLS) {
      const [s, c] = [Math.sin(f.yaw), Math.cos(f.yaw)];
      const high = f.y1 - f.y0;
      const rows = PLAIN ? 10 : 20;
      // Two rows on the rock, whose edge is 1.4 m back, then down as water falls: at once, and ever steeper. Most rows lie at the lip.
      const path = Array.from({ length: rows + 1 }, (_, r) => {
        const fallen = Math.max(0, (r - 1) / (rows - 1)) ** 1.7;
        const y = f.y1 + 0.05 - high * fallen;
        return { fallen, y, ahead: r ? -1.5 + Math.sqrt(high * fallen) * 0.85 : -2.3, long: 0 };
      });
      path.forEach((p, r) => r && (p.long = path[r - 1].long + Math.hypot(p.ahead - path[r - 1].ahead, p.y - path[r - 1].y)));
      // The edge of the rock is jagged. Go out as far as it takes to fall clear of it.
      let clear = 0;
      const push = (fallen: number) => clear * Math.min(1, fallen * 18);
      for (const p of path) for (let k = -2; k <= 2; k++) {
        const side = (k / 6) * f.w;
        while (clear < 1.5 && p.fallen > 0.035 &&p.fallen < 0.8 && landHeight(f.x + s * (p.ahead + push(p.fallen)) + c * side, f.z + c * (p.ahead + push(p.fallen)) - s * side) > p.y - 0.15) clear += 0.1;
      }
      const foot = path[rows].ahead + clear;
      const lip: number[] = [];
      // Three sheets, the front ones narrower, so the strands slide over each other.
      for (const [out, wide, shift] of [[0, 1.25, 0], [0.24, 0.8, 3.3], [0.42, 0.42, 7.1]]) for (let r = 0; r <= rows; r++) {
        const { fallen, ahead: way, y, long } = path[r];
        for (let k = 0; k < across; k++) {
          const u = (k / (across - 1)) * 2 - 1;
          const side = u * f.w * 0.5 * wide * (1 + 0.4 * fallen);
          const ahead = way + push(fallen) +(out + (1 - u * u) * 0.22) * Math.min(1, fallen * 3);
          const [x, z] = [f.x + s * ahead + c * side, f.z + c * ahead - s * side];
          // At the lip it lies on the rock and follows its jagged edge, or that would stick through it as teeth.
          const [rock, free] = [Math.min(landHeight(x, z) + 0.11, f.y1 + 0.2), y - (u * u * 0.22 + out * 0.35) * (1 - fallen)];
          if (r < 2) lip[k] = Math.max(rock, f.y1 - 0.4);
          pos.push(x, r < 2 ? lip[k] : fallen < 0.12 ? Math.max(rock, Math.min(free, lip[k])) : free, z);
          flow.push(long + shift, side + shift, fallen, Math.abs(u));
          part.push(out ? FALL - 0.3 : FALL);
        }
        if (r > (out ? 2 : 0)) join(across);
      }
      const [px, pz] = [f.x + s * foot, f.z + c * foot];
      const around = PLAIN ? 14 : 24;
      for (let r = 0; r <= 5; r++) {
        for (let k = 0; k <= around; k++) {
          const a = (k / around) * Math.PI * 2;
          const reach = 0.15 + (r / 5) * 4.6;
          const [x, z] = [px + Math.sin(a) * reach, pz + Math.cos(a) * reach];
          // Where the bottom comes up it lies on it as a thin film, so nothing cuts it off in a straight line.
          const bed = landHeight(x, z);
          pos.push(x, Math.max(f.y0 + 0.035, Math.min(bed + 0.05, f.y0 + 0.35)), z);
          // Whole pictures around the ring, so it closes.
          flow.push(reach, (k / around) * 12.5, Math.max(f.y0 - bed, 0.07 - Math.max(0, bed - f.y0) * 1.1), r / 5);
          part.push(POOL);
        }
        if (r) join(around + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 4));
    g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
    g.setIndex(index);
    g.computeVertexNormals();
    this.mesh.geometry = g;
    for (const old of [...this.mesh.children] as THREE.Mesh[]) (this.mesh.remove(old), old.geometry.dispose());
    if (stones.cuts[1] > 0) this.mesh.add(stones.mesh());
    this.mesh.visible = pos.length > 0;
  }
}
