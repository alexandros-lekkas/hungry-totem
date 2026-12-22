// Serves the game: static files, plus a small store for how it runs on each device (sent by public/playlog.js).
import { DurableObject } from 'cloudflare:workers';
const TOO_MUCH = 60_000;
/** Static files answer a request for a part of a file with the whole of it, and Apple's link preview then drops the film. */
async function part(req, file) {
  const headers = new Headers(file.headers);
  headers.set('accept-ranges', 'bytes');
  const [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '') ?? [];
  if (file.status !== 200 || !(a || b)) return new Response(req.method === 'HEAD' ? null : file.body, { status: file.status, headers });
  const all = await file.arrayBuffer(), size = all.byteLength;
  const from = a ? Number(a) : Math.max(0, size - Number(b)), to = a && b ? Math.min(Number(b), size - 1) : size - 1;
  headers.delete('content-length');
  if (from > to) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  headers.set('content-range', `bytes ${from}-${to}/${size}`);
  return new Response(req.method === 'HEAD' ? null : all.slice(from, to + 1), { status: 206, headers });
}
export class Logs extends DurableObject {
  constructor(state, env) {
    super(state, env);
    this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS logs (n INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, id TEXT, body TEXT)');
  }
  add(id, body) {
    const { n } = this.sql.exec('INSERT INTO logs (at, id, body) VALUES (?, ?, ?) RETURNING n', new Date().toISOString(), id, body).one();
    this.sql.exec('DELETE FROM logs WHERE n <= ?', n - 5000);
  }
  since(n) { return this.sql.exec('SELECT * FROM logs WHERE n > ? ORDER BY n LIMIT 200', n).toArray(); }
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const logs = () => env.LOGS.get(env.LOGS.idFromName('all'));
    if (url.pathname === '/art/cover.mp4') return part(req, await env.ASSETS.fetch(url));
    if (url.pathname === '/log' && req.method === 'POST') {
      if (Number(req.headers.get('content-length') ?? 0) > TOO_MUCH) return new Response(null, { status: 413 });
      const text = await req.text();
      if (text.length > TOO_MUCH) return new Response(null, { status: 413 });
      try {
        const { id, n, lines } = JSON.parse(text);
        if (!/^[a-z0-9]{6,20}$/.test(id) || !Array.isArray(lines)) throw 0;
        await logs().add(id, JSON.stringify({ n: Number(n), lines }));
      } catch { return new Response(null, { status: 400 }); }
      return new Response(null, { status: 204 });
    }
    if (url.pathname === '/logs') {
      if (!env.LOG_KEY || req.headers.get('authorization') !== `Bearer ${env.LOG_KEY}`) return new Response(null, { status: 404 });
      return Response.json(await logs().since(Number(url.searchParams.get('since') ?? 0)));
    }
    return new Response(null, { status: 404 });
  },
};
