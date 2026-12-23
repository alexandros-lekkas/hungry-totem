/**
 * Attacks a copy of the site on this machine, to see that the log cannot be flooded and that the game does not notice. Never the live site.
 *   npm run build && node tools/flood.mjs [port], and it takes the next one too
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const first = Number(process.argv[2] ?? 8791), KEY = 'only-for-this-test';
const start = async (port, limits) => {
  const site = `http://127.0.0.1:${port}`;
  const dir = mkdtempSync(join(tmpdir(), 'flood-'));
  const child = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--local', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(port + 100), '--persist-to', dir, '--show-interactive-dev-session=false', '--var', `LOG_KEY:${KEY}`, '--var', `LIMITS:${JSON.stringify(limits)}`], { env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  // Never left running, however this ends.
  process.on('exit', () => child.kill());
  let said = '';
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { said = (said + d).slice(-4000); });
  for (let i = 0; ; i++) {
    if (await fetch(site).then((r) => r.ok, () => false)) break;
    if (i > 240 || child.exitCode !== null) throw new Error(`The copy did not start: ${said}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  return { ...using(port, site), stop: async () => { const end = new Promise((r) => child.once('exit', r)); child.kill('SIGINT'); await end; rmSync(dir, { recursive: true, force: true }); } };
};
/** What to do with one copy. */
function using(port, site) {
  /** One request, by hand, so that headers and length can be wrong. Answers with the status, or what went wrong. */
  const ask = ({ path = '/log', method = 'POST', ip = '192.0.2.1', headers = {}, body, chunks, piece }) => new Promise((done) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, agent: false, headers: { 'content-type': 'text/plain', origin: site, 'sec-fetch-site': 'same-origin', 'cf-connecting-ip': ip, ...headers } }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; });
      res.on('end', () => done({ status: res.statusCode, text, sent }));
      res.on('error', () => done({ status: res.statusCode, text, sent }));
    });
    let sent = 0;
    req.on('error', (e) => done({ status: e.code, text: '', sent }));
    if (!chunks) return req.end(body);
    const more = () => {
      while (sent < chunks) { sent++; if (!req.write(piece)) return void req.once('drain', more); }
      req.end();
    };
    more();
  });
  const stored = async () => {
    const all = [];
    for (let since = 0; ;) {
      const { status, text } = await ask({ path: `/logs?since=${since}`, method: 'GET', ip: '198.51.100.9', headers: { authorization: `Bearer ${KEY}` } });
      if (status !== 200) throw new Error(`/logs answered ${status}`);
      const rows = JSON.parse(text);
      if (!rows.length) return all;
      all.push(...rows);
      since = rows.at(-1).n;
    }
  };
  const page = async () => { const from = performance.now(); const r = await fetch(site); await r.text(); return [r.status, Math.round(performance.now() - from)]; };
  return { ask, stored, page };
}
const report = (id, more = {}) => JSON.stringify({ id, n: 0, lines: [{ t: 1, kind: 'speed', phase: 'play', fps: 60 }], ...more });
const tally = (list) => Object.entries(Object.groupBy(list, (r) => r.status)).map(([k, v]) => `${k}: ${v.length}`).join(', ');
let wrong = 0;
const say = (what, good, more = '') => { if (!good) wrong++; console.log(`${good ? 'good ' : 'WRONG'}  ${what}${more ? `: ${more}` : ''}`); };

