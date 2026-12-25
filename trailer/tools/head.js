/** A finer stone head for the camera. In the page, after the match stands: dress(). Only what it is made of changes: same joints, same size, same names. No teeth, as in the game. */
const HERE = import.meta.url.replace(/[^/]*$/, '');      // not `new URL('.', ...)`: Vite rewrites that and loses the last slash
const KINDS = { Float32Array, Uint32Array, Uint16Array, Uint8Array };
async function read(name) {
  const r = await fetch(`${HERE}${name}.bin`);
  if (!r.ok) throw new Error(`${name}.bin ${r.status}`);
  const all = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), long = new DataView(all).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(all, 4, long)));
  return Object.fromEntries(Object.entries(head).map(([part, lists]) => [part, Object.fromEntries(Object.entries(lists).map(([n, [kind, at, count]]) => [n, new KINDS[kind](all, 4 + long + at, count)]))]));
}
function shape(m, G, A) {
  const g = new G();
  for (const [n, wide] of [['position', 3], ['normal', 3], ['color', 4], ['uv', 2], ['skinIndex', 4], ['skinWeight', 4]]) if (m[n]) g.setAttribute(n, new A(m[n], wide));
  // Threads seen from both sides have no side of their own: they take the light as the body behind them does.
  const p = m.position, n = m.normal;
  for (let i = 0; i < n.length; i += 3) if (Math.hypot(n[i], n[i + 1], n[i + 2]) < 0.5) { const l = Math.hypot(p[i], p[i + 2]) || 1; n[i] = (p[i] / l) * 0.95; n[i + 1] = 0.31; n[i + 2] = (p[i + 2] / l) * 0.95; }
  g.setIndex(new A(m.index, 1)); g.userData.keep = true; g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}
const swap = (s, from, to) => { if (!s.includes(from)) throw new Error(`head.js: the game's shader has changed near "${from.slice(0, 60)}"`); return s.replace(from, () => to); };

const NOISE = `
  float fhash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float fnoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(fhash(i), fhash(i + vec3(1, 0, 0)), f.x), mix(fhash(i + vec3(0, 1, 0)), fhash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(fhash(i + vec3(0, 0, 1)), fhash(i + vec3(1, 0, 1)), f.x), mix(fhash(i + vec3(0, 1, 1)), fhash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  /** Round drops that sit on it: how high the water stands here. */
  float beads(vec3 p, float size, float many) {
    vec3 q = p / size, i = floor(q); float h = 0.0;
    for (int k = 0; k < 8; k++) {
      vec3 c = i + vec3(k & 1, (k >> 1) & 1, k >> 2) - step(fract(q), vec3(0.5));
      if (fhash(c + 7.0) > many) continue;
      vec3 at = c + 0.3 + 0.4 * vec3(fhash(c), fhash(c + 19.0), fhash(c + 41.0)); float r = 0.2 + 0.24 * fhash(c + 3.0), d = length((q - at) * vec3(1.0, 0.8, 1.0));
      h = max(h, sqrt(max(r * r - d * d, 0.0)));
    }
    return h * size;
  }
  /** Water on its way down: thin threads that wander, with thicker heads. */
  float runs(vec3 p, float fine, float t) {
    vec3 q = p * fine; q.xz += 0.9 * (fnoise(vec3(p.x * 9.0, p.y * 14.0, p.z * 9.0)) - 0.5);
    float lane = fnoise(vec3(q.x, 3.0 + p.y * 1.1, q.z)), head = fnoise(vec3(q.x * 0.6, p.y * 5.0 + t * 1.6, q.z * 0.6));
    return smoothstep(0.66, 0.82, lane) * (0.35 + 0.65 * smoothstep(0.35, 0.75, head));
  }`;
const BEND = `
  vec3 bentBy(vec3 n, float hx, float hy) {
    vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1);
    vec3 b = abs(det) * n + sign(det) * (hx * r1 + hy * r2); return dot(b, b) > 1e-24 ? normalize(b) : n;
  }`;

