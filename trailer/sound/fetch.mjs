/** Fetches the recordings of samples.txt (1.7 GB, both libraries CC0) into trailer/out/sound/lib. Goes on where it stopped. node trailer/sound/fetch.mjs */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const at = (p) => fileURLToPath(new URL(p, import.meta.url)), files = [];
let folder = '';
for (const line of readFileSync(at('samples.txt'), 'utf8').split('\n').filter(Boolean)) if (line.startsWith(' ')) files.push(`${folder}${line.slice(1)}.wav`); else folder = line;
const want = files.filter((f) => !existsSync(at('../out/sound/lib/') + f)); let done = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let f; (f = want.pop()); ) {
    const [library, ...rest] = f.split('/'), to = at('../out/sound/lib/') + f, url = `https://raw.githubusercontent.com/sgossner/${library}/master/${rest.map(encodeURIComponent).join('/')}`;
    const answer = await fetch(url); if (!answer.ok) throw new Error(`${answer.status} ${url}`);
    mkdirSync(dirname(to), { recursive: true }); writeFileSync(`${to}.part`, Buffer.from(await answer.arrayBuffer())); renameSync(`${to}.part`, to);
    if (++done % 100 === 0) console.log(done, 'files');
  }
}));
console.log(files.length, 'recordings are here,', done, 'of them new');