async function attack() {
  const copy = await start(first, {}), { ask, stored, page } = copy;
  try {
    let r = await ask({ body: report('first01') });
    say('a real report', r.status === 204, `${r.status}`);
    for (const [what, status, req] of [
      ['wrong JSON', 400, { body: '{"id":' }], ['another website', 403, { body: report('first01'), headers: { origin: 'https://other.example', 'sec-fetch-site': 'cross-site' } }],
      ['no origin', 403, { body: report('first01'), headers: { origin: '' } }], ['a GET', 405, { method: 'GET' }], ['a form', 415, { body: 'a=b', headers: { 'content-type': 'application/x-www-form-urlencoded' } }],
      ['50 MB that says so', 413, { chunks: 800, piece: Buffer.alloc(62_500, 32), headers: { 'content-length': 50_000_000 } }],
    ]) { r = await ask({ ip: '192.0.2.2', ...req }); say(what, r.status === status, `${r.status}`); }
    r = await ask({ ip: '192.0.2.3', chunks: 800, piece: Buffer.alloc(62_500, 32), headers: { 'transfer-encoding': 'chunked' } });
    say('50 MB without a length', r.status === 413 || r.status === 'EPIPE' || r.status === 'ECONNRESET', `${r.status} after ${(r.sent * 0.0625).toFixed(1)} MB went out`);
    r = await ask({ ip: '192.0.2.3', chunks: 1, piece: Buffer.from(report('nolength1')), headers: { 'transfer-encoding': 'chunked' } });
    say('a small report without a length', r.status === 204, `${r.status}`);

    const calm = [];
    for (let i = 0; i < 10; i++) calm.push((await page())[1]);
    let left = 5000;
    const burst = [], times = [], from = performance.now();
    const lane = async () => { while (left-- > 0) burst.push(await ask({ ip: '203.0.113.5', body: report(`junk${left % 50}x`) })); };
    const lanes = Promise.all(Array.from({ length: 50 }, lane));
    let going = true;
    lanes.then(() => { going = false; });
    const friends = [];
    for (let i = 0; going; i++) { times.push(await page()); if (i < 20) friends.push(await ask({ ip: `198.51.100.${20 + i}`, body: report(`friend${i}`) })); await new Promise((d) => setTimeout(d, 50)); }
    await lanes;
    const rows = await stored(), junk = rows.filter((x) => x.id.startsWith('junk')).length;
    say('5000 reports from one sender', junk <= 130 && burst.every((b) => b.status === 204 || b.status === 429), `${tally(burst)} in ${((performance.now() - from) / 1000).toFixed(1)} s, ${junk} kept`);
    say('an answer without a body', burst.every((b) => !b.text));
    say('the page meanwhile', times.every(([s]) => s === 200), `${times.length} times, slowest ${Math.max(...times.map(([, t]) => t))} ms, before ${Math.max(...calm)} ms`);
    say('others meanwhile', friends.length > 0 && friends.every((f) => f.status === 204) && friends.every((_, i) => rows.some((x) => x.id === `friend${i}`)), `${tally(friends)}, all kept`);

    const keys = [];
    for (let i = 0; i < 40; i++) keys.push(await ask({ path: '/logs', method: 'GET', ip: '203.0.113.6', headers: { authorization: `Bearer guess${i}` } }));
    say('guessing the key', keys.every((k) => k.status !== 200) && keys.at(-1).status === 429, tally(keys));
  } finally { await copy.stop(); }
}
async function fill() {
  const copy = await start(first + 1, { rows: 30, shareRows: 20 }), { ask, stored, page } = copy;
  try {
    const many = [];
    for (let i = 0; i < 60; i++) many.push(await ask({ ip: `203.0.${i}.7`, body: report(`visit${i}x`) }));
    const rows = await stored(), [status, ms] = await page();
    say('a full store takes no more and keeps what it has', many.filter((m) => m.status === 204).length === 30 && many.at(-1).status === 429 && rows.length === 30 && rows[0].id === 'visit0x', `${tally(many)}, ${rows.length} kept`);
    say('the page with a full store', status === 200, `${ms} ms`);
  } finally { await copy.stop(); }
}
for (const how of ['SIGINT', 'SIGTERM']) process.on(how, () => process.exit(1));
for (const { reason } of await Promise.allSettled([attack(), fill()])) if (reason) say('the test itself', false, reason.message);
console.log(wrong ? `${wrong} wrong` : 'All good.');
process.exitCode = wrong ? 1 : 0;
