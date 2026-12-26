/**
 * The pictures on the emote wheel: one sheet for each person and each killer, themselves doing every emote.
 *   node tools/emotes.mjs --plates --out DIR   takes the photographs
 *   node tools/emotes-sheet.mjs DIR [OUT]      cuts them and writes public/art/emotes-<who>.webp
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The order on the sheet. When it is taken, how far they are turned, and what has to be in the picture. */
const ACTS = [
  ['wave', 0.56, 0.1, 'hand'], ['point', 0.75, 0.75, 'hand'], ['come', 0.55, 0.15, 'hand'], ['hush', 0.75, 0.3, 'hand'], ['thumb', 0.8, 0.1, 'hand'],
  ['shiver', 1.1, 0.4, 'body'], ['sit', 2, 0.55, 'body'], ['dance', 0.5, 0.25, 'body'],
];
const OWN = { fisherman: [1.5, 0.15, 'held'], clown: [1.6, 0.3, 'body'], hermit: [1.0, 0.4, 'held'], junkman: [1.0, 0.3, 'body'] };
export const PLATES = {};
for (const who of ['0', '1', '2', '3', '4', '5', '6', '7', ...Object.keys(OWN)]) {
  // Some go round slower or faster than others, and two dance at half the pace (src/render/manners.ts).
  const own = { come: { 0: 0.45, 5: 0.75, 6: 0.45, 7: 0.75 }, dance: { 5: 0.95, 7: 0.95 } };
  ACTS.forEach(([name, at, yaw], i) => (PLATES[`${who}-${name}`] = { who, emote: i + 1, at: own[name]?.[who] ?? at, yaw }));
  if (OWN[who]) PLATES[`${who}-own`] = { who, emote: 9, at: OWN[who][0], yaw: OWN[who][1] };
}

/** The square to cut: head and speaking hand, or everybody whole, with room for the round frame. In pixels of the plate. */
function square(p, kind) {
  const boxes = (kind === 'body' ? [p.all] : kind === 'held' ? [p.head, p.held] : [p.head, p.hands]).filter(Boolean);
  let [l, t, r, b] = [0, 1, 2, 3].map((i) => Math[i < 2 ? 'min' : 'max'](...boxes.map((q) => q[i])));
  const side = Math.max(r - l, b - t) * (kind === 'body' ? 1.06 : 1.2);
  const [x, y] = [(l + r) / 2, (t + b) / 2];
  return [x - side / 2, y - side / 2, side].map(Math.round);
}

const run = (cmd, a) => { const x = spawnSync(cmd, a, { encoding: 'utf8' }); if (x.status !== 0) throw new Error(`${cmd}: ${x.stderr.slice(-400)}`); };
/** Come: an arrow back to the one who calls. */
const arrow = ['#24161a', 17, '#ffcf7a', 9];
const SIZE = 176;
const MOST = 46_500;

function sheets(dir, out) {
  const parts = JSON.parse(readFileSync(join(dir, 'parts.json'), 'utf8'));
  const temp = mkdtempSync(join(tmpdir(), 'totem-wheel-'));
  // The Junkman has no head: his lamp, his hump and the can on his back are what one knows him by. And his eye stays green.
  for (const [name, p] of Object.entries(parts)) if (name.startsWith('junkman-')) { const [l, t, , b] = p.all; const x = p.arm1?.[2] ?? l + 190; p.head = [x - 40, t, x + 540, t + (b - t) * 0.52]; }
  const green = ['-fuzz', '13%', '-fill', '#46d98f', '-opaque', '#a1e8c3'];
  for (const who of new Set(Object.keys(PLATES).map((n) => n.split('-')[0]))) {
    // Only some were photographed: only theirs.
    if (!parts[`${who}-wave`]) continue;
    const cells = [];
    for (const name of Object.keys(PLATES).filter((n) => n.startsWith(`${who}-`))) {
      const act = name.split('-')[1];
      const [x, y, side] = square(parts[name], act === 'own' ? OWN[who][2] : ACTS.find((a) => a[0] === act)[3]);
      const cell = join(temp, `${name}.png`);
      // Out of the plate at the edge: the last pixels go on.
      run('convert', [join(dir, `${name}.jpg`), '-set', 'option:distort:viewport', `${side}x${side}+${x}+${y}`, '-virtual-pixel', 'Edge', '-distort', 'SRT', '0', '+repage', ...(who === 'junkman' ? green : []), '-resize', `${SIZE}x${SIZE}`, '-modulate', '122,112', '-brightness-contrast', '4x8', '-unsharp', '0x1', cell]);
      if (act === 'come') run('convert', [cell, '-fill', 'none', ...[0, 2].flatMap((i) => ['-stroke', arrow[i], '-strokewidth', String(arrow[i + 1]), '-draw', "stroke-linecap round stroke-linejoin round path 'M 28,150 C 60,172 110,170 136,146'", '-draw', "stroke-linecap round stroke-linejoin round path 'M 112,142 L 139,143 L 137,168'"]), cell]);
      cells.push(cell);
    }
    const file = join(out, `emotes-${who}.webp`);
    run('convert', [...cells, '+append', join(temp, 'sheet.png')]);
    // As good as it can be in the weight of one sheet: leaves and beards take more than smooth skin.
    for (let q = 82; q === 82 || statSync(file).size > MOST; q -= 3) run('ffmpeg', ['-y', '-v', 'error', '-i', join(temp, 'sheet.png'), '-c:v', 'libwebp', '-quality', String(q), file]);
    console.log(file, statSync(file).size);
  }
  rmSync(temp, { recursive: true, force: true });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) sheets(process.argv[2], process.argv[3] ?? 'public/art');
