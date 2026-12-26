/** In the page: the game draws every partial picture itself, at ultra; here they are only added up, as light. So colours, mist and lamps are the game's own. */
export const adder = () => {
  const v = window.game().view, from = v.renderer.domElement, own = document.createElement('canvas');
  own.id = 'added'; Object.assign(own.style, { position: 'fixed', inset: 0, width: '100vw', height: '100vh', zIndex: 2147483647 }); document.body.append(own);
  const gl = own.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true }); gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_float_blend');
  const make = (body) => { const p = gl.createProgram(); for (const [kind, s] of [[gl.VERTEX_SHADER, '#version 300 es\nout vec2 uv; void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float; in vec2 uv; out vec4 o; uniform sampler2D t; uniform float many; uniform float seed;\n${body}`]]) { const h = gl.createShader(kind); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); return p; };
  const add = make('void main() { vec3 c = texture(t, vec2(uv.x, 1.0 - uv.y)).rgb; o = vec4(mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)), 1.0); }');
  const show = make('float h(vec2 p) { vec3 q = fract(p.xyx * 0.1031 + seed); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\nvoid main() { vec3 c = texture(t, uv).rgb / many; c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); o = vec4(c + (h(gl_FragCoord.xy) - 0.5) / 255.0, 1.0); }');
  const tex = (filter) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x); return t; };
  const one = tex(gl.LINEAR), sum = tex(gl.NEAREST), into = gl.createFramebuffer();
  let n = 0, all = 0, wide = 0, high = 0;
  const spread = (i, base) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); } return r; };
  // The moon's shadow has steps of 2.5 cm. For every partial picture its grid lies a little elsewhere and the moon stands a little aside: added up, the steps are gone and the edge grows soft with distance.
  const M = v.renderer.shadowMap, cast = M.render.bind(M), moon = v.moon;
  M.render = (lights, ...rest) => {
    const k = window.film?.skip ? 0 : n; if (!k || !lights.includes(moon)) return cast(lights, ...rest);
    const e = moon.matrixWorld.elements, t = moon.target.matrixWorld.elements, was = [e[12], e[13], e[14], t[12], t[13], t[14]];
    const d = [e[12] - t[12], e[13] - t[13], e[14] - t[14]], l = Math.hypot(d[0], d[2]) || 1, L = Math.hypot(...d), x = [d[2] / l, 0, -d[0] / l], y = [(d[1] / L) * x[2], (d[2] * x[0] - d[0] * x[2]) / L, (-d[1] / L) * x[0]], cell = (moon.shadow.camera.right - moon.shadow.camera.left) / moon.shadow.mapSize.x;
    const a = (spread(k, 2) - 0.5) * 2 * cell, b = (spread(k, 3) - 0.5) * 2 * cell, far = Math.sqrt(spread(k, 5)) * 0.008 * L, turn = spread(k, 7) * Math.PI * 2, g = Math.cos(turn) * far, h = Math.sin(turn) * far;
    for (let i = 0; i < 3; i++) { t[12 + i] += x[i] * a + y[i] * b; e[12 + i] += x[i] * (a + g) + y[i] * (b + h); }
    try { cast(lights, ...rest); } finally { for (let i = 0; i < 3; i++) { e[12 + i] = was[i]; t[12 + i] = was[3 + i]; } }
  };
  // The lantern in the hand remembers its last step, not its speed, and takes all steps for equally long. Ours are not: without this it is flung about.
  const body = Object.getPrototypeOf(v.people[0]), hang = body.hang;
  if (!hang) throw new Error('adder: no hang() for the lantern');
  body.hang = function (p, dt) {
    const h = dt / Math.max(1, Math.round(dt / 0.008)), was = this.stepWas; if (!(h > 0)) return;
    if (was && Number.isFinite(this.bob.x) && Math.abs(h / was - 1) > 0.01) { const k = h / was; this.bobWas.set(...['x', 'y', 'z'].map((a) => this.bob[a] - (this.bob[a] - this.bobWas[a]) * k)); }
    this.stepWas = h; return hang.call(this, p, dt);
  };
  // While the engine runs, the mist at the boat flashes to show players the way. In a short piece of film that is a jump in the light: it stays at its quiet level.
  const place = v.placeLights;
  if (!place) throw new Error('adder: no placeLights()');
  // Lamps shine only near the player, and the moon casts shadows only round him. Is the scene far away from where he stands, it counts as his place, one for the whole shot.
  let middle;
  v.placeLights = function (...z) {
    const p = z[0].players[z[1]], c = this.still; let was;
    if (c && p) { middle ??= Math.hypot(c.from[0] - p.x, c.from[2] - p.z) > 12 ? [c.from[0] + (c.to[0] - c.from[0]) * Math.min(1, 5 / Math.hypot(...c.to.map((q, i) => q - c.from[i]))), c.from[2] + (c.to[2] - c.from[2]) * Math.min(1, 5 / Math.hypot(...c.to.map((q, i) => q - c.from[i])))] : 0; if (middle) { was = [p.x, p.z]; [p.x, p.z] = middle; } }
    try { place.apply(this, z); } finally { if (was) [p.x, p.z] = was; }
    for (const g of this.glare) if (g.tight === 0.07 && g.y === 4) g.power = Math.min(g.power, 0.012); };
  window.FILMING = {
    lens: 1, count: 0,
    begin() {
      n = 0; if (wide !== innerWidth || high !== innerHeight) { wide = own.width = innerWidth; high = own.height = innerHeight; gl.bindTexture(gl.TEXTURE_2D, sum); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, wide, high, 0, gl.RGBA, gl.FLOAT, null); gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sum, 0); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    },
    /** The camera elsewhere in its lens, and half a pixel aside: `blur` as before, how wide a point at the horizon spreads. */
    lensed(cam, look) {
      const i = n + 1, a = cam.from, b = cam.to, d = b.map((x, k) => x - a[k]), l = Math.hypot(...d), z = d.map((x) => x / l), s = Math.hypot(z[0], z[2]) || 1e-6, x = [-z[2] / s, 0, z[0] / s], y = [x[1] * z[2] - x[2] * z[1], x[2] * z[0] - x[0] * z[2], x[0] * z[1] - x[1] * z[0]];
      const f = look.focus, far = Math.max(0.3, Array.isArray(f) ? f.reduce((m, q, k) => m + (q - a[k]) * z[k], 0) : f ?? l), half = Math.tan(((cam.fov ?? 50) * Math.PI) / 360), r = Math.sqrt(spread(i, 2)), t = spread(i, 3) * Math.PI * 2, wideLens = (look.blur ?? 0) * far * half;
      const u = Math.cos(t) * r * wideLens, w = Math.sin(t) * r * wideLens, px = (2 * half * far) / innerHeight, jx = (spread(i, 5) - 0.5) * px, jy = (spread(i, 7) - 0.5) * px;
      return { ...cam, from: a.map((q, k) => q + x[k] * u + y[k] * w), to: a.map((q, k) => q + z[k] * far + x[k] * jx + y[k] * jy) };
    },
    /** Straight after the game has drawn, before the browser takes the picture away. */
    take() {
      gl.bindTexture(gl.TEXTURE_2D, one); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, from);
      gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.viewport(0, 0, wide, high); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(add); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); n++; this.count++;
    },
    develop() { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, wide, high); gl.useProgram(show); gl.bindTexture(gl.TEXTURE_2D, sum); gl.uniform1f(gl.getUniformLocation(show, 'many'), Math.max(1, n)); gl.uniform1f(gl.getUniformLocation(show, 'seed'), (all++ * 0.7548) % 1); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.finish(); },
  };
};
