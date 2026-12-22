/** Saves the parts of the interface as SVG: `node tools/uikit.mjs`. Shapes and colours are in src/ui-draw.ts, the page with all of it is tools/uikit.html. */
import { writeFileSync } from 'node:fs';
import { board, cord, hollow, paper, peg, slice } from '../src/ui-draw.ts';

const parts = {
  'board-1': board(240, 72, 3, { bite: 1 }), 'board-1-down': board(240, 72, 3, { bite: 1, down: true }),
  'board-2': board(240, 72, 12, { bite: 2 }), 'board-2-down': board(240, 72, 12, { bite: 2, down: true }),
  'board-3': board(240, 72, 21, { bite: 0 }), 'board-3-down': board(240, 72, 21, { bite: 0, down: true }),
  short: board(130, 72, 33, { bite: 2, nails: false }), 'short-down': board(130, 72, 33, { bite: 2, nails: false, down: true }),
  plank: board(150, 60, 41, { bite: 2, nails: false, dark: true }), cord: cord(),
  gold: board(300, 100, 8, { bite: 2, gold: true }), 'gold-down': board(300, 100, 8, { bite: 2, gold: true, down: true }),
  'gold-2': board(300, 100, 27, { bite: 1, gold: true }), 'gold-2-down': board(300, 100, 27, { bite: 1, gold: true, down: true }),
  'slice-1': slice(72, 4), 'slice-1-down': slice(72, 4, true), 'slice-2': slice(72, 15), 'slice-2-down': slice(72, 15, true),
  field: paper(260, 64, 6, { torn: true, pin: true, top: '#e6d5b1', low: '#cfb78a' }),
  pencil: paper(260, 64, 6, { torn: true, pin: true, pencil: true, top: '#e6d5b1', low: '#cfb78a' }),
  tile: paper(60, 72, 9, { deep: 5, r: 7 }), 'tile-2': paper(60, 72, 31, { deep: 5, r: 7 }), empty: hollow(60, 72, 5, { r: 9, fill: '#3a221f', pad: 3 }),
  sign: paper(160, 42, 14, { torn: true, deep: 4 }), key: paper(46, 48, 2, { deep: 6, r: 8, slant: 1.5 }), 'key-down': paper(46, 48, 2, { deep: 1, r: 8, slant: 1.5 }),
  note: paper(320, 160, 44, { torn: true, deep: 5, r: 6 }), 'key-wood': paper(46, 48, 2, { deep: 6, r: 8, slant: 1.5, top: '#7d5443', low: '#644134' }),
  'tab-red': paper(110, 34, 17, { deep: 3, top: '#cf4c40', low: '#ab322a' }), 'tab-violet': paper(110, 34, 23, { deep: 3, top: '#8559bd', low: '#673f9c' }),
  slot: hollow(80, 80, 4, { fill: '#553830' }), track: hollow(200, 30, 7, { r: 11 }), 'track-lit': hollow(200, 30, 7, { r: 11, lit: true }), peg: peg(44),
};
let sum = 0;
for (const [name, text] of Object.entries(parts)) {
  const small = text.replace(/(\.\d*[1-9])0+(?=\D)/g, '$1');
  sum += small.length;
  if (small.length > 4000) console.log(name, small.length, 'is too long to be put inside the style sheet');
  writeFileSync(new URL(`../src/ui/${name}.svg`, import.meta.url), small);
}
console.log(Object.keys(parts).length, 'parts,', sum, 'letters');
