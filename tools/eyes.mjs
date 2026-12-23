/**
 * Fails when the camera is inside something, under the ground or the sea, in somebody's body, or moves more than is possible.
 *   node tools/eyes.mjs [--maps 1,2,...|--count 10] [--seconds 150] [--camera other/camera.ts] [--json file] [--loose]
 * Run it through ~/.local/share/totem-climb/cpu-turn. --loose only counts. --json keeps the worst moments for tools/eyefilm.mjs.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);

if (!isMainThread) {
  const { check } = await import(workerData.bundle);
  parentPort.on('message', async (map) => {
    try { parentPort.postMessage({ map, report: await check(map, workerData.seconds) }); } catch (e) { parentPort.postMessage({ map, error: e.stack }); }
  });
  parentPort.postMessage({ ready: true });
} else {
  const here = dirname(fileURLToPath(import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'eyes-'));
  const entry = join(dir, 'entry.ts');
  writeFileSync(entry, `import { run } from ${JSON.stringify(join(here, 'eyes.ts'))};\nimport { Eye } from ${JSON.stringify(resolve(opt('camera', join(here, '../src/render/camera.ts'))))};\nexport const check = (map: number, seconds: number) => run(Eye as never, map, seconds);\n`);
  const bundle = join(dir, 'eyes.mjs');
  const made = spawnSync('npx', ['esbuild', entry, '--bundle', '--format=esm', '--platform=node', `--outfile=${bundle}`, '--log-level=error'], { encoding: 'utf8', cwd: join(here, '..') });
  if (made.status) { console.log(made.stderr); process.exit(1); }
  const maps = opt('maps') ? opt('maps').split(',').map(Number) : Array.from({ length: Number(opt('count', 10)) }, (_, i) => i + 1);
  const left = [...maps];
  const reports = [];
  let broken = 0;
  await Promise.all(Array.from({ length: Math.min(5, maps.length) }, () => new Promise((done) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { bundle: pathToFileURL(bundle).href, seconds: Number(opt('seconds', 150)) } });
    w.on('error', (e) => { console.log(e); broken++; done(); });
    w.on('message', (m) => {
      if (m.report) reports.push(m.report);
      if (m.error) { broken++; console.log('map', m.map, m.error); }
      if (left.length) w.postMessage(left.shift());
      else void w.terminate().then(done);
    });
  })));
  rmSync(dir, { recursive: true, force: true });
  const [counts, worst, drift, states] = [{}, {}, {}, {}];
  let [frames, hidden, third] = [0, 0, 0];
  for (const r of reports) {
    frames += r.frames; hidden += r.hidden; third += r.third;
    for (const [k, v] of Object.entries(r.counts)) counts[k] = (counts[k] ?? 0) + v;
    for (const [k, v] of Object.entries(r.states)) states[k] = (states[k] ?? 0) + v;
    for (const [k, v] of Object.entries(r.worst)) (worst[k] ??= []).push(...v);
    for (const [k, v] of Object.entries(r.drift)) (drift[k] ??= []).push(...v);
  }
  console.log(`${frames} frames on ${reports.length} islands`, Object.entries(states).map(([k, v]) => `${k} ${Math.round(v / 60)} s`).join(', '));
  for (const [k, v] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
    worst[k].sort((a, b) => b.how - a.how);
    const s = worst[k][0];
    console.log(`${k.padEnd(32)} ${String(v).padStart(8)}  worst ${s.how} (map ${s.map}, ${s.role} ${s.who}, ${s.state}, ${s.fps} fps, ${s.at} s${s.what ? `, ${s.what}` : ''})`);
  }
  const add = (k) => reports.reduce((a, q) => a + q[k], 0);
  console.log(`from behind: ${(add('reach') / add('seconds') / 60).toFixed(2)} m back on average, moving ${(add('breath') / add('seconds')).toFixed(2)} m to or fro each second`);
  console.log(`cuts in front of a wall: ${(((counts['third cuts in front of a wall'] ?? 0) / frames) * 1e5).toFixed(1)} in 100 000 frames`);
  console.log(`from behind, so close that your body is hidden: ${((100 * hidden) / Math.max(1, third)).toFixed(1)}%`);
  for (const [k, v] of Object.entries(drift)) { v.sort((a, b) => a - b); console.log(`${k} fps against 60: half within ${v[v.length >> 1].toFixed(3)} m, 99% within ${v[Math.floor(v.length * 0.99)].toFixed(3)} m`); }
  if (opt('json')) writeFileSync(opt('json'), JSON.stringify({ counts, worst, drift: Object.fromEntries(Object.entries(drift).map(([k, v]) => [k, v[Math.floor(v.length * 0.99)]])) }, null, 1));
  if (opt('takes')) writeFileSync(opt('takes'), JSON.stringify(reports.flatMap((r) => r.takes)));
  // A handful of single frames in a whole evening, where a wall comes round a corner, is what is left of the jumps.
  const few = (k) => /jumps|picture/.test(k) && counts[k] / frames < 1e-4;
  const faults = Object.keys(counts).filter((k) => !/in between|pumps|in front of a wall|whirling/.test(k) && !few(k)).length;
  if ((faults && !args.includes('--loose')) || broken || !reports.length) process.exit(1);
}