/** Stone and moss that have just come up out of water. */
function stone(from, clock, pour) {
  const material = from.clone(), before = from.onBeforeCompile;
  material.defines = { ...from.defines };      // a copy of a material forgets these
  material.onBeforeCompile = (s, r) => {
    before.call(from, s, r);
    s.uniforms.filmTime = clock; s.uniforms.pour = pour;
    let f = s.fragmentShader;
    f = swap(f, 'uniform float ownFlicker, dry, ownTime;', `uniform float ownFlicker, dry, ownTime, filmTime, pour;\n${NOISE}\n${BEND}
      float soak = 0.0, stream = 0.0, green = 0.0;
      float rough3(vec3 p, float moss) {
        float grain = 0.0005 * fnoise(p * 62.0) + 0.0022 * fnoise(p * 17.0);
        return mix(grain, 0.0008 * fnoise(p * vec3(170.0, 120.0, 170.0)) + 0.0025 * fnoise(p * 45.0), moss);
      }
      float sheet(vec3 p, float t) { return 0.0024 * runs(p, 30.0, t) + 0.25 * beads(p, 0.009, 0.03) + 0.0006 * fnoise(vec3(p.x * 40.0, p.y * 22.0 + t * 3.0, p.z * 40.0)) * pour; }`);
    const own = /roughnessFactor = clamp\(vOwn\.x[^;]*;/.exec(f)?.[0] ?? 'the line of vOwn';
    f = swap(f, own, `${own}
        green = smoothstep(0.0, 0.03, diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 1.02);
        float hollow = step(0.985, vOwn.x);
        soak = (0.62 + 0.38 * smoothstep(0.3, 0.6, fnoise(vRest * vec3(8.0, 1.2, 8.0)))) * (1.0 - hollow);
        stream = runs(vRest, 30.0, filmTime) * (0.5 + 0.5 * pour) * (1.0 - hollow);
        diffuseColor.rgb = mix(diffuseColor.rgb, pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.14)) * 0.74, soak * (1.0 - 0.5 * green));
        diffuseColor.rgb *= 1.0 + (0.15 * green + 0.05) * (fnoise(vRest * 60.0) - 0.5) * 2.0;
        roughnessFactor = mix(roughnessFactor, mix(0.5, 0.66, green) + 0.16 * fnoise(vRest * 7.0), soak);
        roughnessFactor = mix(roughnessFactor, 0.09, max(0.85 * stream, smoothstep(0.02, 0.1, beads(vRest, 0.009, 0.03) / 0.009)) * (1.0 - hollow));`);
    f = swap(f, '#include <lights_physical_fragment>', `
        {
          vec3 px = dFdx(vRest), py = dFdy(vRest); float h0 = rough3(vRest, green) + sheet(vRest, filmTime);
          if (vOwn.x < 0.985) normal = bentBy(normal, clamp(rough3(vRest + px, green) + sheet(vRest + px, filmTime) - h0, -0.004, 0.004) * STANDS, clamp(rough3(vRest + py, green) + sheet(vRest + py, filmTime) - h0, -0.004, 0.004) * STANDS);
        }
        #include <lights_physical_fragment>`).replaceAll('STANDS', 'length(dFdx(vViewPosition)) / max(length(dFdx(vRest)), 1e-6)');
    f = swap(f, 'float lum = dot(outgoingLight, vec3(0.3, 0.55, 0.15)) / dot(base, vec3(0.3, 0.55, 0.15));', `vec3 shiny = reflectedLight.directSpecular * soak; outgoingLight -= shiny; shiny *= 1.4;
        float lum = dot(outgoingLight, vec3(0.3, 0.55, 0.15)) / dot(base, vec3(0.3, 0.55, 0.15));`);
    f = swap(f, 'outgoingLight += ownLight * vOwn.y', 'outgoingLight += shiny / (1.0 + 0.35 * max(shiny.r, max(shiny.g, shiny.b)));\n        outgoingLight += ownLight * vOwn.y');
    s.fragmentShader = f;
  };
  material.customProgramCacheKey = () => 'film-totem';
  return material;
}

/** Drops and threads of water that let go of an edge and fall. Real ones: the shutter draws their streaks. */
function falling(like, Shader, Mesh, from, { size, reach, clock, amount, tint }) {
  const G = like.geometry.constructor, A = like.geometry.attributes.position.constructor, n = from.length, P = new Float32Array(n * 24), Q = new Float32Array(n * 24), I = new Uint32Array(n * 12);
  from.forEach((p, i) => {
    for (let k = 0; k < 8; k++) { P.set(p, (i * 8 + k) * 3); Q.set([k % 4, k >> 2, (i * 0.618034) % 1], (i * 8 + k) * 3); }
    for (let c = 0; c < 2; c++) I.set([0, 1, 2, 1, 3, 2].map((x) => x + i * 8 + c * 4), i * 12 + c * 6);
  });
  const g = new G().setAttribute('position', new A(P, 3)).setAttribute('at', new A(Q, 3)).setIndex(new A(I, 1));
  const mesh = new Mesh(g, new Shader({
    transparent: true, depthWrite: false, side: 2, uniforms: { t: clock, amount, tint: { value: tint } },
    vertexShader: `attribute vec3 at; uniform float t, amount; varying vec2 v; varying float a;
      float h(float n) { return fract(sin(n * 91.7) * 4375.5); }
      void main() {
        float every = 0.7 + 1.5 * h(at.z), s = (t + 9.0 * at.z) / every, round = floor(s), go = fract(s) * every;
        float fall = 4.9 * go * go / ${size.toFixed(2)}, len = ${(0.012).toFixed(3)} + 0.02 * h(at.z + 3.0) + go * 0.05, wide = ${(0.0022).toFixed(4)} * (0.7 + h(at.z + 5.0));
        float x = mod(at.x, 2.0) * 2.0 - 1.0, y = at.x < 2.0 ? 0.0 : 1.0; v = vec2(x, y);
        vec3 p = position + vec3(at.y < 0.5 ? x * wide : 0.0, -fall - y * len, at.y < 0.5 ? 0.0 : x * wide);
        a = step(h(round + at.z * 7.0), amount) * step(fall, ${reach.toFixed(2)});
        gl_Position = a > 0.0 ? projectionMatrix * modelViewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: 'uniform vec3 tint; varying vec2 v; varying float a; void main() { float k = (1.0 - v.x * v.x) * smoothstep(0.0, 0.25, v.y) * smoothstep(1.0, 0.8, v.y); gl_FragColor = vec4(tint * (0.5 + k), 0.75 * k * a); }',
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 4; return mesh;
}

/** Points of a shape where water gathers: the lowest ones round about that face down. */
function lips(g, want, keep) {
  const { position: p, normal: n } = g.attributes, out = [], step = Math.max(1, Math.floor(p.count / 60000));
  for (let i = 0; i < p.count; i += step) if (n.getY(i) < -0.55 && keep(p.getX(i), p.getY(i), p.getZ(i))) out.push([p.getX(i), p.getY(i), p.getZ(i)]);
  const every = Math.max(1, out.length / want); return Array.from({ length: Math.min(want, out.length) }, (_, i) => out[Math.floor(i * every)]);
}

export async function dress({ teeth = false } = {}) {
  const view = window.game().view, clock = { value: 0 }, said = {};
  const tick = (mesh, also) => { const old = mesh.onBeforeRender; mesh.onBeforeRender = function (...a) { clock.value = performance.now() / 1000; also?.(); old.apply(this, a); }; };
  let Shader; view.scene.traverse((o) => { if (o.material?.type === 'ShaderMaterial') Shader ??= o.material.constructor; });
  {
    const all = []; view.scene.traverse((o) => { if (o.isSkinnedMesh && o.geometry.attributes.crack && o.geometry.attributes.own) all.push(o); });
    if (all.length) {
      const m = (await read('head')).body; if (!teeth) m.index = m.index.filter((_, i) => m.more[m.index[i - (i % 3)] * 4 + 3] < 1.5);
      const k = m.position.length / 3, G = all[0].geometry.constructor, A = all[0].geometry.attributes.position.constructor, g = shape(m, G, A);
      const own = new Uint8Array(k * 2), crack = new Uint8Array(k * 4), b = (v) => Math.round(255 * Math.min(1, Math.max(0, v)));
      for (let i = 0; i < k; i++) { own[i * 2] = b(m.more[i * 4]); own[i * 2 + 1] = b(m.more[i * 4 + 1]); crack[i * 4] = b(m.more[i * 4 + 2]); }
      g.setAttribute('own', new A(own, 2, true)); g.setAttribute('crack', new A(crack, 4, true));
      const edge = lips(g, 420, (x, y, z) => (y > 0.2 && Math.hypot(x, z) > 0.44));
      for (const mesh of all) {
        const Mesh = Object.getPrototypeOf(mesh.constructor.prototype).constructor, pour = { value: 0.3 }; let was, still = 9, last = 0;
        mesh.geometry = g; mesh.material = stone(mesh.material, clock, pour);
        // It pours while it rises and for a while after, then it only drips.
        const flow = () => { const y = mesh.matrixWorld.elements[13], t = clock.value, dt = Math.min(0.1, Math.max(0, t - last)); last = t; if (was !== undefined && y - was > 1e-4) still = 0; else still += dt; was = y; pour.value += ((still < 1.2 ? 1 : 0.22) - pour.value) * (1 - Math.exp(-dt * (still < 1.2 ? 9 : 0.9))); };
        tick(mesh, flow);
        if (Shader) mesh.add(falling(mesh, Shader, Mesh, edge, { size: 3, reach: 1.3, clock, amount: pour, tint: [0.13, 0.19, 0.2] }));
      }
      said.totem = m.index.length / 3; said.totems = all.length;
    }
  }
  return said;
}
