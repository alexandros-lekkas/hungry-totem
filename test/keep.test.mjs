/** Pages that are open during a release still find their files (deploy/keep.mjs). */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { choose, keep } from '../deploy/keep.mjs';

const NOW = 1e12, HOUR = 3600_000;
const worker = (...files) => `const FILES = ${JSON.stringify(['/', ...files])};\nself.x = 1;`;
let dir = '';
beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  dir = mkdtempSync(join(tmpdir(), 'keep-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets/same-1.js'), 'mine');
  writeFileSync(join(dir, 'sw.js'), worker('/assets/same-1.js'));
});
afterEach(() => { rmSync(dir, { recursive: true }); vi.restoreAllMocks(); });
const site = (files) => async (url) => {
  const body = files[url.replace('https://x', '')];
  return new Response(body ?? 'no', { status: body === undefined ? 404 : 200 });
};

it('takes the files of the version before, and those it kept, for a day', async () => {
  const kept = JSON.stringify([['/assets/older-3.js', NOW + HOUR], ['/assets/gone-4.js', NOW - 1]]);
  const files = { '/sw.js': worker('/assets/same-1.js', '/assets/before-2.wasm', '/art/menu.webp'), '/kept.json': kept, '/assets/before-2.wasm': 'before', '/assets/older-3.js': 'older', '/assets/gone-4.js': 'gone', '/assets/same-1.js': 'live' };
  expect(await keep(dir, 'https://x', site(files), NOW)).toBe(2);
  expect(readdirSync(join(dir, 'assets')).sort()).toEqual(['before-2.wasm', 'older-3.js', 'same-1.js']);
  expect(readFileSync(join(dir, 'assets/same-1.js'), 'utf8')).toBe('mine');
  expect(JSON.parse(readFileSync(join(dir, 'kept.json'), 'utf8'))).toEqual([['/assets/before-2.wasm', NOW + 24 * HOUR], ['/assets/older-3.js', NOW + HOUR]]);
});
it('goes on without a file it cannot get, and without a list of kept ones', async () => {
  expect(await keep(dir, 'https://x', site({ '/sw.js': worker('/assets/a-1.js', '/assets/b-1.js'), '/assets/b-1.js': 'b' }), NOW)).toBe(1);
});
it('writes nowhere but among the built files', () => {
  expect(choose(['/assets/../sw.js', '/index.html', '/assets/x/y.js', '/assets/..', '//evil/assets/a.js'], [['/assets/../../a.js', NOW + HOUR]], new Set(), NOW)).toEqual([]);
});
