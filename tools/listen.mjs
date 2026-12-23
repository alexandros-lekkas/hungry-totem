/**
 * Records parts of the game to wav files and draws what is in them, since scripts cannot hear.
 *   node tools/listen.mjs [scene,scene,...] [--out dir] [--map 7] [--seed 3]
 *   --talk -26,6  a friend speaks there, that loud (dB, metres), and is saved apart: NAME.voice.f32, 48000 a second
 *   --seconds 230  longer or shorter than the scene says
 *   --side 4      so many scenes at a time
 *   --phone       as a phone plays it
 * Does not use the graphics card. --list prints the scenes.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { serve } from './serve.mjs';

const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
const talk = opt('talk')?.split(',').map(Number);
const temp = mkdtempSync(join(tmpdir(), 'totem-listen-'));
await build({ configFile: false, publicDir: false, logLevel: 'error', build: { outDir: temp, emptyOutDir: true, target: 'es2023', minify: false, rolldownOptions: { input: 'listen.html' } } });
const url = await serve(temp);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-gpu'] });
const open = async () => {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 600)));
  page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log('console', m.text().slice(0, 600)));
  return page;
};
const names = await (async () => { const page = await open(); await page.goto(`${url}/listen.html`); await page.waitForFunction(() => window.scenes); return page.evaluate(() => window.scenes); })();
if (args.includes('--list')) { console.log(names.join('\n')); await browser.close(); process.exit(0); }
const wanted = args[0] && !args[0].startsWith('--') ? args[0].split(',') : names;
const sh = (...a) => spawnSync('ffmpeg', ['-y', '-hide_banner', ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });

async function one(name, page) {
  await page.goto(`${url}/listen.html`);
  await page.waitForFunction(() => window.record);
  const from = Date.now();
  const r = await page.evaluate(([n, m, s, t, p, l]) => window.record(n, m, s, t, p, l), [name, Number(opt('map', 7)), Number(opt('seed', 3)), talk && { mic: talk[0], far: talk[1] }, args.includes('--phone'), Number(opt('seconds', 0))]);
  const side = (s) => new Float32Array(Uint8Array.from(Buffer.from(s, 'base64')).buffer);
  const [L, R] = [side(r.left), side(r.right)];
  const wav = Buffer.alloc(44 + L.length * 4);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + L.length * 4, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(r.rate, 24); wav.writeUInt32LE(r.rate * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(L.length * 4, 40);
  let [peak, bad, clipped, click, clickAt] = [0, 0, 0, 0, 0];
  for (let i = 0; i < L.length; i++) {
    for (const [c, x] of [[0, L], [1, R]]) {
      const v = x[i];
      if (!Number.isFinite(v)) bad++;
      peak = Math.max(peak, Math.abs(v));
      if (Math.abs(v) >= 0.999) clipped++;
      // A click is a jump out of nowhere: a big second difference where it was quiet a moment ago.
      if (i > 300) { const jump = Math.abs(v - 2 * x[i - 1] + x[i - 2]); const calm = Math.abs(x[i - 40]) + Math.abs(x[i - 90]) + Math.abs(x[i - 200]) + 0.004; if (jump / calm > click && jump > 0.02) { click = jump / calm; clickAt = i / r.rate; } }
      wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 4 + c * 2);
    }
  }
  const file = join(out, `${name}.wav`);
  writeFileSync(file, wav);
  writeFileSync(join(out, `${name}.json`), JSON.stringify({ silent: r.silent, labels: r.labels, played: r.played, track: r.track, groups: r.groups, squeeze: r.squeeze, stats: r.stats }));
  if (talk) writeFileSync(join(out, `${name}.voice.f32`), Buffer.from(r.voice, 'base64'));
  // Loudness over time, ten times a second.
  const log = sh('-i', file, '-filter_complex', 'ebur128=peak=true', '-f', 'null', '-').stderr;
  const m = [...log.matchAll(/t:\s*([\d.]+)\s+TARGET.*?M:\s*(-?[\d.]+|nan)\s+S:\s*(-?[\d.]+|nan)/g)].map((x) => [Number(x[1]), Number(x[2])]).filter((x) => x[1] > -100);
  const sum = log.slice(log.lastIndexOf('Summary'));
  const get = (re) => sum.match(re)?.[1];
  const levels = m.map((x) => x[1]).sort((a, b) => a - b);
  const at = (q) => levels[Math.floor((levels.length - 1) * q)];
  console.log(`${name}: ${r.seconds} s, integrated ${get(/I:\s*(-?[\d.]+)/)} LUFS, range ${get(/LRA:\s*(-?[\d.]+)/)} LU, true peak ${get(/Peak:\s*(-?[\d.]+)/)} dBFS, momentary 5/50/95/max ${at(0.05)}/${at(0.5)}/${at(0.95)}/${at(1)}, sample peak ${peak.toFixed(3)}, clipped ${clipped}, bad ${bad}, sharpest jump ${click.toFixed(1)} at ${clickAt.toFixed(2)} s, voices most ${r.stats?.most} stolen ${r.stats?.stolen} played ${r.stats?.played}, main thread ${(r.spent / r.seconds).toFixed(2)} ms a second, took ${((Date.now() - from) / 1000).toFixed(0)} s`);
  if (args.includes('--bare')) return;
  // Picture: spectrogram with the loudness and the names of what happened under it.
  const W = 1800;
  const x = (t) => (t / r.seconds) * W;
  const y = (db) => 20 + (Math.min(0, Math.max(-60, db)) / -60) * 180;
  let rows = [];
  const marks = r.labels.filter((l) => l[1]).map(([t, l]) => {
    let row = rows.findIndex((end) => end < x(t) - 4);
    if (row < 0) row = rows.length;
    if (row > 11) return '';
    const word = l.slice(0, 34).replace(/[&<>]/g, '');
    rows[row] = x(t) + word.length * 6.6;
    return `<line x1="${x(t)}" x2="${x(t)}" y1="0" y2="${214 + row * 13}" stroke="#ffffff22"/><text x="${x(t) + 2}" y="${222 + row * 13}" fill="#ffd9a0" font-size="11">${word}</text>`;
  }).join('');
  const far = r.track.filter((q) => q.killer !== undefined).map((q) => `${x(q.t)},${20 + Math.min(60, q.killer) * 3}`).join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="380" style="background:#12161c;font-family:sans-serif">${[-60, -50, -40, -30, -20, -10].map((d) => `<line x1="0" x2="${W}" y1="${y(d)}" y2="${y(d)}" stroke="#ffffff18"/><text x="2" y="${y(d) - 2}" fill="#aaa" font-size="10">${d} LUFS</text>`).join('')}${Array.from({ length: Math.floor(r.seconds / 5) }, (_, i) => `<text x="${x(i * 5)}" y="12" fill="#889" font-size="10">${i * 5}s</text>`).join('')}<polyline points="${far}" fill="none" stroke="#ff5a5a" stroke-width="1.2" opacity=".8"/><polyline points="${m.map((q) => `${x(q[0]).toFixed(1)},${y(q[1]).toFixed(1)}`).join(' ')}" fill="none" stroke="#8fd0ff" stroke-width="1.3"/><text x="${W - 420}" y="12" fill="#8fd0ff" font-size="11">blue: loudness (400 ms)</text><text x="${W - 270}" y="12" fill="#ff5a5a" font-size="11">red: metres to the killer (0 top, 60 bottom)</text>${marks}</svg>`;
  sh('-loglevel', 'error', '-i', file, '-lavfi', `showspectrumpic=s=${W}x4096:legend=0:mode=combined:scale=log:fscale=log:start=40:stop=16000:drange=80:color=magma,scale=${W}:420:flags=area`, join(temp, 'spec.png'));
  const pic = await browser.newPage({ viewport: { width: W, height: 800 } });
  await pic.setContent(`<body style="margin:0;background:#12161c"><img src="data:image/png;base64,${(await import('node:fs')).readFileSync(join(temp, 'spec.png')).toString('base64')}" width="${W}" height="420" style="display:block">${svg}`);
  await pic.screenshot({ path: join(out, `${name}.png`) });
  await pic.close();
}
const line = [...wanted];
await Promise.all(Array.from({ length: Math.min(line.length, Number(opt('side', 1))) }, async () => { const page = await open(); for (let name; (name = line.shift()); ) await one(name, page); }));
await browser.close();
rmSync(temp, { recursive: true, force: true });
process.exit(0);
