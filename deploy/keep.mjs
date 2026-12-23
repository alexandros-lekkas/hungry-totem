/**
 * A page that is open during a release still asks for its own files. So the built files of the last day go out with each new version.
 * Run after the build and the tests, before the upload. Whatever goes wrong here, the release goes on without them.
 *   node deploy/keep.mjs [folder] [address of the live game]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const HOURS = 24;
/** Cloudflare takes 20,000 files, and a release must not take long. */
const MOST = 1500;
const TIME = 90_000;
const NAME = /^\/assets\/[\w.-]+\.\w+$/;

/** What to take along: the live version's own files, just replaced, and those it had kept itself, while they are not too old. */
export function choose(live, kept, mine, now) {
  const until = new Map();
  for (const file of live) if (NAME.test(file)) until.set(file, now + HOURS * 3600_000);
  for (const [file, end] of Array.isArray(kept) ? kept : []) if (NAME.test(file) && !until.has(file) && Number(end) > now) until.set(file, Math.min(Number(end), now + HOURS * 3600_000));
  return [...until].filter(([file]) => !mine.has(file)).sort((a, b) => b[1] - a[1]).slice(0, MOST);
}

export async function keep(dir, site, get = fetch, now = Date.now()) {
  const end = AbortSignal.timeout(TIME);
  const ask = async (path) => {
    const answer = await get(site + path, { signal: end });
    if (!answer.ok) throw new Error(`${answer.status} ${path}`);
    return answer;
  };
  // The live service worker has the list of its version's files.
  const list = (text) => JSON.parse(/const FILES = (\[.*?\]);/.exec(text)?.[1] ?? '[]');
  const live = list(await (await ask('/sw.js')).text());
  const kept = await ask('/kept.json').then((a) => a.json()).catch(() => []);
  const mine = new Set(list(readFileSync(join(dir, 'sw.js'), 'utf8')));
  const wanted = choose(live, kept, mine, now);
  const done = [];
  mkdirSync(join(dir, 'assets'), { recursive: true });
  const queue = [...wanted];
  await Promise.all(Array.from({ length: 12 }, async () => {
    for (let next; (next = queue.shift());) {
      try {
        const body = Buffer.from(await (await ask(next[0])).arrayBuffer());
        if (!existsSync(join(dir, next[0]))) writeFileSync(join(dir, next[0]), body);
        done.push(next);
      } catch (error) {
        console.log('Not kept:', next[0], String(error).slice(0, 100));
      }
    }
  }));
  writeFileSync(join(dir, 'kept.json'), JSON.stringify(done.sort()));
  return done.length;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    console.log('Files kept from earlier versions:', await keep(process.argv[2] ?? 'dist', process.argv[3] ?? 'https://hungry-totem.aflekkas.com'));
  } catch (error) {
    console.log('Nothing kept from earlier versions:', String(error).slice(0, 200));
  }
  process.exit(0);
}
