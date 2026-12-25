/**
 * The play camera: films real play as a player sees it, with the game's own camera. Every picture moves the game exactly 1/60 s, however long it takes to draw.
 *   node trailer/tools/play.mjs p1a,p3b [--every 1] [--big 1] [--sharp 1] [--out dir]
 * Writes out/play60/<shot>/0000.jpg ... (60 a second; to24.py makes the film's 24), a sheet and <shot>.json, where everybody was.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { OUT, open } from './lib.mjs';
import { acting } from './act.mjs';
import { PLAY } from '../play.mjs';
const args = process.argv.slice(2), opt = (n, or) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : or);
const names = (args[0][0] === '@' ? readFileSync(args[0].slice(1), 'utf8') : args[0]).split(/[,\s]+/).filter(Boolean);
const out = resolve(opt('out', join(OUT, 'play60'))), sub = Number(opt('sub', 1)), big = Number(opt('big', 1)); mkdirSync(out, { recursive: true });
const { browser, begin } = await open({ width: Math.round(960 * big) * 2, height: Math.round(540 * big) * 2, sharp: Number(opt('sharp', 1)) });
// Two pages side by side load while the other films.
const one = async (name, probe) => {
  const from = Date.now(), shot = PLAY[name];
  if (!shot) return console.log(name, 'NOT THERE');
  let page;
  try {
    page = await begin({ map: shot.map ?? 7, look: shot.look, looks: shot.looks, seed: shot.seed, role: shot.role, ask: shot.ask });
    await page.evaluate(`(${acting})()`);
    const said = await page.evaluate(`(() => { window.film.start(); crew.begun = t.world().time; window.game().controls.first = ${!!shot.first}; return (${shot.setup})(); })()`);
    if (said) console.log(name, JSON.stringify(said));
    // Shadows and plants settle before anybody moves.
    await page.evaluate(() => {
      const { cast, each } = crew, w = t.world(), sailing = w.sailing; crew.cast = {}; if (sailing) w.sailing = 25;
      for (let i = 0; i < 24; i++) { each?.(0); window.game().view.still = undefined; window.film.frame(2, i > 21); }
      if (sailing) w.sailing = sailing;
      window.place?.(); crew.cast = cast; crew.begun = w.time; t.sim().events.length = 0;
    });
    const pre = Math.round((shot.pre ?? 0) * 60), count = Math.round(shot.sec * 24), track = [];
    await page.evaluate((n) => { for (let i = 0; i < n; i++) { crew.each?.(i / 60); window.film.frame(1, i > n - 4); } }, pre);
    const dir = join(out, probe ? 'probe' : name); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir); const files = [];
    const step = probe ? Math.floor((count - 1) / 4) : 1;
    await page.evaluate(() => { const f = window.film; crew.clocked = (ms, draw) => { const s = t.world().time - crew.begun; crew.each?.(s); f.skip = !draw; f.step(ms); f.css(ms); }; });
    for (let i = 0; i < count; i += step) {
      // First the time the shutter is closed (one 60th at most a step), then the open part in even steps.
      const open = sub > 1 ? 1000 / 48 : 0, shut = (step * 1000) / 24 - open;
      const track1 = await page.evaluate(([shut, first]) => { crew.zero ??= window.film.t - first; const n = Math.ceil(shut / 16.7); for (let j = 0; j < n; j++) crew.clocked(shut / n, j === n - 1);
        const c = window.game().view.camera.position; return { s: (window.film.t - crew.zero) / 1000, cam: [c.x, c.y, c.z], people: t.world().players.map((p) => [p.x, p.y, p.z, p.speed, p.pose, p.hp, p.limp > 0 ? 1 : 0, p.windup].map((x) => Math.round(x * 100) / 100)) }; }, [shut, (pre / 60) * 1000]);
      track.push(track1);
      const name4 = String(files.length).padStart(4, '0');
      for (let j = 0; j < sub; j++) {
        if (sub > 1) await page.evaluate((ms) => crew.clocked(ms, true), open / sub);
        const f = join(dir, sub > 1 ? `${name4}-${j}.jpg` : `${name4}.jpg`); if (!j) files.push(f);
        await page.screenshot({ path: f, type: 'jpeg', quality: 96 });
      }
    }
    if (probe) {
      const seen = files.map((f) => Number(spawnSync('identify', ['-format', '%[fx:mean] ', f]).stdout)), tone = files.map((f) => Number(spawnSync('identify', ['-format', '%[fx:standard_deviation] ', f]).stdout));
      spawnSync('montage', [...files, '-resize', '640x', '-tile', '3x', '-geometry', '+2+2', '-background', 'black', join(out, 'probe.jpg')]);
      console.log('probe', name, files.length, 'pictures, light', seen.map((v) => v.toFixed(3)).join(' '), Math.round((Date.now() - from) / 1000), 's'); await page.context().close(); return files.length === 5 && seen.every((v) => v > 0.01) && tone.every((v) => v > 0.02);
    }
    writeFileSync(join(out, `${name}.json`), JSON.stringify(track));
    const pick = files.filter((_, i) => i % Math.max(1, Math.round(files.length / 16)) === 0).slice(0, 16);
    spawnSync('montage', [...pick, '-resize', '480x', '-tile', '4x', '-geometry', '+2+2', '-background', 'black', join(out, `${name}.jpg`)]);
    console.log(name, count, 'pictures', Math.round((Date.now() - from) / 1000), 's');
  } catch (e) { console.log(name, 'FAILED', e.message.slice(0, 500)); }
  await page?.context().close();
};
// Five pictures first: nothing right about them, no more of the turn is used.
if (args.includes('--probe') && !(await one(names[0], true))) { console.log('PROBE BAD, stopped'); await browser.close(); process.exit(1); }
for (const n of names) await one(n);
await browser.close(); process.exit(0);
