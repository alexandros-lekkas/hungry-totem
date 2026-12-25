/**
 * Puts pictures, words and sound together, in pieces between cuts that are made side by side.
 *   node trailer/tools/assemble.mjs out/cut.json out/frames film.mp4 [sound.wav] [--fps 24] [--small] [--crf 16] [--preset medium] [--jobs 3] [--max 16M]
 * cut: { tall, shots: [{ shot, take, in, sec, lift }], words: [{ name, from, to }], fades: [{ at, sec, way: 'in'|'out' }] }. Words are poster/words/<name>.png.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const args = process.argv.slice(2), opt = (n, or) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : or);
const cut = JSON.parse(readFileSync(args[0], 'utf8')), dir = resolve(args[1]), out = resolve(args[2]);
const sound = args[3] && !args[3].startsWith('--') ? resolve(args[3]) : undefined;
const fps = Number(opt('fps', 24)), jobs = Number(opt('jobs', 3));
const big = args.includes('--small') ? 2 / 3 : 1, [W, H] = (cut.tall ? [1080, 1920] : [1920, 1080]).map((v) => v * big);
const seq = `${out}.seq`; rmSync(seq, { recursive: true, force: true }); mkdirSync(seq);
let n = 0, t = 0; const starts = [];
for (const s of cut.shots) {
  starts.push(n); t += s.sec;
  const end = Math.round(t * fps), base = Math.round((s.in ?? 0) * fps);
  const from = join(dir, (s.take ?? s.shot) + (cut.tall ? '-tall' : ''));
  if (!existsSync(from)) { console.log(`NOT FILMED: ${s.shot}`); process.exit(1); }
  const have = readdirSync(from).map(parseFloat).sort((a, b) => a - b), set = new Set(have);
  for (let i = 0; n < end; i++, n++) {
    const k = base + i;
    if (!set.has(k)) { console.log(`MISSING ${s.shot} ${k} (has ${have[0]} to ${have.at(-1)})`); process.exit(1); }
    symlinkSync(join(from, `${String(k).padStart(4, '0')}.jpg`), join(seq, `${String(n).padStart(5, '0')}.jpg`));
  }
}
starts.push(n);
const T = new URL('../poster/words/', import.meta.url).pathname, title = (n) => `${T}${n}${cut.tall ? '-tall' : ''}.png`;
// Pieces of about the same length, cut where the film cuts.
const edges = [0]; for (let p = 1; p < jobs * 2; p++) { const e = starts.reduce((a, b) => (Math.abs(b - (n * p) / (jobs * 2)) < Math.abs(a - (n * p) / (jobs * 2)) ? b : a)); if (e > edges.at(-1)) edges.push(e); } if (edges.at(-1) < n) edges.push(n);
const piece = (p) => new Promise((done) => {
  const [a, b] = [edges[p] / fps, edges[p + 1] / fps], frames = edges[p + 1] - edges[p];
  const words = (cut.words ?? []).filter((w) => w.from < b && w.to > a);
  const inputs = words.flatMap((w) => ['-loop', '1', '-framerate', String(fps), '-t', String(b - a), '-i', title(w.name)]);
  let f = `[0:v]scale=${W}:${H}:flags=lanczos:in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv444p[v0]`, last = 'v0';
  // Night that a phone in daylight would swallow is opened a little.
  cut.shots.forEach((s, i) => { const [u, v] = [starts[i] / fps - a, starts[i + 1] / fps - a]; if (s.lift && v > 0.01 && u < b - a - 0.01) f += `;[${last}]eq=gamma=${s.lift}:contrast=${1 + (s.lift - 1) * 0.35}:enable='between(t,${u - 0.001},${v - 0.5 / fps})'[g${i}]`, (last = `g${i}`); });
  words.forEach((w, i) => {
    const from = w.from - a, to = w.to - a, up = w.fadeIn ?? 0.35, down = w.fadeOut ?? 0.35;
    f += `;[${i + 1}:v]scale=${W}:${H}:out_color_matrix=bt709:out_range=tv,format=yuva444p,${from >= 0 && up ? `fade=t=in:st=${from}:d=${up}:alpha=1` : 'null'}${down && to - down >= 0 ? `,fade=t=out:st=${to - down}:d=${down}:alpha=1` : ''}[w${i}];[${last}][w${i}]overlay=0:0:eof_action=pass:format=yuv444:enable='between(t,${from},${to})'[v${i + 1}]`; last = `v${i + 1}`;
  });
  for (const d of cut.fades ?? []) if (d.at < b && d.at + d.sec > a) f += `;[${last}]fade=t=${d.way}:st=${d.at - a}:d=${d.sec}[${(last = `f${f.length}`)}]`;
  f += `;[${last}]noise=alls=3:allf=t,format=yuv420p[v]`;
  const c = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-start_number', String(edges[p]), '-i', join(seq, '%05d.jpg'), ...inputs, '-filter_complex', f, '-map', '[v]', '-frames:v', String(frames), '-c:v', 'libx264', '-preset', opt('preset', 'medium'), '-crf', opt('crf', '16'), ...(opt('max') ? ['-maxrate', opt('max'), '-bufsize', opt('max')] : []), '-profile:v', 'high', '-threads', '4', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-video_track_timescale', '15360', join(seq, `p${p}.mp4`)], { stdio: ['ignore', 'inherit', 'inherit'] });
  c.on('close', done);
});
let next = 0; await Promise.all(Array.from({ length: jobs }, async () => { while (next < edges.length - 1) if (await piece(next++)) process.exit(1); }));
writeFileSync(join(seq, 'list'), edges.slice(1).map((_, p) => `file p${p}.mp4`).join('\n'));
spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-i', join(seq, 'list'), ...(sound ? ['-i', sound, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000'] : []), '-c:v', 'copy', '-movflags', '+faststart', '-t', String(n / fps), out], { stdio: 'inherit' });
rmSync(seq, { recursive: true, force: true });
console.log(out, n, 'frames', (n / fps).toFixed(2), 's');
