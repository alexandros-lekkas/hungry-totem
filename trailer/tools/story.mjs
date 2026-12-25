/**
 * The story camera. The game draws every picture itself; one picture of the film is the sum of `moments` of them, each a little later and from another place in the lens, so blur, focus and smooth edges are real.
 *   node trailer/tools/story.mjs s1,s4 [--mode look|draft|final] [--at 1.2,3.4] [--from 0 --to 3] [--tall] [--fps 24] [--moments 24] [--plain] [--out dir]
 * look: single pictures at the seconds of --at. draft: 960x540. final: 1920x1080, and as jpg in out/frames/. plain: without the light of light.mjs. Shots are files in trailer/scenes/, see README.md.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { OUT, open } from './lib.mjs';
import { acting } from './act.mjs';
import { stage } from './stage.mjs';
import { lit } from './light.mjs';
import { adder } from './adder.mjs';
const args = process.argv.slice(2), opt = (n, or) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : or);
const mode = opt('mode', 'look'), tall = args.includes('--tall'), fps = Number(opt('fps', 24)), size = Number(opt('size', mode === 'draft' ? 0.5 : 1));
const [width, height] = (tall ? [1080, 1920] : [1920, 1080]).map((v) => Math.round((v * size) / 2) * 2);
const moments = Number(opt('moments', mode === 'draft' ? 8 : 24));
const out = resolve(opt('out', join(OUT, 'story'))); mkdirSync(out, { recursive: true });
const { browser, begin } = await open({ width, height, source: true });
let bad = 0, page;
for (const name of args[0].split(',')) {
  const began = Date.now(), tag = name + (tall ? '-tall' : '');
  try {
    const { default: scene, sets = () => {} } = await import(`../scenes/${name}.mjs`), shot = args.includes('--plain') ? scene : lit(name, scene);
    page = await begin({ width, height, map: Number(opt('map', shot.map ?? 7)), look: shot.look, looks: shot.looks, escape: shot.escape, ask: shot.ask ?? '', seed: shot.seed, role: shot.role });
    await page.evaluate(`(${sets})()`);
    await page.evaluate(`(${stage})()`);
    await page.evaluate(`(${acting})()`);
    await page.evaluate(`(${adder})()`);
    // The hands that make signs are a file of their own: have it here before anybody lifts a thumb.
    await page.evaluate(async () => { const { openHand } = await import('/src/render/signs.ts'); for (let i = 0; !openHand(); i++) { if (i > 300) throw new Error('no hands for signs'); await new Promise((done) => setTimeout(done, 100)); } });
    const said = await page.evaluate(`(() => { window.film.start(); window.tall = ${tall}; crew.begun = t.world().time; return (${shot.setup})(); })()`);
    if (said) console.log(name, JSON.stringify(said));
    // The game's next picture may still lie with the browser. Until it is with us nothing is drawn and no ending begins, however far the match runs.
    for (let i = 0; !(await page.evaluate(() => window.film.draws.length)); i++) { if (i > 400) throw new Error('the game asks for no pictures'); await new Promise((r) => setTimeout(r, 50)); }
    // A shot that says `rel` counts its seconds from the end of `pre`.
    const zero = shot.rel ? shot.pre ?? 0 : 0;
    await page.evaluate(([tall, zero]) => {
      const F = window.ADDER, v = window.game().view, TICK = 1000 / 60;
      const mix = (a, b, k) => typeof a === 'number' && typeof b === 'number' ? a + (b - a) * k : Array.isArray(a) && Array.isArray(b) ? a.map((x, i) => mix(x, b[i] ?? x, k)) : a && b && typeof a === 'object' && typeof b === 'object' ? Object.fromEntries(Object.keys({ ...a, ...b }).map((n) => [n, n in a && n in b ? mix(a[n], b[n], k) : a[n] ?? b[n]])) : k < 0.5 ? a : b;
      const now = (s) => {
        const cam = window.cam(s, tall); if (cam.play) { cam.from ??= v.camera.position.toArray(); cam.to ??= v.camera.getWorldDirection(v.camera.position.clone()).add(v.camera.position).toArray(); } const look = { ...(window.look?.(s, tall) ?? {}) };
        look.focus = cam.focus ?? look.focus; look.blur = cam.blur ?? look.blur;
        if (look.focus === undefined) look.focus = Math.hypot(...cam.to.map((x, i) => x - cam.from[i]));
        // A light may say where it stands as the camera sees it: `turn` 0 at the camera, 90 to the right of the picture, 180 behind whom it lights.
        look.lights = (look.lights ?? []).map((l) => {
          if (!l || l.from) return l;
          const on = l.on ?? (Array.isArray(look.focus) ? look.focus : cam.to), a = Math.atan2(cam.from[0] - on[0], cam.from[2] - on[2]) + ((l.turn ?? 150) * Math.PI) / 180, e = ((l.up ?? 30) * Math.PI) / 180, far = l.far ?? 8;
          return { ...l, to: on, from: [on[0] + Math.sin(a) * Math.cos(e) * far, on[1] + Math.sin(e) * far, on[2] + Math.cos(a) * Math.cos(e) * far] };
        });
        return { cam, look };
      };
      // The game's own show after a match would come between us and the ending.
      const quiet = () => { const e = window.game().ending; if (e && !e.quiet) Object.assign(e, { quiet: true, step: () => false, prepare: async () => {} }); };
      // When the boat left and when the picture of it began, for the log: shots of the ending hang on it.
      const past = window.past = [], told = []; let phase = '', on = false; const note = (s) => { const w = t.world(), f = v.finale; if (w.phase !== phase) past.push([w.phase, +s.toFixed(2), +w.sailing.toFixed(2)]); if (f.on !== on) past.push(['ending ' + f.on, +s.toFixed(2)]); phase = w.phase; on = f.on; w.players.forEach((p, i) => { const now = [p.hp, p.windup > 0, p.swings]; ['hearts', 'windup', 'swings'].forEach((n, j) => { if (told[i]?.[j] !== undefined && told[i][j] !== now[j]) past.push([`${i} ${n} ${now[j]}`, +s.toFixed(2)]); }); told[i] = now; }); };
      const c = window.cine = { s: 0, part: 0 };
      // The match runs in steps of 1/60 s; people are drawn between two steps, and so are camera and light.
      c.set = (s) => { s -= zero; quiet(); note(s); crew.each?.(s); window.act.at(s); c.was = c.is ?? now(s); c.is = now(s); };
      c.move = (ms, draw) => {
        while (ms > 1e-6) {
          if (c.part >= TICK - 1e-6) { c.part = 0; c.s += TICK / 1000; c.set(c.s); }
          const go = Math.min(ms, TICK - c.part); c.part += go; ms -= go;
          const k = c.part / TICK, m = mix(c.was, c.is, k);
          // The game's ending puts people back on its own marks at every picture: the scene has to have the last word each time, too.
          // Not in play: there it is part of the match, once a step.
          if (!m.cam.play) crew.each?.(c.s - zero + c.part / 1000);
          window.LOOK = m.look; const seen = draw && ms <= 1e-6; v.still = m.cam.play ? undefined : seen ? F.lensed(m.cam, m.look) : m.cam;
          window.film.skip = !seen;
          window.film.step(go);
          if (seen) F.take();
        }
        window.film.css(0);
      };
      // In play the player's turn comes once a step, but people are drawn between two steps: the camera turns between them too, or a fast look back shows everything two or three times.
      if (window.cam(0, tall).play) {
        const { controls, session } = window.game(), frame = session.frame.bind(session); let k = 1; session.frame = (alpha, ...r) => { k = alpha; return frame(alpha, ...r); };
        for (const n of ['yaw', 'pitch']) { let was = controls[n], is = was;
          Object.defineProperty(controls, n, { configurable: true, get: () => was + Math.atan2(Math.sin(is - was), Math.cos(is - was)) * k, set: (x) => { was = is; is = x; } });
        }
      }
      // Shadows, hair and plants settle before anybody moves.
      const { cast, each } = crew, w = t.world(), sailing = w.sailing;
      crew.cast = {}; if (sailing) w.sailing = 25;
      c.is = undefined; c.set(0); v.still = c.is.cam.play ? undefined : c.is.cam; window.LOOK = c.is.look;
      F.begin();
      for (let i = 0; i < 30; i++) { if (!c.is.cam.play) each?.(-zero); window.act.at(-zero); window.film.frame(2, i > 27); }
      if (sailing) w.sailing = sailing;
      crew.cast = cast; crew.begun = w.time + zero; t.sim().events.length = 0; window.heard = []; window.t0 = performance.now();
      c.s = 0; c.part = 0; c.is = undefined; c.set(0);
    }, [tall, zero]);
    const pre = shot.pre ?? 0, look = opt('at');
    // A shot's `piece: [from, seconds]` with --piece draws only what the film uses, and one picture more.
    const piece = args.includes('--piece') && shot.piece, first = piece ? Math.floor(piece[0] * fps + 1e-6) : 0;
    const wanted = piece ? Array.from({ length: Math.ceil(piece[1] * fps - 1e-6) + 1 }, (_, i) => (first + i) / fps) : look ? look.split(',').map(Number) : Array.from({ length: Math.round((Number(opt('to', shot.sec)) - Number(opt('from', 0))) * fps) }, (_, i) => Number(opt('from', 0)) + i / fps);
    const shutter = shot.shutter ?? 0.5, dir = look ? out : join(out, tag); mkdirSync(dir, { recursive: true });
    let at = 0; // seconds of the shot that have passed, `pre` included
    for (const [i, s] of wanted.entries()) {
      const open = pre + s;
      await page.evaluate(([gap, moments, step]) => {
        const c = window.cine, F = window.ADDER;
        while (gap > 1e-6) { const go = Math.min(gap, 1000 / 60); c.move(go, false); gap -= go; }
        F.begin();
        for (let k = 0; k < moments; k++) c.move(step, true);
        F.develop(window.game().view.renderer);
      }, [(open - at) * 1000, moments, (shutter * 1000) / fps / moments]);
      at = open + shutter / fps;
      await page.screenshot({ path: look ? join(dir, `${tag}-${s}.png`) : join(dir, `${String(Math.round(s * fps)).padStart(4, '0')}.png`), type: 'png' });
      if (args.includes('--probe')) console.log('probe', Math.round(s * fps), await page.evaluate(() => { const v = window.game().view, r = (x) => +x.toFixed(1), me = t.world().players[0]; return JSON.stringify({ me: [r(me.x), r(me.y), r(me.z), r(me.yaw)], lamps: v.lights.map((l) => [r(l.position.x), r(l.position.y), r(l.position.z), r(l.intensity), l.color.getHexString(), r(l.distance)]), glare: v.glare.map((g) => [r(g.x), r(g.y), r(g.z), +g.power.toFixed(4)]), red: r(v.red), exp: +v.renderer.toneMappingExposure.toFixed(3) }); }));
      if (i === 0) console.log(tag, 'first picture after', Math.round((Date.now() - began) / 1000), 's');
    }
    console.log(tag, 'phases', JSON.stringify(await page.evaluate(() => window.past)));
    { const l = await page.evaluate(() => window.past), over = l.find((x) => x[0] === 'over'), seen = l.find((x) => x[0] === 'ending true'); if (over && (!seen || seen[1] - over[1] > 0.1)) throw new Error('the ending began too late: draw it again'); }
    console.log(tag, wanted.length, 'pictures', Math.round((Date.now() - began) / 1000), 's');
    // The pictures the film is joined from.
    if (!look && mode === 'final') { const to = join(OUT, 'frames', tag); rmSync(to, { recursive: true, force: true }); mkdirSync(to, { recursive: true }); execFileSync('mogrify', ['-path', to, '-format', 'jpg', '-quality', '96', '-sampling-factor', '1x1', join(dir, '*.png')]); }
    if (!look) writeFileSync(join(out, `${tag}.json`), JSON.stringify({ fps, heard: await page.evaluate(() => window.heard.map((h) => ({ ...h, t: (h.t - window.t0) / 1000 }))) }));
  } catch (e) { bad = 1; console.log(name, 'FAILED', e.message.slice(0, 600)); }
  // Also after a mistake: pages left open fill the card's memory.
  await page?.context().close().catch(() => {}); page = undefined;
}
await browser.close();
process.exit(bad);
