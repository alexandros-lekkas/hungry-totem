/** Bundles tools/botlab.ts with the current code and plays the matches, a few at a time (--jobs 4). All other options are passed on. */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? Number(args[args.indexOf(`--${name}`) + 1]) : other);
const here = fileURLToPath(new URL('.', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'botlab-'));
const file = join(dir, 'lab.mjs');
const { build } = await import('rolldown');
let code = await build({ input: join(here, 'botlab.ts'), platform: 'node', logLevel: 'warn', output: { file, format: 'esm', codeSplitting: false } }).then(() => 0, (e) => (console.error(e.message), 1));
if (!code) {
  const from = opt('from', 1);
  const seeds = Array.from({ length: opt('games', 8) }, (_, i) => from + i);
  const files = seeds.map((s) => join(dir, `${s}.json`));
  const done = [];
  const worker = async () => {
    for (let s = seeds.shift(); s !== undefined; s = seeds.shift()) {
      const ran = await new Promise((end) => spawn(process.execPath, [file, ...args, '--from', String(s), '--games', '1', '--json', join(dir, `${s}.json`)].filter(uniq), { stdio: 'inherit' }).on('exit', end));
      if (ran === 0) done.push(join(dir, `${s}.json`));
      else code = 1;
    }
  };
  // The later of two equal options would lose, so drop the caller's.
  function uniq(a, i, all) {
    const prev = all[i - 1];
    const last = (name) => all.lastIndexOf(name);
    if (a === '--from' || a === '--games') return last(a) === i;
    if (prev === '--from' || prev === '--games') return last(prev) === i - 1;
    return true;
  }
  await Promise.all(Array.from({ length: opt('jobs', 3) }, worker));
  if (done.length) spawnSync(process.execPath, [file, ...args, '--merge', files.filter((f) => done.includes(f)).join(',')], { stdio: 'inherit' });
}
rmSync(dir, { recursive: true, force: true });
process.exit(code);
