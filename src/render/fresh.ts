/** Fresh water: the streams in the ravine, the waterfall and the pool under it. One mesh, one draw. */
import * as THREE from 'three';
import { FALLS, STREAMS, landHeight } from '../sim/island';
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
            body = 0.72 * edge;
            glow = 1.0;
          } else if (vPart > 1.5) {
            // Foam that boils where it lands and is pushed out in broken rings.
            a = texture2D(spume, ground * 0.21 + time * 0.01);
            b = texture2D(spume, ground * 0.52 - time * 0.015);
            float beat = 0.5 + 0.5 * sin((along + (b.g - 0.5) * 0.8 - time * 1.1) * 3.4);
            amount = smoothstep(4.4, 0.5, along + (a.g - 0.5)) * (0.5 + 0.5 * mix(beat, 1.0, smoothstep(1.9, 0.9, along)));
            float line = 1.02 - amount * 1.05;
            foam = 0.92 * smoothstep(line, line + 0.09, a.r * 0.6 + b.r * 0.4) * smoothstep(0.02, 0.2, amount) * smoothstep(0.0, 0.06, vFlow.z);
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
            float drawn = texture2D(spume, vec2(across * 0.62 + (a.g - 0.5) * 0.12, (along - time * 1.5) * 0.085)).r;
            foam = max(foam, smoothstep(0.66, 0.98, drawn) * smoothstep(0.95, 0.55, rand) * (0.3 + 0.45 * smoothstep(0.08, 0.5, drop)));
            body = smoothstep(0.0, 0.1, vFlow.z) * mix(0.55, 0.9, smoothstep(0.1, 0.5, vFlow.z)) * side;
            damp = smoothstep(-0.2, -0.02, vFlow.z) * 0.55 * smoothstep(1.0, 0.8, -vPart);
            glow = 0.2 + smoothstep(0.2, 0.7, drop);
            // Ripples that run with the water, longer than they are wide.
            a = texture2D(spume, vec2(across, along - time * 1.3) * vec2(0.34, 0.2));
            b = texture2D(spume, vec2(across, along - time * 1.7) * vec2(0.62, 0.42) + 0.6);
          }
          bend = ((a.ba - 0.5) * 0.42 + (b.ba - 0.5) * 0.2) * smoothstep(0.0, 0.4, body);
          foam *= vPart < 0.5 ? smoothstep(0.0, 0.05, vFlow.z) : 1.0;
          diffuseColor.a = max(max(foam, body), damp);
          if (diffuseColor.a < 0.01) discard;
          vec3 teal = mix(vec3(0.012, 0.1, 0.105), vec3(0.03, 0.008, 0.01), red);
          diffuseColor.rgb = mix(mix(diffuseColor.rgb, teal, 0.9 * smoothstep(0.0, 0.3, body)) + (falling ? teal * 1.6 : vec3(0.0)), vec3(0.72, 0.82, 0.86), foam);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.95;')
        .replace('#include <normal_fragment_maps>', `
          normal = normalize(normal + (viewMatrix * vec4(bend.x, 0.0, bend.y, 0.0)).xyz * (1.0 - 0.5 * foam));`)
        .replace('#include <opaque_fragment>', `
          float rim = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 4.0);
          outgoingLight = mix(outgoingLight, sky, rim * 0.6 * (1.0 - foam) * (falling ? 1.0 : 0.0));
          // Moonlight in clean strokes, as on the sea.
          if (vPart < 0.5 || vPart > 1.5) {
            vec3 look = normalize(cameraPosition - here), way = moonWay + look;
            // The sky lies in every ripple that leans away.
            float tip = 1.0 - clamp(dot(look, normalize(vec3(-bend.x * 1.5, 1.0, -bend.y * 1.5))), 0.0, 1.0);
            float shine = 0.05 + 0.5 * tip * tip * tip + 0.22 * smoothstep(0.5, 0.62, tip);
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
        if (i) far += Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z);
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
      // Two sheets, the front one narrower, so the strands slide over each other.
      for (const [out, wide, shift] of [[0, 1.25, 0], [0.24, 0.8, 3.3], [0.42, 0.42, 7.1]]) for (let r = 0; r <= rows; r++) {
        // Most rows lie at the lip, which is round.
        const t = (r / rows) ** 1.7;
        // Over the lip, then down in a curve.
        const over = Math.sin((Math.min(1, t / 0.15) * Math.PI) / 2);
        const down = Math.max(0, (t - 0.1) / 0.9);
        const fallen = down ** 1.25;
        for (let k = 0; k < across; k++) {
          const u = (k / (across - 1)) * 2 - 1;
          const side = u * f.w * 0.5 * wide * (1 + 0.4 * fallen);
          // Well clear of the edge of the rock, which is jagged.
          const ahead = -1.5 + over * 2.15 + (Math.sqrt(fallen + 0.01) - 0.1) * 0.95 + (out + (1 - u * u) * 0.22) * Math.min(1, fallen * 3);
          pos.push(f.x + s * ahead + c * side, f.y1 + 0.05 + (over * 0.2 - u * u * 0.22 - out * 0.35) * (1 - fallen) - high * fallen, f.z + c * ahead - s * side);
          flow.push(t * (high + 1.5) + shift, side + shift, fallen, Math.abs(u));
          part.push(FALL);
        }
        if (r) join(across);
      }
      const [px, pz] = [f.x + s * 1.7, f.z + c * 1.7];
      const around = PLAIN ? 14 : 24;
      for (let r = 0; r <= 5; r++) {
        for (let k = 0; k <= around; k++) {
          const a = (k / around) * Math.PI * 2;
          const reach = 0.15 + (r / 5) * 4.6;
          const [x, z] = [px + Math.sin(a) * reach, pz + Math.cos(a) * reach];
          pos.push(x, f.y0 + 0.035, z);
          // Whole pictures around the ring, so it closes.
          flow.push(reach, (k / around) * 12.5, f.y0 - landHeight(x, z), r / 5);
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
    this.mesh.visible = pos.length > 0;
  }
}
