// Serves an unpacked build on this machine, so a build can be tried in real browsers before it goes live.
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
/** The headers Cloudflare will send, from the build's _headers: what they forbid must fail here, not on the live page. */
export function headersOf(dir) {
  const rules = [];
  if (existsSync(join(dir, '_headers'))) for (const line of readFileSync(join(dir, '_headers'), 'utf8').split('\n')) {
    if (/^\s*(#|$)/.test(line)) continue;
    if (/^\S/.test(line)) rules.push([new RegExp(`^${line.trim().split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`), {}]);
    else rules.at(-1)[1][line.slice(0, line.indexOf(':')).trim().toLowerCase()] = line.slice(line.indexOf(':') + 1).trim();
  }
  return (path) => Object.assign({}, ...rules.filter(([is]) => is.test(path)).map(([, h]) => h));
}
export const serve = (dir) => new Promise((done) => {
  const headers = headersOf(dir);
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^[\\/]+/, '') || 'index.html';
    // What the worker says without a relay.
    if (path === 'ice') return void res.writeHead(200, { 'content-type': 'application/json' }).end('{"iceServers":[]}');
    try {
      const body = await readFile(join(dir, path));
      res.writeHead(200, { ...headers(new URL(req.url, 'http://x').pathname), 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  }).listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${server.address().port}`));
  server.unref();
});
