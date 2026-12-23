/** What the site tells browsers to forbid, and the one file the worker serves itself. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { headersOf } from '../tools/serve.mjs';

vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));

it('forbids foreign scripts and frames, and leaves the game what it needs', () => {
  const page = headersOf('public')('/');
  const csp = Object.fromEntries(page['content-security-policy'].split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));
  expect(csp['default-src']).toEqual(["'none'"]);
  expect(csp['script-src']).toEqual(["'self'", "'wasm-unsafe-eval'", 'SCRIPTS']);
  expect(csp['connect-src']).toContain('RELAYS');
  expect(csp['frame-ancestors']).toEqual(["'none'"]);
  expect(csp['worker-src']).toContain('blob:'); // src/ticker.ts
  expect(page['permissions-policy']).not.toMatch(/microphone|fullscreen|autoplay|wake-lock/);
  expect(page['x-content-type-options']).toBe('nosniff');
});

it('the server for tests sends what Cloudflare will send', () => {
  const dir = mkdtempSync(join(tmpdir(), 'headers-'));
  writeFileSync(join(dir, '_headers'), '# x\n/*\n  A: b: c\n/assets/*\n  D: e\n');
  expect(headersOf(dir)('/')).toEqual({ a: 'b: c' });
  expect(headersOf(dir)('/assets/x.js')).toEqual({ a: 'b: c', d: 'e' });
  rmSync(dir, { recursive: true });
  expect(headersOf(dir)('/')).toEqual({});
});

it('the policy names no place of its own: the build puts them in', () => {
  expect(readFileSync('vite.config.ts', 'utf8')).toContain("replace('RELAYS'");
});

it('sends the cover film in parts, and takes nothing but GET and HEAD', async () => {
  const { default: worker } = await import('../deploy/worker.js');
  const film = Uint8Array.from({ length: 10 }, (_, i) => i);
  const env = { ASSETS: { fetch: async () => new Response(film, { headers: { 'content-type': 'video/mp4' } }) } };
  const ask = (range, method = 'GET') => worker.fetch(new Request('https://x/art/cover.mp4', { method, headers: range ? { range } : {} }), env);
  const bytes = async (r) => [...new Uint8Array(await r.arrayBuffer())];
  const some = await ask('bytes=2-4');
  expect([some.status, some.headers.get('content-range'), await bytes(some)]).toEqual([206, 'bytes 2-4/10', [2, 3, 4]]);
  expect(await bytes(await ask('bytes=-3'))).toEqual([7, 8, 9]);
  expect(await bytes(await ask('bytes=8-99999999999999999999999'))).toEqual([8, 9]);
  for (const odd of ['bytes=10-', 'bytes=-0', 'bytes=5-2', 'bytes=99999999999999999999999-']) expect((await ask(odd)).status, odd).toBe(416);
  for (const odd of ['bytes=-', 'bytes=0-1,3-4', 'lines=0-1', 'bytes=a-b']) expect((await ask(odd)).status, odd).toBe(200);
  expect((await ask()).headers.get('x-content-type-options')).toBe('nosniff');
  expect(await bytes(await ask('bytes=0-3', 'HEAD'))).toEqual([]);
  for (const method of ['POST', 'PUT', 'DELETE']) expect((await ask('', method)).status, method).toBe(405);
});
