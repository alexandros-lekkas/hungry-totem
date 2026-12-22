/**
 * Measures how people find parts, over the same bot matches for any version of the game.
 *   node tools/finding.mjs --out a.json [--tree folder] [--from 1] [--n 20] [--seats 5] [--jobs 3] [--bare]
 *   --bare plays without clues, to compare
 *   node tools/finding.mjs --report before.json,after.json
 */
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const here = fileURLToPath(new URL('.', import.meta.url));
const mid = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const sum = (list) => list.reduce((a, b) => a + b, 0);

function report(files) {
  const sets = files.map((f) => JSON.parse(readFileSync(f, 'utf8')));
  // Only matches that every version has played.
  const id = (r) => `${r.seed}/${r.seats}`;
  const common = sets.map((s) => s.filter((r) => sets.every((o) => o.some((q) => id(q) === id(r)))));
  const rows = {
    matches: (s) => s.length,
    'someone escapes %': (s) => (100 * s.filter((r) => r.away > 0).length) / s.length,
    'crew saved %': (s) => (100 * sum(s.map((r) => r.away))) / sum(s.map((r) => r.crew)),
    'minutes, median': (s) => mid(s.map((r) => r.time / 60)),
    'all parts fitted %': (s) => (100 * s.filter((r) => r.ready).length) / s.length,
    'all parts fitted, min (matches that did)': (s) => mid(s.filter((r) => r.ready).map((r) => r.ready / 60)),
    'last part first seen, min (matches that did)': (s) => mid(s.filter((r) => r.lastSeen).map((r) => r.lastSeen / 60)),
    'some part never seen yet, s': (s) => mid(s.map((r) => r.blind)),
    'first part seen by anyone, s': (s) => mid(s.map((r) => r.saw || r.time)),
    'first part seen, each person, s': (s) => mid(s.flatMap((r) => r.sawEach.map((v) => v || r.time))),
    'first part touched by anyone, s': (s) => mid(s.map((r) => r.touch || r.time)),
    'people who touch a part %': (s) => (100 * sum(s.map((r) => r.touchedEach.filter(Boolean).length))) / sum(s.map((r) => r.touchedEach.length)),
    'people who see a part %': (s) => (100 * sum(s.map((r) => r.sawEach.filter(Boolean).length))) / sum(s.map((r) => r.sawEach.length)),
    'time with nothing going on %': (s) => (100 * sum(s.map((r) => r.empty))) / sum(s.map((r) => r.up)),
    'longest empty stretch, median, s': (s) => mid(s.flatMap((r) => r.gap)),
    'longest empty stretch, mean, s': (s) => sum(s.flatMap((r) => r.gap)) / s.flatMap((r) => r.gap).length,
    'stretches over 30 s, each match': (s) => sum(s.map((r) => r.gaps.length)) / s.length,
    'tips about parts': (s) => sum(s.map((r) => r.tips)),
    'tips untrue 40 s later %': (s) => (100 * sum(s.map((r) => r.stale))) / Math.max(1, sum(s.map((r) => r.tips))),
  };
  for (const [name, f] of Object.entries(rows)) console.log(name.padEnd(46), ...common.map((s) => f(s).toFixed(1).padStart(8)));
  const kinds = [...new Set(common.flat().flatMap((r) => r.gaps.map((g) => g.state)))];
  console.log('seconds in stretches over 30 s, each match, by what they were doing');
  for (const k of kinds) console.log(`  ${k}`.padEnd(46), ...common.map((s) => (sum(s.flatMap((r) => r.gaps.filter((g) => g.state === k).map((g) => g.long))) / s.length).toFixed(1).padStart(8)));
}

if (args.includes('--report')) report(opt('report').split(','));
else {
  const tree = resolve(opt('tree', join(here, '..')));
  const dir = mkdtempSync(join(tmpdir(), 'finding-'));
  // An older version has no clues to look for.
  if (tree !== resolve(here, '..')) copyFileSync(join(here, 'finding.ts'), join(tree, 'tools/finding.ts'));
  const clues = existsSync(join(tree, 'src/sim/clues.ts'));
  writeFileSync(join(tree, 'tools/finding-clues.ts'), clues
    ? "import { clues } from '../src/sim/clues';\nexport const near = (w: any, p: any, ok: (q: any) => boolean): boolean => w.nests.some((n: any) => Math.hypot(n.x - p.x, n.z - p.z) < 75 && clues(n).some((m) => Math.abs(m.x - p.x) < 9 && Math.abs(m.z - p.z) < 9 && (n.went === undefined || m.kind === 'feet') && ok(m)));\n"
    : 'export const near = (_w: any, _p: any, _ok: (q: any) => boolean): boolean => false;\n');
  const file = join(dir, 'finding.mjs');
  const { build } = await import('rolldown');
  await build({ input: join(tree, 'tools/finding.ts'), platform: 'node', logLevel: 'warn', resolve: { modules: [join(here, '../node_modules'), 'node_modules'] }, output: { file, format: 'esm', codeSplitting: false } });
  const from = Number(opt('from', 1));
  const seeds = Array.from({ length: Number(opt('n', 20)) }, (_, i) => from + i);
  const rows = [];
  const worker = async () => {
    for (let s = seeds.shift(); s !== undefined; s = seeds.shift()) {
      const run = spawn(process.execPath, [file, String(s), opt('seats', '5'), args.includes('--bare') ? 'bare' : ''], { stdio: ['ignore', 'pipe', 'inherit'] });
      let text = '';
      run.stdout.on('data', (d) => (text += d));
      if ((await new Promise((end) => run.on('exit', end))) === 0) rows.push(JSON.parse(text.trim().split('\n').at(-1)));
    }
  };
  await Promise.all(Array.from({ length: Number(opt('jobs', 3)) }, worker));
  rows.sort((a, b) => a.seed - b.seed);
  writeFileSync(opt('out', 'finding.json'), JSON.stringify(rows));
  rmSync(dir, { recursive: true, force: true });
  report([opt('out', 'finding.json')]);
}
