/**
 * Players who press anything, anywhere (test/storm.ts), on many islands.
 * The storms are dealt out to several processes at once (`--jobs`, five as in a cpu-turn), which changes nothing in them.
 *   node tools/storm.mjs [--jobs 5] [--from 0] [--count 40] [--seconds 90] [--finish 1500] [--trace]
 * Every fault says which storm and which tick. `--from <storm> --count 1 --trace` plays it again.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? Number(args[args.lastIndexOf(`--${name}`) + 1]) : other);
const [from, count] = [opt('from', 0), opt('count', 40)];
const jobs = Math.min(count, opt('jobs', 5));
const me = fileURLToPath(import.meta.url);

if (process.env.STORMS) {
  const { storm, physicsReady } = await import(pathToFileURL(process.env.STORMS).href);
  await physicsReady;
  for (let n = from + opt('part', 0); n < from + count; n += jobs) {
    const t = performance.now();
    const s = storm(n, { seconds: opt('seconds', 90), finish: opt('finish', 1500), trace: args.includes('--trace') ? console.log : undefined });
    console.log([`storm ${n}: ${s.about}, ${Math.round(s.seconds)} s, ${s.over ? 'over' : 'NOT OVER'}, ${JSON.stringify(s.seen)} [${((performance.now() - t) / 1000).toFixed(1)} s]`,
      ...s.faults.map((f) => `  FAULT ${n} at ${f.at}: ${f.what}`)].join('\n'));
  }
} else {
  const out = join(mkdtempSync(join(tmpdir(), 'storm-')), 'storm.mjs');
  const r = spawnSync('npx', ['esbuild', join(dirname(me), 'storm.ts'), '--bundle', '--format=esm', `--outfile=${out}`, '--log-level=error'], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr);
  const kinds = new Map();
  let failed = 0;
  await Promise.all(Array.from({ length: jobs }, (_, part) => new Promise((done) => {
    const child = spawn(process.execPath, [me, ...args, '--part', String(part), '--jobs', String(jobs)], { env: { ...process.env, STORMS: out }, stdio: ['ignore', 'pipe', 'inherit'] });
    let text = '';
    child.stdout.on('data', (d) => { text += d; process.stdout.write(d); });
    child.on('close', (code) => {
      if (code) failed++;
      for (const [, n, what] of text.matchAll(/FAULT (\d+) at \d+: (.*)/g)) {
        const kind = what.split(' ').slice(0, 3).join(' ');
        kinds.set(kind, [...(kinds.get(kind) ?? []), Number(n)]);
      }
      done();
    });
  })));
  for (const [kind, list] of kinds) console.log(`${list.length} x ${kind}: ${list.sort((a, b) => a - b).join(' ')}`);
  if (failed) console.log(`${failed} of ${jobs} processes broke down: this run proves nothing`);
  else if (!kinds.size) console.log(`nothing wrong in ${count} storms`);
  process.exitCode = failed || kinds.size ? 1 : 0;
}
