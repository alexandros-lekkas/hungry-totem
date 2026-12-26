/**
 * Ultra: the running game as near to the film camera's picture as a strong card can draw in time. Shafts of moonlight, a cool light from
 * behind, leaves that let light through, lamps that cast shadows, shade where things meet, glow, and the colours of film.
 * Loaded only when it is chosen (main.ts). What hides things, the mist, is as thick as on high: nobody sees anybody sooner.
 */
import type * as THREE from 'three';
import type { Air, Post as Picture } from './post';
import type { Tools } from './tools';

export default function ultra({ THREE, LIFT, MIST, MOON_WAY, Post, pass, quality, landHeight }: Tools): void {
const HDR = { type: THREE.HalfFloatType, depthBuffer: false } as const;
const THRIFTY = { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, depthBuffer: false } as const;
const way3 = `vec3(${MOON_WAY.toArray().map((v) => v.toFixed(4)).join(', ')})`;
/** Switches, for measuring what each thing costs and shows. */
const ON = { shafts: 1, shade: 1, bloom: 1, lamps: 1, kick: 1, leaves: 1, moon: 1, sea: 1 };
/** How much of each, for trying in a running page. */
const DIAL = { moon: 1.5, fill: 0.45, fog: 0.72, kick: 2.9, side: 0.006, on: 0.045, most: 12, exposure: 1.03, contrast: 1.15, steel: 0.45, sat: 1.05, bloom: 0.05, halo: 0.34, leaf: 1, night: 0.4, dark: 0.08, warm: 0.4, sharp: 0.35, near: 1, friend: 0.68, killer: 0.88, veil: 0.3 };
const KICK = { value: 1 }, THROUGH = { value: 1 };

// --- Light on things -------------------------------------------------------------------------------

const swap = (chunk: keyof typeof THREE.ShaderChunk, from: string, to: string) => {
  if (!THREE.ShaderChunk[chunk].includes(from)) throw new Error(`Ultra: ${chunk} has changed`);
  THREE.ShaderChunk[chunk] = THREE.ShaderChunk[chunk].replace(from, to);
};
// Lamps with real shadows need no round patches under people. How the killer takes their light stays.
swap('lights_pars_begin', 'float grim = 0.0;', 'float grim = 0.0;\n    float blocks = 1.0;');
swap('lights_pars_begin', 'open *= 1.0 - 0.82 * hit;', 'open *= 1.0 - 0.82 * hit * blocks;');
swap('lights_fragment_begin', 'if (directLight.visible) directLight.color *= past(', '#if defined( USE_SHADOWMAP ) && UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS\n blocks = 1.0 - pointLightShadows[ i ].shadowIntensity;\n #else\n blocks = 1.0;\n #endif\n        if (directLight.visible) directLight.color *= past(');
swap('lights_pars_begin', 'uniform vec3 ambientLightColor;', 'uniform vec3 ambientLightColor;\n  uniform float kick;');
// Bare ground under so strong a moon would look like snow, and round the fire the fire wins. Pale things (the tent) keep the moon of high, or whoever stands before them would stand out.
swap('lights_fragment_begin', 'getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n #ifdef LAND\n directLight.color *= 0.5 * (1.0 - 0.75 * hearth.w * smoothstep(15.0, 5.0, distance(hearth.xyz, cameraPosition + vFogWay)));\n #else\n directLight.color *= 1.0 - 0.4 * smoothstep(0.2, 0.55, dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)));\n #endif');
// A cool light from behind whatever one looks at, a little from the right, as in the film. It moves with the camera and falls on all things alike.
swap('lights_fragment_end', '#if NUM_DIR_LIGHTS > 0', `#if NUM_DIR_LIGHTS > 0
      {
        vec3 back = normalize(vec3(0.62, 0.55, -0.56));
        float turned = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
        float hits = saturate(dot(geometryNormal, back) * 0.8 + 0.2);
        reflectedLight.directSpecular += kick * directionalLights[0].color * hits * turned * turned * (0.05 + 0.55 * diffuseColor.rgb) * (1.0 - 0.95 * level) * (1.0 - 0.7 * smoothstep(0.2, 0.55, dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))));
      }`);

// People and killers may look as fine as they like up close. From `NEAR` metres on they are drawn no clearer against the night than on high (measured: tools/fair.js), so nobody sees anybody sooner.
const FOLK = { value: new THREE.Vector4(DIAL.near, DIAL.friend, DIAL.killer, DIAL.veil) };
LIFT.skin = (s) => {
  s.uniforms.kick = KICK;
  s.uniforms.plain4 = FOLK;
  // Far off without the light from behind, or everybody would have a bright line round them.
  const end = '#include <lights_fragment_end>';
  s.fragmentShader = `uniform vec4 plain4;\n${s.fragmentShader.replace(end, `#define kick (kick * smoothstep(9.0, 4.0, length(vViewPosition)))\n${end}\n#undef kick`)}`;
};

// The mist is thinner here, so what it leaves out is laid over them.
LIFT.folk = '\n        else { float off = smoothstep(4.0, 9.0, length(vViewPosition)); outgoingLight = mix(outgoingLight * mix(plain4.x, mix(plain4.y, plain4.z, WORN), off), fogColor, plain4.w * off); }';

LIFT.surface = (s) => {
  s.uniforms.kick = KICK;
  s.uniforms.through1 = THROUGH;
  const put = (from: string, to: string) => {
    if (!s.fragmentShader.includes(from)) throw new Error(`Ultra: the surface has changed: ${from.slice(0, 40)}`);
    s.fragmentShader = s.fragmentShader.replace(from, to);
  };
  // Leaves glow with the light behind them, greener than from the front.
  put('uniform vec3 rim;', 'uniform vec3 rim;\n        uniform float through1;');
  put('-facing * 0.4 ), leafy );', '-facing * mix(0.4, 1.0, through1) ), leafy );\n vec3 through = mix(vec3(1.0), vec3(2.1, 2.4, 0.78), leafy * through1 * step(facing, 0.0));');
  put('vec3 irradiance = dotNL * directLight.color;', 'vec3 irradiance = dotNL * directLight.color * through;');
  // It has rained: trodden earth shines a little where the moon and the lamps are on it, in patches.
  put('roughnessFactor = mix(roughnessFactor, 0.16, wet);', `float damp = smoothstep(0.42, 0.66, noise3(vec3(vRest.xz * 0.55, 13.0)) * 0.7 + noise3(vec3(vRest.xz * 2.3, 7.0)) * 0.3) * smoothstep(0.3, 0.8, vSoil.x) * step(abs(vSoil.w), 50.0);
            roughnessFactor = mix(mix(roughnessFactor, 0.44, damp), 0.16, wet);
            diffuseColor.rgb *= 1.0 - 0.3 * damp;`);
};

// --- Water -----------------------------------------------------------------------------------------

const NONE = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
NONE.needsUpdate = true;
const SEEN = { value: NONE as THREE.Texture }, SEEN_AT = { value: new THREE.Matrix4() }, SEEN_BY = { value: 0 };
LIFT.sea = (s) => {
  Object.assign(s.uniforms, { seenInSea: SEEN, seaAt: SEEN_AT, mirrored: SEEN_BY });
  const put = (from: string, to: string) => {
    if (!s.fragmentShader.includes(from)) throw new Error(`Ultra: the sea has changed: ${from.slice(0, 40)}`);
    s.fragmentShader = s.fragmentShader.replace(from, to);
  };
  put('uniform vec3 sky;', 'uniform vec3 sky;\n          uniform sampler2D seenInSea; uniform mat4 seaAt; uniform float mirrored;');
  put('          float mirror = min(fresnel', `          if (mirrored > 0.0) {
            // The way the light came from, followed to where most things stand, and looked up in the picture from below.
            vec4 q = seaAt * vec4(here + bounce * 6.0, 1.0);
            vec2 uv = q.xy / q.w * 0.5 + 0.5, off = abs(uv - 0.5);
            float inside = q.w > 0.0 ? smoothstep(0.5, 0.46, max(off.x, off.y)) : 0.0;
            seen = mix(seen, min(texture2D(seenInSea, uv).rgb, vec3(6.0)), inside * mirrored);
          }
          float mirror = min(fresnel`);
};
/** Wider than the picture, so that a wave may show what stands beside it. */
const WIDER = 1.25;
const below = new THREE.PerspectiveCamera(), sheet = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
const [plane, flat, corner, from, ahead, above, turned] = [new THREE.Plane(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion()];
/** Small things on land that nobody finds in the water. */
const DRY = new Set(['grass', 'stones']);
LIFT.mirror = (renderer, scene, camera, water, size) => {
  SEEN_BY.value = 0;
  SEEN.value = NONE;
  camera.getWorldPosition(from);
  camera.getWorldDirection(ahead);
  if (!ON.sea || !quality.now.fine || !waterAhead(from, ahead)) return;
  const high = 0.02, e = below.projectionMatrix.elements;
  above.set(0, 1, 0).applyQuaternion(camera.getWorldQuaternion(turned));
  below.position.set(from.x, 2 * high - from.y, from.z);
  below.up.set(-above.x, above.y, -above.z);
  below.lookAt(from.x + ahead.x, below.position.y - ahead.y, from.z + ahead.z);
  below.near = camera.near;
  below.far = camera.far;
  below.projectionMatrix.copy(camera.projectionMatrix);
  e[0] /= WIDER;
  e[5] /= WIDER;
  below.updateMatrixWorld();
  SEEN_AT.value.multiplyMatrices(below.projectionMatrix, below.matrixWorldInverse);
  // Nothing under the water: the near side of the picture lies in it (Lengyel).
  plane.normal.set(0, 1, 0);
  plane.constant = -high;
  plane.applyMatrix4(below.matrixWorldInverse);
  flat.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  corner.set((Math.sign(flat.x) + e[8]) / e[0], (Math.sign(flat.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  flat.multiplyScalar(2 / flat.dot(corner));
  e[2] = flat.x; e[6] = flat.y; e[10] = flat.z + 1; e[14] = flat.w;
  below.projectionMatrixInverse.copy(below.projectionMatrix).invert();
  sheet.setSize(Math.ceil(size.width / 2), Math.ceil(size.height / 2));
  const hidden = [water, ...scene.children.flatMap((o) => (o.name ? [] : o.children)).filter((o) => DRY.has(o.name))].filter((o) => o.visible);
  for (const o of hidden) o.visible = false;
  renderer.setRenderTarget(sheet);
  renderer.render(scene, below);
  for (const o of hidden) o.visible = true;
  // The moon's shadow is drawn now: not again for the picture itself.
  renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
  SEEN.value = sheet.texture;
  SEEN_BY.value = 1;
};
/** Is there sea within some 40 m of where one looks? */
function waterAhead(at: THREE.Vector3, way: THREE.Vector3): boolean {
  for (const d of [2, 6, 12, 20, 32]) for (const a of [-0.6, 0, 0.6]) {
    const x = way.x * Math.cos(a) - way.z * Math.sin(a), z = way.x * Math.sin(a) + way.z * Math.cos(a), l = Math.hypot(x, z) || 1;
    if (landHeight(at.x + (x / l) * d, at.z + (z / l) * d) < -0.15) return true;
  }
  return false;
}

// --- Lamps -----------------------------------------------------------------------------------------

/** So many of the strongest lamps cast shadows. */
const CAST = 2;
LIFT.lamps = ({ lights, moon }) => {
  lights.slice(0, CAST).forEach((l) => {
    l.castShadow = true;
    l.shadow.mapSize.setScalar(512);
    l.shadow.camera.near = 0.12;
    l.shadow.camera.far = 9;
    l.shadow.bias = -0.002;
    l.shadow.normalBias = 0.03;
    l.shadow.radius = 3.5;
  });
  moon.shadow.normalBias = 0.035;
  moon.shadow.radius = 1.6;
};
const turned3 = new THREE.Vector3();
const NIGHT = new THREE.Color(0.7, 0.9, 1.04), MOON = new THREE.Color(0.86, 0.97, 1.08), one = new THREE.Color(1, 1, 1), c = new THREE.Color();
LIFT.light = ({ moon, ambient, fog, lights, lanterns, red }) => {
  const calm = 1 - red;
  if (ON.moon) {
    fog.color.multiply(c.copy(one).lerp(NIGHT, calm * DIAL.night)).multiplyScalar(1 - (1 - DIAL.fog) * calm);
    moon.color.multiply(c.copy(one).lerp(MOON, calm * DIAL.night));
    moon.intensity *= DIAL.moon;
    ambient.intensity *= DIAL.fill;
  }
  FOLK.value.set(DIAL.near, DIAL.friend, DIAL.killer, DIAL.veil);
  KICK.value = ON.kick * DIAL.kick * (1 - 0.4 * red);
  THROUGH.value = ON.leaves * DIAL.leaf;
  // The flame's own lantern would shut it in.
  for (const l of lanterns) if (!l.userData.clear) { l.userData.clear = true; l.traverse((o) => { o.castShadow = false; }); }
  // The campfire casts the longest shadows, so it always has one. The lamps are only changed over: every one is set anew in each picture.
  const hearth = lights.findIndex((l) => l.distance === 9 && l.intensity > 0);
  if (hearth >= CAST) {
    const [a, b] = [lights[0], lights[hearth]];
    turned3.copy(a.position); a.position.copy(b.position); b.position.copy(turned3);
    c.copy(a.color); a.color.copy(b.color); b.color.copy(c);
    [a.intensity, b.intensity, a.distance, b.distance] = [b.intensity, a.intensity, b.distance, a.distance];
  }
  // Where a lamp takes the place of another its shadow comes and goes softly: only what is clearly stronger than the third casts a whole one.
  const next = lights[CAST]?.intensity ?? 0;
  for (const l of lights.slice(0, CAST)) {
    l.shadow.intensity = ON.lamps * Math.min(1, Math.max(0, l.intensity - 0.1) / 3) * (next > 0 ? Math.min(1, 0.4 + l.intensity / (next + 0.01) * 0.6) : 1);
    // One that nobody would see is not drawn either.
    l.shadow.autoUpdate = l.shadow.intensity > 0.02;
  }
};

// --- The air ---------------------------------------------------------------------------------------

const GLOWS = 10;
const AIR = `
  uniform highp sampler2D depth; uniform sampler2D noise; uniform sampler2D bed; uniform float edge; uniform float time; uniform vec4 on; uniform float most;
  uniform vec3 eye; uniform vec3 ahead; uniform vec3 corner[3]; uniform vec2 clip; uniform vec2 size;
  uniform vec4 spots[${GLOWS}]; uniform vec4 tints[${GLOWS}]; uniform vec3 mist; uniform vec3 moon; uniform vec3 moonAt;
  uniform highp sampler2DShadow shade; uniform mat4 toShade; uniform vec4 hunter; uniform float fine; uniform float spread; uniform vec4 walls[3];
  ${MIST}
  float away(vec2 uv) { float d = texture2D(depth, uv).x; return clip.x * clip.y / (clip.y - d * (clip.y - clip.x)); }
  vec3 ray(vec2 uv) { return corner[0] + corner[1] * uv.x + corner[2] * uv.y; }
  vec3 spot(vec2 uv) { vec2 full = vec2(textureSize(depth, 0)); uv = (floor(uv * full) + 0.5) / full; return ray(uv) * away(uv); }
  float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  float ground(vec2 p) { return max(texture2D(bed, (p + edge + 0.5) / (2.0 * edge + 1.0)).g, 0.0); }
  void main() {
    float z = away(uv0);
    vec3 r = ray(uv0);
    float stretch = length(r);
    vec3 way = r / stretch;
    float speck = dither(gl_FragCoord.xy);
    float turn = dither(gl_FragCoord.yx + 17.0) * 6.2832;
    float open = 1.0;
    vec3 here = eye + r * z;
    if (walls[0] != vec4(0.0)) for (int i = 0; i < 3; i++) if (dot(walls[i], vec4(here, 1.0)) < -0.005) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
    bool wet = here.y < 1.0 && texture2D(bed, (here.xz + edge + 0.5) / (2.0 * edge + 1.0)).r < -0.1;
    if (on.y > 0.0 && z < 32.0 && !wet) {
      vec3 p = spot(uv0);
      vec2 px = 1.0 / size;
      vec3 right = spot(uv0 + vec2(px.x, 0.0)) - p, left = p - spot(uv0 - vec2(px.x, 0.0));
      vec3 above = spot(uv0 + vec2(0.0, px.y)) - p, below = p - spot(uv0 - vec2(0.0, px.y));
      vec3 n = normalize(cross(dot(right, right) < dot(left, left) ? right : left, dot(above, above) < dot(below, below) ? above : below));
      // Two sizes: folds and feet, and the wide dark under plants.
      for (int k = 0; k < 2; k++) {
        float reach = k == 0 ? 0.24 : 1.1;
        vec2 wide = min(reach * spread / z, 0.18) * vec2(size.y / size.x, 1.0);
        float shut = 0.0;
        for (int i = 0; i < 7; i++) {
          float a = turn + float(i) * 2.39996, d = sqrt((float(i) + speck) / 7.0);
          vec3 v = spot(uv0 + vec2(cos(a), sin(a)) * d * wide);
          float near = dot(v, ahead);
          v -= p;
          float l = dot(v, v);
          // What you hold up casts none on the wall behind it.
          if (near > 0.9 || z - near < 0.15) shut += max(dot(v, n) / sqrt(l + 1e-4) - 0.1, 0.0) * smoothstep(reach * reach * 2.0, 0.0, l);
        }
        open *= 1.0 - min(shut / 7.0 * (k == 0 ? 1.6 : 2.0), 0.85) * smoothstep(32.0, 16.0, z);
      }
    }

    vec3 warm = vec3(0.0);
    float spill = 0.9 * smoothstep(5.0, 22.0, z * stretch);
    for (int i = 0; i < ${GLOWS}; i++) {
      if (spots[i].w <= 0.0) continue;
      vec3 to = spots[i].xyz - eye;
      float b = dot(to, way);
      float h = sqrt(max(dot(to, to) - b * b, 0.0) + 0.05);
      float upTo = atan((z * stretch - b) / h);
      float sum = (upTo + atan(b / h)) / h + spill * (1.5708 - upTo) / sqrt(h * h + 0.3 / (tints[i].w * tints[i].w));
      warm += tints[i].rgb * spots[i].w * sum * exp(-h * tints[i].w - max(b, 0.0) * 0.04 * tints[i].w);
    }

    // The walk through the mist: as thick as on high, in finer steps, and lit by the moon where leaves let it in.
    float veil = 0.0, beam = 0.0, could = 0.0;
    float reachAll = min(z * stretch, 34.0 + 5.0 * max(eye.y - 6.0, 0.0));
    float before = 0.6;
    const float STEPS = 20.0;
    for (float i = 0.0; i < STEPS; i++) {
      float t1 = 0.6 + pow((i + 1.0) / STEPS, 1.5) * (reachAll - 0.6);
      float t = mix(before, t1, speck);
      float dt = max(t1 - before, 0.0);
      before = t1;
      vec3 p = eye + way * t;
      float up = p.y - ground(p.xz);
      float puff = texture2D(noise, p.xz * 0.018 + vec2(time * 0.0035 + p.y * 0.017, time * 0.0015 - p.y * 0.026)).r;
      float wisp = texture2D(noise, p.zx * 0.09 + vec2(p.y * 0.09, time * 0.009 - p.y * 0.05)).r;
      float thick = 0.0;
      if (t > 4.0) {
        float bank = mix(smoothstep(0.46, 0.74, puff), 0.28, 0.6 * smoothstep(12.0, 30.0, t));
        thick = bank * exp(-max(up - 0.6, 0.0) / (0.5 + 2.4 * bank)) * smoothstep(-0.3, 1.1, up) * 0.39 * (1.0 + clamp((eye.y - 6.0) * 0.06, 0.0, 0.8)) * smoothstep(7.0, 16.0, t);
        vec3 toHunter = p - hunter.xyz - way * 2.8;
        thick += hunter.w * exp(-dot(toHunter.xz, toHunter.xz) / 7.0 - max(toHunter.y - 0.8, 0.0) * 0.9) * smoothstep(0.1, 0.5, puff) * 0.42 * smoothstep(4.0, 7.0, t);
      }
      vec3 s = (toShade * vec4(p, 1.0)).xyz;
      vec2 edgeward = abs(s.xy - 0.5);
      float inside = smoothstep(-0.5, -0.38, -max(edgeward.x, edgeward.y));
      float sun = inside > 0.0 && s.z < 1.0 ? inside * texture(shade, vec3(s.xy, s.z - 0.002)) : 0.0;
      float left = exp(-veil);
      veil += thick * dt;
      float catches = left * dt * exp(-max(up, 0.0) / 7.0) * (0.25 + 0.9 * puff + 0.9 * wisp * wisp) * exp(-t * 0.03) * smoothstep(1.0, 6.0, t);
      beam += catches * sun;
      could += catches * inside;
    }
    float past = exp(-veil);
    float toward = dot(way, ${way3});
    // Mist throws light onwards: brightest towards the moon, and still there from the side.
    const float g = 0.55;
    float onward = (1.0 - g) * (1.0 - g) / (1.0 + g * g - 2.0 * g * toward);
    vec3 light = mistOf(mist, way) * 1.9 * (1.0 - past);
    light += warm * (0.36 + 1.6 * (1.0 - past));
    // Under an open sky all is light and nothing a shaft: there it would only take the black out of the night.
    beam = most * (1.0 - exp(-beam / most)) * mix(1.0, 0.03, smoothstep(0.5, 0.9, beam / max(could, 1e-4)));
    light += moon * beam * on.x * (on.z + on.w * onward);
    if (moonAt.z > 0.0 && toward > 0.45) {
      vec2 d = (moonAt.xy - uv0) / 14.0;
      float clear = 0.0;
      vec2 at = uv0 + d * speck;
      for (int i = 0; i < 14; i++) {
        if (at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) clear += step(0.99999, texture2D(depth, at).x);
        at += d;
      }
      light += moon * clear / 14.0 * pow(toward, 7.0) * 0.03 * on.x * moonAt.z;
    }
    gl_FragColor = vec4(light, past * open);
  }`;

// --- The picture -----------------------------------------------------------------------------------

class Ultra extends Post {
  private smooth = new THREE.WebGLRenderTarget(4, 4, HDR);
  private whole = new THREE.WebGLRenderTarget(4, 4, THRIFTY);
  private wide = Array.from({ length: 6 }, () => new THREE.WebGLRenderTarget(4, 4, THRIFTY));
  private calm = pass({ from: { value: null }, depth: { value: null }, px: { value: new THREE.Vector2() }, clip: { value: new THREE.Vector2() } }, `
    uniform sampler2D from; uniform highp sampler2D depth; uniform vec2 px; uniform vec2 clip;
    float away(vec2 uv) { float d = texture2D(depth, uv).x; return clip.x * clip.y / (clip.y - d * (clip.y - clip.x)); }
    void main() {
      float z = away(uv0), all = 1.0;
      vec4 sum = texture2D(from, uv0);
      for (int j = -1; j <= 2; j++) for (int i = -1; i <= 2; i++) {
        if (i == 0 && j == 0) continue;
        vec2 at = uv0 + vec2(float(i), float(j)) * px;
        float w = exp(-abs(away(at) - z) / z * 40.0);
        sum += texture2D(from, at) * w;
        all += w;
      }
      gl_FragColor = sum / all;
    }`);
  private join = pass({ picture: { value: this.scene.texture }, air: { value: null }, depth: { value: this.scene.depthTexture }, px: { value: new THREE.Vector2() }, clip: { value: new THREE.Vector2() } }, `
    uniform sampler2D picture; uniform sampler2D air; uniform highp sampler2D depth; uniform vec2 px; uniform vec2 clip;
    float away(vec2 uv) { float d = texture2D(depth, uv).x; return clip.x * clip.y / (clip.y - d * (clip.y - clip.x)); }
    void main() {
      vec3 c = min(texture2D(picture, uv0).rgb, vec3(24.0));
      if (!(c.r + c.g + c.b >= 0.0)) c = vec3(0.0);
      float z = away(uv0);
      vec4 sum = vec4(0.0);
      float all = 0.0;
      vec2 cell = uv0 / px - 0.5, base = floor(cell), f = cell - base;
      for (int k = 0; k < 4; k++) {
        vec2 o = vec2(k & 1, k >> 1), at = (base + o + 0.5) * px, b = mix(1.0 - f, f, o);
        float w = (b.x * b.y + 0.02) / (0.02 + abs(away(at) - z) / z);
        sum += texture2D(air, at) * w;
        all += w;
      }
      sum /= all;
      gl_FragColor = vec4(c * sum.a + sum.rgb, 1.0);
    }`);
  private less = pass({ from: { value: null }, px: { value: new THREE.Vector2() }, veil: { value: 1 } }, `uniform sampler2D from; uniform vec2 px; uniform float veil;
    // At first only what is bright, as on high, and a little of everything: the lens is never quite clean.
    vec3 get(vec2 o) { vec3 c = min(texture2D(from, uv0 + o * px).rgb, vec3(3.0)); float m = max(c.r, max(c.g, c.b)); return veil < 1.0 ? c * (max(m - 0.42, 0.0) / (m + 0.35) + veil) : c; }
    void main() { gl_FragColor = vec4(get(vec2(0.0)) * 0.5 + (get(vec2(1.0)) + get(vec2(-1.0, 1.0)) + get(vec2(1.0, -1.0)) + get(vec2(-1.0))) * 0.125, 1.0); }`);
  private more = pass({ from: { value: null }, px: { value: new THREE.Vector2() } }, `uniform sampler2D from; uniform vec2 px;
    void main() { vec2 h = px * 0.5; gl_FragColor = vec4((texture2D(from, uv0 + h).rgb + texture2D(from, uv0 - h).rgb + texture2D(from, uv0 + vec2(h.x, -h.y)).rgb + texture2D(from, uv0 + vec2(-h.x, h.y)).rgb) * 0.2125, 1.0); }`,
  { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  private film = pass({
    picture: { value: this.whole.texture }, bloom: { value: this.wide[0].texture }, soft: { value: this.wide[1].texture }, depth: { value: this.scene.depthTexture }, on: { value: new THREE.Vector4(1, 1, 1, 1) }, tone: { value: new THREE.Vector4() }, clip: { value: new THREE.Vector2() },
    exposure: { value: 1 }, dread: { value: 0 }, red: { value: 0 }, ghost: { value: 0 }, time: { value: 0 }, part: { value: new THREE.Vector4(1, 1, 0, 0) },
  }, `
    uniform sampler2D picture; uniform sampler2D bloom; uniform highp sampler2D depth; uniform vec2 clip; uniform vec4 on; uniform vec4 tone;
    uniform float exposure; uniform float dread; uniform float red; uniform float ghost; uniform float time; uniform vec4 part;
    float curve(float x) { return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main() {
      vec3 c = texture2D(picture, uv0).rgb;
      // Edges of leaves and faces a little crisper, never beyond what stands beside them (after AMD's CAS).
      {
        vec2 px = 1.0 / vec2(textureSize(picture, 0));
        vec3 n = texture2D(picture, uv0 + vec2(0.0, px.y)).rgb, s = texture2D(picture, uv0 - vec2(0.0, px.y)).rgb, e = texture2D(picture, uv0 + vec2(px.x, 0.0)).rgb, w = texture2D(picture, uv0 - vec2(px.x, 0.0)).rgb;
        vec3 low = min(c, min(min(n, s), min(e, w))), high = max(c, max(max(n, s), max(e, w)));
        c = clamp(c + (c - (n + s + e + w) * 0.25) * tone.z, low * 0.92, high * 1.08);
      }
      vec3 soft = texture2D(bloom, uv0).rgb;
      // Light spreads in the lens, a little redder than it was.
      c += soft * vec3(1.0, 0.9, 0.82) * on.y;
      vec2 o = uv0 * part.xy + part.zw - 0.5;
      float rim = dot(o, o) * 2.0;
      float beat = pow(0.5 + 0.5 * sin(time * 8.5), 6.0);
      c *= 1.0 - smoothstep(0.12, 1.0, rim) * (0.5 + dread * (0.36 + 0.14 * beat));
      float leaf = clamp((c.g - max(c.r, c.b)) / (c.g + 1e-4) * 3.0, 0.0, 1.0) * red;
      c = mix(c, vec3(c.g * 1.22, c.g * 0.71, c.g * 0.58), leaf * 0.6);
      float grey = dot(c, vec3(0.3, 0.59, 0.11));
      c = mix(c, vec3(grey) * vec3(1.06, 0.98, 0.98), dread * 0.3 * smoothstep(0.0, 0.6, rim));
      c *= exposure;
      c = pow(max(c, 0.0) / 0.18, vec3(on.z)) * 0.18;
      // Half by channel, as film burns out, half by its brightest, so that a colour stays itself.
      float m = max(max(c.r, c.g), max(c.b, 1e-5));
      c = mix(vec3(curve(c.r), curve(c.g), curve(c.b)), c / m * curve(m), 0.5);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(l), c, on.w), 0.0);
      // Night blue is steel, not violet: what is bluer than anything else gives most of that up.
      float blue = clamp((c.b - max(c.r, c.g)) / (c.b + 1e-5) * 2.0, 0.0, 1.0) * tone.w;
      c = mix(c, l * vec3(0.8, 1.02, 1.3), blue);
      const vec3 DARK = vec3(0.0033, 0.008, 0.0194) / 0.00783, WARM = vec3(1.0, 0.8148, 0.6239) / 0.8404;
      c *= mix(vec3(1.0), mix(DARK, vec3(1.0), red), tone.x * smoothstep(0.2, 0.0, l));
      c *= mix(vec3(1.0), WARM, tone.y * smoothstep(0.12, 0.6, l));
      c += vec3(0.0008, 0.0014, 0.0028) * (1.0 - c);
      c = clamp(c, 0.0, 1.0);
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c = min(mix(c, vec3(dot(c, vec3(0.213, 0.715, 0.072))), 0.65 * ghost) * (1.0 + 0.08 * ghost), 1.0);
      gl_FragColor = vec4(c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0, 1.0);
    }`);

  constructor(renderer: THREE.WebGLRenderer) {
    super(renderer);
    this.airPass = pass({ ...this.airPass.uniforms, on: { value: new THREE.Vector4(1, 1, 1, 1) }, most: { value: 1 } }, AIR);
  }

  protected override get all(): THREE.ShaderMaterial[] { return [this.airPass, this.calm, this.join, this.less, this.more, this.film]; }
  protected override get end(): THREE.ShaderMaterial { return this.film; }

  override resize(w: number, h: number): void {
    super.resize(w, h);
    this.smooth.setSize(this.air.width, this.air.height);
    this.whole.setSize(w, h);
    this.wide.forEach((b, i) => b.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }

  override draw(camera: THREE.PerspectiveCamera, light: THREE.DirectionalLight, glows: Parameters<Picture['draw']>[2], o: Air): void {
    const u = this.airPass.uniforms;
    u.on.value.set(ON.shafts, ON.shade && quality.now.fine ? 1 : 0, DIAL.side, DIAL.on);
    u.most.value = DIAL.most;
    if (!this.look(camera, light, glows, o)) return;
    this.run(this.airPass, this.air);
    const px = [1 / this.air.width, 1 / this.air.height] as const;
    const { calm, join, less, more, film } = this;
    calm.uniforms.from.value = this.air.texture;
    calm.uniforms.depth.value = this.scene.depthTexture;
    calm.uniforms.px.value.set(...px);
    calm.uniforms.clip.value.copy(u.clip.value);
    this.run(calm, this.smooth);
    join.uniforms.air.value = this.smooth.texture;
    join.uniforms.px.value.set(...px);
    join.uniforms.clip.value.copy(u.clip.value);
    this.run(join, this.whole);
    let from = this.whole;
    for (const to of this.wide) {
      less.uniforms.from.value = from.texture;
      less.uniforms.px.value.set(1 / from.width, 1 / from.height);
      less.uniforms.veil.value = from === this.whole ? DIAL.bloom : 1;
      this.run(less, to);
      from = to;
    }
    for (let i = this.wide.length - 2; i >= 0; i--) {
      const small = this.wide[i + 1];
      more.uniforms.from.value = small.texture;
      more.uniforms.px.value.set(1 / small.width, 1 / small.height);
      this.run(more, this.wide[i], false);
    }
    const l = film.uniforms;
    l.on.value.set(0, ON.bloom * DIAL.halo, DIAL.contrast, DIAL.sat);
    l.tone.value.set(DIAL.dark, DIAL.warm, DIAL.sharp, DIAL.steel);
    l.clip.value.copy(u.clip.value);
    l.exposure.value = this.renderer.toneMappingExposure * DIAL.exposure;
    l.dread.value = o.dread;
    l.red.value = o.red;
    l.ghost.value = o.ghost ?? 0;
    l.time.value = o.time;
    if (o.part) l.part.value.copy(o.part);
    else l.part.value.set(1, 1, 0, 0);
    this.run(film, null);
  }
}
LIFT.post = Ultra;
if (/[?&]test\b/.test(location.search)) Object.assign(globalThis, { ULTRA_ON: ON, ULTRA_DIAL: DIAL });
}
