// swoop.mjs --out dir --size 640x360 --jobs "map:from:to,map:from:to" [--at 0.25,0.75] [--fps 60] [--moments 1] [--pages 3]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { join } from 'node:path';
import { cam } from './orbit.mjs'; import { ISLES } from './isles.mjs';
const L = { x: -131.4, z: -50.1 };
const o = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const here = new URL('.', import.meta.url).pathname, T = here + '../out/sea/tools/', { serve } = await import(T + 'serve.mjs'), { helpers } = await import(T + 'helpers.mjs');
const ownClock = /const ownClock = (\(\) => \{[\s\S]*?\n\});/.exec(readFileSync(T + 'film.mjs', 'utf8'))[1];
const { adder } = await import('./adder.mjs');
const { chromium } = createRequire(import.meta.url)('playwright');
const out = o('out', 'still'), [W, H] = o('size', '640x360').split('x').map(Number), fps = +o('fps', 60), M = +o('moments', 1), shutter = 0.4, at = o('at')?.split(',').map(Number); mkdirSync(out, { recursive: true });
const jobs = o('jobs').split(',').map((j) => { const [map, a, b] = j.split(':').map(Number); return { map, a, b, times: at ?? Array.from({ length: Math.round((b - a) * fps) }, (_, i) => a + i / fps) }; });
const url = await serve(process.env.DIST ?? 'out/sea/dist'), t0 = Date.now(), say = (...x) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...x);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio', '--force-color-profile=srgb'] });
const pose = (t, map) => { const c = cam(t, ISLES[map].c, ISLES[map].f), k = Math.max(0, Math.min(1, (t - 4.8) / 2.1)), s = k * k * (3 - 2 * k), r = Math.hypot(...c.to.map((x, i) => x - c.from[i])); return { ...c, air: +o('air', 0.05) * (1 - s) + 0.6 * s, film: +o('light', 1.6) * (1 - s) + 1.5 * s, moon: 1 + (+o('moon', 4.6) - 1) * (1 - s), fill: 1 + (+o('fill', 2.8) - 1) * (1 - s), high: 1 - s, t, near: Math.max(0.1, r * 0.12) }; };
async function shoot({ map, a, b, times }) {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }), page = await context.newPage(); page.setDefaultTimeout(120000);
  page.on('pageerror', (e) => say('PAGE', map, (e.stack ?? e.message).slice(0, 300)));
  try {
    await page.addInitScript(`(${ownClock})()`); await page.addInitScript(() => localStorage.setItem('learned', '["move","run","map"]'));
    await page.goto(`${url}/?test&quality=ultra&map=${map}&seed=3`); await page.waitForFunction(() => window.game); await page.waitForTimeout(800);
    await page.click('#practice'); await page.click('[data-role=survivor]');
    await page.waitForFunction(() => { const g = window.game(); return g.session?.world.phase && g.view.ready && g.view.people.length > 0; }, null, { polling: 200 });
    await page.waitForTimeout(500); await page.evaluate(() => { const w = window.game().session.game.world; if (w.phase === 'reveal') w.time = 0; });
    await page.waitForFunction(() => window.game().session.world.phase === 'play', null, { polling: 100 }); await page.evaluate(helpers);
    const info = await page.evaluate(([last, places, isle, way, ACTS]) => {
      const g = window.game(), v = g.view, w = t.world(); g.session.bots.think = (p) => ({ ...g.idleInput(p.aim), emote: p.ask-- > 0 ? p.what : 0 }); w.killerWait = 9999; w.players.forEach((p) => (p.name = '')); g.session.world.players.forEach((p) => (p.name = ''));
      const st = document.createElement('style'); st.textContent = 'body > *:not(canvas) { visibility: hidden !important; opacity: 0 !important }'; document.head.append(st);
      const B = g.boat, P = g.pier, k = w.players.find((p) => p.role === 'killer'); t.put(k, 0, 0);
      if (last) {
        const f = (out, side, look) => { const s = Math.sin(P.yaw), c = Math.cos(P.yaw), x = P.x + s * out + c * side, z = P.z + c * out - s * side; return [x, z, look ?? Math.atan2(B.x - x, B.z - z)]; };
        const spots = places.map((p) => f(...p)); const people = w.players.filter((p) => p.role !== 'killer');
        window.act = (t) => { for (const [i, from, what] of ACTS) if (t >= from && !(window.DID ??= {})[i + ':' + from]) { DID[i + ':' + from] = 1; const p = people.find((_, n) => n === i); if ('emote' in what) { p.ask = 12; p.what = what.emote; } if ('turn' in what) p.turnTo = p.aim + what.turn; if ('lantern' in what) p.lantern = what.lantern; } for (const p of people) if (p.turnTo !== undefined) { p.aim += (p.turnTo - p.aim) * 0.07; p.yaw = p.aim; } }; window.stand = () => people.forEach((p, i) => { const s = spots[i % 4]; Object.assign(p, { hp: 3, status: 'up' }); if (Math.hypot(p.x - s[0], p.z - s[1]) > 0.4 || Math.abs(p.y - 1.2) > 0.4) t.put(p, s[0], s[1], s[2], { y: 1.2 }); }); stand();
        const bare = v.bare.bind(v); v.bare = () => { v.names?.forEach((n) => (n.visible = false)); };
        const place = v.placeLights.bind(v); v.placeLights = (...x) => { const air = v.still?.air; if (air) v.still.air = undefined; try { place(...x); } finally { if (air) v.still.air = air; } };
      } else w.players.forEach((p, i) => p !== k && t.put(p, 3 + i, 3));
      // Nothing on land moves: every tree is there whole, in its finest shape, and its clock stands still.
      const land = v.land, Attr = land.crowds[0].meshes[0].geometry.index.constructor, y0 = isle.at ? g.land(...isle.at) : 0;
      if (isle.hill) { // A taller volcano: everything round the crater is lifted, most in the middle.
        const { x: hx, z: hz } = land.lava.position, { r: R, h: H } = isle.hill, p = v.camera.position.clone(), lift = (x, z) => { const k = Math.max(0, Math.min(1, (R - Math.hypot(x - hx, z - hz)) / (R - 7))); return H * k * k * (1.6 - 0.6 * k); }, did = [];
        v.scene.traverse((m) => { const a = m.geometry?.attributes.position; if (!a || m.isSkinnedMesh || m === v.sea.water || /grass|pictures/.test(m.name)) return; m.updateWorldMatrix(true, false); const w = m.matrixWorld.elements;
          if (m.isInstancedMesh) return; if (!m.isMesh && !m.isPoints) return;
          if (Math.hypot(w[12] - hx, w[14] - hz) < 6 && Math.hypot(hx, hz) > 8) { m.position.y += H; did.push(m.name || m.type); return; }
          if (!m.isMesh) return; const back = m.matrixWorld.clone().invert(), out = new Float32Array(a.count * 3); let n = 0;
          for (let q = 0; q < a.count; q++) { p.set(a.getX(q), a.getY(q), a.getZ(q)).applyMatrix4(m.matrixWorld); const up = lift(p.x, p.z); if (up) { p.y += up; n++; } p.applyMatrix4(back); out[q * 3] = p.x; out[q * 3 + 1] = p.y; out[q * 3 + 2] = p.z; }
          if (n) { did.push(`${m.name || m.type}:${n}`); m.geometry.setAttribute('position', new Attr(out, 3)); m.geometry.boundingSphere = null; m.geometry.boundingBox = null; m.frustumCulled = false; } });
        for (const c of land.crowds) c.list.forEach((d, q) => { c.matrices[q * 16 + 13] += lift(d.x, d.z); }); window.MOVED = did.join(' ');
      }
      if (isle.k > 1) {
        const [cx, cz] = isle.at, R = isle.r, p = v.camera.position.clone(); let moved = 0;
        land.root.traverse((m) => { const a = m.geometry?.attributes.position; if (!m.isMesh || m.isInstancedMesh || !a || /ground|grass|pictures/.test(m.name) || m === land.soil.mesh || m === land.pictures.mesh || m === land.fires?.mesh || m === land.lava) return;
          m.updateWorldMatrix(true, false); const back = m.matrixWorld.clone().invert(), out = new Float32Array(a.count * 3); let n = 0;
          for (let q = 0; q < a.count; q++) { p.set(a.getX(q), a.getY(q), a.getZ(q)).applyMatrix4(m.matrixWorld); if (Math.hypot(p.x - cx, p.z - cz) < R) { p.set(cx + (p.x - cx) * isle.k, y0 + (p.y - y0) * isle.k, cz + (p.z - cz) * isle.k); n++; } p.applyMatrix4(back); out.set([p.x, p.y, p.z], q * 3); }
          if (n) { moved += n; m.geometry.setAttribute('position', new a.constructor(out, 3).isInterleavedBufferAttribute ? a : new Attr(out, 3)); m.geometry.boundingSphere = null; m.geometry.boundingBox = null; m.geometry.computeBoundingSphere(); } });
        window.MOVED = moved;
        for (const c of land.crowds) c.list.forEach((d, q) => { const far = Math.hypot(d.x - cx, d.z - cz), m = c.matrices, w = q * 16;
          if (far < R) { for (const n of [0, 1, 2, 4, 5, 6, 8, 9, 10]) m[w + n] *= isle.k; m[w + 12] = cx + (m[w + 12] - cx) * isle.k; m[w + 13] = y0 + (m[w + 13] - y0) * isle.k; m[w + 14] = cz + (m[w + 14] - cz) * isle.k; }
          else if (far < R * isle.k * 0.85 + (/jungle|giant|tree|palm/.test(c.kind) ? 4 : 0)) m.fill(0, w, w + 15); });
      }
      // Houses, tents and signs whole as well: no coarser shapes far away.
      v.scene.traverse((m) => { const P = m.userData.pieces; if (!P || !m.isMesh || !m.geometry.index || m === land.soil.mesh || m.name === 'ground') return; const all = P.flatMap((b) => b.lists[0].list ? [b.lists[0].list ?? b.lists[0]] : [b.lists[0]]), n = all.reduce((q, l) => q + l.length, 0), ix = new Uint32Array(n); let q = 0; for (const l of all) { ix.set(l, q); q += l.length; }
        m.geometry.setIndex(new Attr(ix, 1)); m.geometry.setDrawRange(0, n); m.onBeforeRender = m.onBeforeShadow = m.onAfterShadow = () => {}; m.frustumCulled = false; (window.WHOLE ??= []).push(m.name + ':' + P.length + ':' + n); });
      land.pictures.mesh.visible = false;
      const paint = new Map(), greens = new Set(land.crowds.map((c) => c.meshes[0].material)); for (const m of greens) if (m.color) paint.set(m, [m.color.clone(), false]); { const m = land.soil.mesh.material; if (m.color) paint.set(m, [m.color.clone(), true]); }
      window.tint = (k) => { for (const [m, [c, sand]] of paint) { const q = sand ? [1.7, 1.55, 1.35] : [0.6, 0.6, 0.72]; m.color.setRGB(c.r * (1 + (q[0] - 1) * k), c.g * (1 + (q[1] - 1) * k), c.b * (1 + (q[2] - 1) * k)); } };
      for (const c of land.crowds) c.list.forEach((d, q) => { if (way.some(([x, y, z]) => Math.hypot(d.x - x, d.z - z) < 7.5 * d.scale && y < d.y + 18 * d.scale)) c.matrices.fill(0, q * 16, q * 16 + 15); });
      for (const c of land.crowds) { c.nearest = 0; c.meshes.forEach((m, q) => { m.count = q ? 0 : c.list.length; m.visible = !q; }); const m = c.meshes[0].instanceMatrix; m.array.set(c.matrices); m.clearUpdateRanges(); m.needsUpdate = true; c.update = () => {}; if (c.bow) c.bow = () => {}; }
      land.grass.update = () => {}; [land.grass.mesh, land.grass.thin, land.grass.stones].forEach((m) => (m.visible = false));
      const soil = land.soil.update.bind(land.soil); land.soil.update = (c) => soil(c, () => 0);
      const upd = land.update.bind(land); land.update = (c, f, time, ...r) => upd(c, f, 60, ...r);
      v.creatures.update = () => {}; v.creatures.root.scale.setScalar(1e-4); v.creatures.root.visible = false;
      if (isle.giant) { const body = v.totem.root.children[0], G = new body.constructor(); G.add(body); v.scene.add(G); const [x, z, size] = isle.giant, yaw = isle.look; G.position.set(x, g.land(x, z) - 1, z); G.scale.setScalar(size); G.rotation.y = yaw;
        const u = v.totem.update.bind(v.totem); v.totem.update = (q, ...r) => { u({ ...q, keen: 1, belly: 100, near: undefined }, ...r); G.traverse((o) => { o.layers.enable(0); o.frustumCulled = false; if (o.isSkinnedMesh) { o.onBeforeRender = () => {}; o.castShadow = true; } }); G.updateMatrixWorld(true); };
        for (const c of land.crowds) c.list.forEach((d, q) => { if (Math.hypot(d.x - x, d.z - z) < size * 0.62) { c.matrices.fill(0, q * 16, q * 16 + 15); c.meshes[0].instanceMatrix.array.fill(0, q * 16, q * 16 + 15); } }); }
      // One sheet of sea for the whole picture, finest at the pier: it does not follow the camera.
      { const W = v.sea.water, axis = (mid) => { const a = []; for (let x = -1400; x < 1400;) { a.push(x); const off = Math.abs(x + 0.01 - mid), far = Math.abs(x); x += last && off < 34 ? 0.5 : last && off < 60 ? 1 : far < 288 ? 3 : 40; } return a; }, X = axis(B.x), Z = axis(B.z), pos = new Float32Array(X.length * Z.length * 3), nor = pos.slice(), ix = [];
        Z.forEach((z, j) => X.forEach((x, i) => { const q = (j * X.length + i) * 3; pos[q] = x; pos[q + 2] = z; nor[q + 1] = 1; if (i && j) { const d = j * X.length + i, c = d - 1, b = d - X.length, a = b - 1; ix.push(a, c, b, b, c, d); } }));
        const old = W.geometry, Geo = land.soil.mesh.geometry.constructor, g2 = new old.constructor(); g2.setAttribute('position', new Attr(pos, 3)); g2.setAttribute('normal', new Attr(nor, 3)); g2.setIndex(new Attr(new Uint32Array(ix), 1)); g2.userData.rings = []; W.geometry = g2; W.frustumCulled = false; W.onBeforeRender = () => {}; W.onAfterRender = () => {};
        // From high up the small ripples are smaller than a dot and make a grid. There the sea has wide slow swells that never repeat, instead.
        const mat = W.material, was = mat.onBeforeCompile; mat.onBeforeCompile = function (sh, ...r) { was.call(this, sh, ...r); window.SEADONE = 1; const put = (a, b) => { if (!sh.fragmentShader.includes(a)) window.SEAFAULT = (window.SEAFAULT ?? '') + a; sh.fragmentShader = sh.fragmentShader.replace(a, b); };
          put('open = swellAt(at)', 'calm = 1.0 - smoothstep(35.0, 130.0, length(vViewPosition)); shoal = max(calm, 1.0 - smoothstep(3.0, 14.0, s)); open = swellAt(at) * calm');
          put('vec2 ripples = (r1.ba - 0.5) * 0.34;', 'r1 = mix(vec4(0.5), r1, calm); vec2 ripples = (r1.ba - 0.5) * 0.34;');
          put('slope += ripples *', 'slope += (1.0 - calm) * wide(at); slope += ripples *');
          sh.fragmentShader = sh.fragmentShader.replace(/texture2D\(\s*spume,/g, 'spray('); put('uniform sampler2D spume;', 'uniform sampler2D spume; float calm = 1.0, shoal = 1.0; vec4 spray(vec2 p) { return mix(vec4(0.5), texture2D(spume, p), shoal); }');
          put('diffuseColor.a = max(diffuseColor.a, mirror);', 'diffuseColor.a = max(max(diffuseColor.a, mirror), (1.0 - calm) * smoothstep(2.0, 16.0, s));'); put('+ 0.14 * drained;', '+ 0.14 * drained + 0.05 * (1.0 - calm); vec2 shred = (vec2(wn(at / vec2(7.0, 3.2) + time * 0.25), wn(at.yx / vec2(3.6, 8.0) - time * 0.22 + 31.0)) + 0.6 * vec2(wn(at.yx / vec2(2.6, 5.0) + 7.0 + time * 0.3), wn(at / vec2(2.8, 4.4) + 77.0 - time * 0.3)) - 0.8) * 0.5 * (1.0 - calm); fine += shred;'); put('* (1.0 - drained) * smoothstep(0.0, 2.0, s) + moonlit * 0.6)', '* (1.0 - drained) * smoothstep(0.0, 2.0, s) * mix(0.55, 1.0, calm) + moonlit * mix(0.25, 0.6, calm))'); put('exp(-away * 0.009)', 'exp(-away * mix(0.0035, 0.009, calm))');
          put('void main() {', `float wh(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
            float wn(vec2 p) { vec2 c = floor(p), f = p - c; f = f * f * (3.0 - 2.0 * f); return mix(mix(wh(c), wh(c + vec2(1, 0)), f.x), mix(wh(c + vec2(0, 1)), wh(c + 1.0), f.x), f.y); }
            float wf(vec2 p) { mat2 m = mat2(0.8, 0.6, -0.6, 0.8); float a = wn(p / vec2(34.0, 15.0) + time * 0.05); p = m * p; a += 0.5 * wn(p / vec2(15.0, 7.0) - time * 0.09); p = m * p; return a + 0.26 * wn(p / vec2(8.0, 4.0) + time * 0.13); }
            vec2 wide(vec2 p) { float a = wf(p); return vec2(wf(p + vec2(1.5, 0.0)) - a, wf(p + vec2(0.0, 1.5)) - a) * 0.5; }
            void main() {`); };
        mat.customProgramCacheKey = () => 'film sea'; mat.needsUpdate = true;
        const upsea = v.sea.update.bind(v.sea); v.sea.update = (time, x, z, ...r) => { upsea(time, last ? B.x : isle.c[0], last ? B.z : isle.c[1], ...r); W.position.set(0, 0, 0); W.updateMatrixWorld(); }; }
      // One shadow of the whole island, drawn once. The moon stands higher than in play.
      { let n = 0; v.scene.traverse((m) => { const u = m.material?.uniforms; if (u?.haze && u.moon && u.tile) { u.moon.value = u.moon.value.clone().set(0, 1, 0); n++; } }); window.SKY = n; }
      const moon = v.moon, sh = moon.shadow; Object.assign(sh.camera, { left: -245, right: 245, top: 245, bottom: -245, near: 10, far: 900 }); sh.camera.updateProjectionMatrix(); sh.mapSize.setScalar(8192); sh.map?.dispose(); sh.map = null; sh.normalBias = 0.12; sh.bias = -0.0006; window.shade = () => { sh.autoUpdate = false; sh.needsUpdate = true; };
      const lit = v.placeLights.bind(v); v.placeLights = (...x) => { lit(...x); const s = window.S; if (!s) return; tint(s.high); moon.position.set(isle.c[0] - 0.43 * 420, 0.62 * 420, isle.c[1] - 0.655 * 420); moon.target.position.set(isle.c[0], 0, isle.c[1]); moon.updateMatrixWorld(); moon.target.updateMatrixWorld(); moon.intensity *= s.moon; v.ambient.intensity *= s.fill; };
      Object.defineProperty(v.camera, 'far', { get: () => 1500, set() {} }); Object.defineProperty(v.camera, 'near', { get: () => window.S?.near ?? 0.1, set() {} });
      const render = v.render.bind(v); v.render = (eyes, me, p, dt, time, real) => { const s = window.S; if (!s) return render(eyes, me, p, dt, time, real); v.still = { from: s.from, to: s.to, fov: s.fov, film: s.film, air: s.air, far: true }; return render(eyes, me, p, dt, 59 + s.t * 0.7, real); };
      return { who: w.players.map((p) => [p.role, p.bot, p.lantern]), sky: window.SKY, moved: window.MOVED, whole: window.WHOLE, trees: land.crowds.reduce((n, c) => n + c.list.length, 0), boat: B };
    }, [map === 229, JSON.parse(o('spots', '[[18.6,0.2],[15.9,1.3],[14.3,0.4],[21.3,0.8]]')), { ...ISLES[map], look: (() => { const q = cam((a + b) / 2, ISLES[map].c); return Math.atan2(q.from[0] - q.to[0], q.from[2] - q.to[2]); })() }, map === 229 ? Array.from({ length: 200 }, (_, i) => cam(3.5 + i / 40, ISLES[map].c).from) : [], JSON.parse(o('acts', '[]'))]);
    if (map === 229 && Math.hypot(info.boat.x - L.x, info.boat.z - L.z) > 0.3) throw new Error('other island: ' + JSON.stringify(info));
    if (M > 1) { await page.evaluate(() => (window.OWN = window.game().view.placeLights)); await page.evaluate(`(${adder})()`); if (map === 229) await page.evaluate(() => (window.game().view.placeLights = window.OWN)); }
    // Once through without a picture, so that shaders, textures and far trees are there; then wait for what still comes.
    const go = Array.from({ length: 14 }, (_, i) => pose(a + ((b - a) * i) / 13, map));
    for (let n = 0; n < 2; n++) { for (const s of [...go, go[0]]) { await page.evaluate((s) => (window.S = s), s); await page.waitForTimeout(110); } }
    await page.waitForFunction(() => { const n = window.game().view.renderer.info.programs.length + ':' + window.game().view.renderer.info.memory.textures; const q = (window.Q ??= { n: '', k: 0 }); q.k = q.n === n ? q.k + 1 : 0; q.n = n; return q.k > 8; }, null, { polling: 100 }).catch(() => say(map, 'never quiet'));
    await page.evaluate((s) => { window.S = s; window.film.start(); }, go[0]);
    for (let i = 0; !(await page.evaluate(() => window.film.draws.length)); i++) { if (i > 200) throw new Error('no pictures'); await page.waitForTimeout(50); }
    await page.evaluate(() => { for (let i = 0; i < 24; i++) { window.stand?.(); window.film.step(1000 / 60); } window.shade(); window.film.step(1000 / 60); }); say(map, 'ready', JSON.stringify(info));
    const t1 = Date.now();
    for (const time of times) {
      // What is not wanted is only stepped through, so that people and sea are where they were in the first take.
      if (time < +o('from', 0) - 1e-6) { await page.evaluate(([s, ms]) => { window.act?.(s.t); window.S = s; window.film.skip = true; window.film.step(ms); }, [pose(time, map), 1000 / fps]); continue; }
      const n = String(Math.round(time * fps)).padStart(4, '0'), file = join(out, at ? `${map}-${time}.jpg` : `${n}.png`), list = Array.from({ length: M }, (_, i) => pose(time + (i / M) * (shutter / fps), map));
      if (M > 1) { await page.evaluate(([list, rest, part]) => { const F = window.FILMING, f = window.film; window.act?.(list[0].t); F.begin(); list.forEach((s) => { window.S = { ...s, ...F.lensed(s, { blur: 0 }) }; f.skip = false; f.step(part); F.take(); }); F.develop(); f.skip = true; f.step(rest); }, [list, (1000 / fps) * (1 - shutter), (1000 / fps) * shutter / M]); }
      else await page.evaluate(([s, ms, many]) => { for (let i = 0; i < many; i++) { window.S = s; window.film.step(ms); } }, [list[0], 1000 / fps, at ? 6 : 1]);
      await page.screenshot(at ? { path: file, type: 'jpeg', quality: 88 } : { path: file });
    }
    say(map, await page.evaluate(() => window.SEAFAULT ?? (window.SEADONE ? 'sea ok' : 'SEA NOT PATCHED')), times.length, 'pictures', ((Date.now() - t1) / times.length).toFixed(0), 'ms each');
  } catch (e) { throw e; }
  await context.close().catch(() => {});
}
const queue = [...jobs]; await Promise.all(Array.from({ length: +o('pages', 3) }, async () => { while (queue.length) await shoot(queue.shift()); }));
await browser.close(); process.exit(0);
