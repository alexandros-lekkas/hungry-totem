/**
 * Does everybody's skin follow their bones? Fails (exit 1) when it does not.
 *   node tools/rig.mjs [body,body,...] [--moves a,b] [--root dir] [--json file] [--worst 6]   numbers, no browser
 *   node tools/rig.mjs pictures [body,...] --out dir [--bones] [--root dir] [--poses a,b]      set poses from three sides
 *   node tools/rig.mjs [body,...] --sketch --out dir [--shots move@2.1,...] [--close elbow] [--bones]   rough pictures, no graphics card
 *   node tools/rig.mjs weigh [body,...]                                                     the weights again, for bodies already made
 * Limits: limbs keep their length within 1%, 95% of all triangles stay under 1.25 times their length, none over 1.8,
 * hands and shins sink no deeper than 4 cm into the body, what is held no deeper than 3 cm,
 * and no skin folds over onto itself.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';

const LIMITS = { limb: 0.01, stretch: 1.25, worst: 1.8, sunk: 0.04, held: 0.03, folds: 0 };
const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const root = resolve(opt('root', '.'));
const words = args.filter((a, i) => !a.startsWith('--') && !['--root', '--json', '--moves', '--worst', '--out', '--poses', '--one', '--shots', '--close', '--size'].includes(args[i - 1]));
const ALL = ['0', '1', '2', '3', '4', '5', '6', '7', 'fisherman', 'clown', 'hermit'];

if (args.includes('--one')) {
  // Paint and simpler shapes do not change how anybody moves.
  const blank = () => new Proxy(() => {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(4) : blank()), set: () => true, apply: () => blank() });
  globalThis.window ??= globalThis;
  globalThis.location ??= { search: '', href: 'http://none/', origin: 'http://none' };
  globalThis.localStorage ??= { getItem: () => null, setItem() {} };
  // Clothes are painted by a worker in the game: here it hands back one white spot at once. What unpacks bodies does not load, so the page does it.
  globalThis.Worker ??= class { postMessage(key) { setTimeout(() => (typeof key === 'string' ? this.onmessage({ data: { key, picture: { width: 1, height: 1, data: new Uint8ClampedArray(4) } } }) : this.onerror?.())); } };
  globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
  globalThis.document = { createElement: () => ({ width: 1, height: 1, style: {}, getContext: blank, addEventListener() {} }), createElementNS: () => ({ style: {}, addEventListener() {} }), addEventListener() {}, body: { dataset: {} } };
  globalThis.fetch = async (url) => new Response(await readFile(join(root, 'src/people', String(url).split('/').pop().replace(/-[\w-]{8}\.bin/, '.bin').split('?')[0])));
  const { check, sketch, posesOf } = await import(join(opt('one'), 'rig.mjs'));
  if (args.includes('--sketch')) {
    const { spawnSync } = await import('node:child_process');
    const shots = opt('shots') ? opt('shots').split(',').map((s) => [s.split('@')[0], Number(s.split('@')[1] ?? 2)]) : posesOf(words[0]);
    const { w, h, rgb } = await sketch(words[0], shots, { bones: args.includes('--bones'), close: opt('close', ''), size: Number(opt('size', 300)) });
    const file = join(resolve(opt('out', 'out')), `${words[0]}${opt('close') ? `-${opt('close')}` : ''}${args.includes('--bones') ? '-bones' : ''}.jpg`);
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', '-', '-q:v', '3', file], { input: Buffer.from(rgb.buffer) });
    if (r.status) throw new Error(String(r.stderr));
    console.log(JSON.stringify(file));
    process.exit(0);
  }
  console.log(JSON.stringify(await check(words[0], (opt('moves', '')).split(',').filter(Boolean))));
  process.exit(0);
} else if (words[0] === 'pictures') {
  await (await import("./rig-pictures.mjs")).default(words.slice(1).join(",").split(",").filter(Boolean), root, opt, args);
} else if (words[0] === 'weigh') {
  const list = words.slice(1).join(',').split(',').filter(Boolean);
  await (await import('./rig-weigh.mjs')).default(list.length ? list : ALL, root);
} else {
  const out = mkdtempSync(join(tmpdir(), 'totem-rig-'));
  try {
    await build({ root, configFile: false, logLevel: 'error', resolve: { extensions: ['.ts', '.mjs', '.js', '.json'] }, build: { ssr: join(root, 'tools/rig.ts'), outDir: out, emptyOutDir: true, target: 'es2023', rollupOptions: { output: { entryFileNames: 'rig.mjs' } } }, ssr: { noExternal: true } });
    const todo = (words.length ? words.join(',').split(',') : ALL).slice();
    const order = todo.slice();
    const done = {};
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let who = todo.shift(); who; who = todo.shift()) done[who] = await new Promise((ok, no) => {
        let text = ''; let wrong = '';
        const child = spawn(process.execPath, [process.argv[1], who, '--one', out, ...args.filter((a) => !words.includes(a))], { stdio: ['ignore', 'pipe', 'pipe'] });
        child.stdout.on('data', (d) => (text += d));
        child.stderr.on('data', (d) => (wrong += d));
        child.on('exit', (code) => (code ? no(new Error(`${who}: ${wrong.slice(0, 1500)}`)) : ok(JSON.parse(text.trim().split('\n').pop()))));
      });
    }));
    if (args.includes('--sketch')) { console.log(Object.values(done).join('\n')); rmSync(out, { recursive: true, force: true }); process.exit(0); }
    let bad = 0;
    const flag = (v, most) => (v > most ? (bad++, '!') : ' ');
    const cm = (v) => (v * 100).toFixed(1).padStart(6);
    console.log(`${'body'.padEnd(11)}  limb %   95% of skin  worst    over 1.8   sunk cm  held cm   folds`);
    for (const who of order) {
      const { stretch, tris, lines } = done[who];
      const top = (k) => lines.reduce((a, b) => (b[k] > a[k] ? b : a));
      const [limb, worst, sunk, held, many, folds] = ['limb', 'worst', 'sunk', 'held', 'many', 'folds'].map(top);
      console.log(`${who.padEnd(11)} ${cm(limb.limb)}${flag(limb.limb, LIMITS.limb)}  ${stretch.toFixed(2).padStart(8)}${flag(stretch, LIMITS.stretch)} ${worst.worst.toFixed(2).padStart(8)}${flag(worst.worst, LIMITS.worst)} ${String(many.many).padStart(5)}/${tris} ${cm(sunk.sunk)}${flag(sunk.sunk, LIMITS.sunk)}  ${cm(held.held)}${flag(held.held, LIMITS.held)}  ${String(folds.folds).padStart(5)}${flag(folds.folds, LIMITS.folds)}`);
      const n = Number(opt('worst', 3));
      const list = (k, most, say) => { const l = lines.filter((a) => a[k] > most).sort((a, b) => b[k] - a[k]); if (l.length && n) console.log(`    ${k} (${l.length} moves): ${l.slice(0, n).map(say).join('; ')}`); };
      list('limb', LIMITS.limb, (a) => `${a.name} ${(a.limb * 100).toFixed(0)}%`);
      list('worst', LIMITS.worst, (a) => `${a.name} ${a.worst.toFixed(2)} x${a.many} ${a.where} @${a.at.toFixed(2)}`);
      list('sunk', LIMITS.sunk, (a) => `${a.name} ${(a.sunk * 100).toFixed(1)} ${a.sunkIn}`);
      list('held', LIMITS.held, (a) => `${a.name} ${(a.held * 100).toFixed(1)} ${a.heldIn}`);
      list('folds', LIMITS.folds, (a) => `${a.name} ${a.folds} ${a.foldAt}`);
    }
    if (opt('json')) writeFileSync(opt('json'), JSON.stringify(done));
    console.log(bad ? `RIG FAILED: ${bad} limits broken` : 'RIG OK');
    process.exitCode = bad ? 1 : 0;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

