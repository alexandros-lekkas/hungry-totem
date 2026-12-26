/** Download only the notes used by the score. Verify local copies too. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const files = readFileSync(join(here, 'samples.txt'), 'utf8').trimEnd().split('\n');
async function worker() {
  while (files.length) {
    const row = files.pop(), hash = row.slice(0, 64), name = row.slice(66);
    const [library, ...path] = name.split('/');
    const file = join(here, 'lib', name);
    let data;
    if (existsSync(file)) data = readFileSync(file);
    else {
      const url = `https://raw.githubusercontent.com/sgossner/${library}/master/${path.map(encodeURIComponent).join('/')}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${response.status} ${url}`);
      data = Buffer.from(await response.arrayBuffer());
    }
    if (createHash('sha256').update(data).digest('hex') !== hash) throw new Error(`Sample changed: ${name}`);
    if (!existsSync(file)) {
      mkdirSync(dirname(file), {recursive:true});
      writeFileSync(file, data);
    }
  }
}
await Promise.all(Array.from({length:4}, worker));
