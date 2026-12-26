import { createHash } from 'node:crypto';
import { cpSync, existsSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import { addons } from 'three-speedrun/vite';
import { defineConfig, type Plugin } from 'vite';
import { lean } from './tools/lean.mjs';
import { lighten } from './tools/lighten.mjs';

let out = 'dist';
const place: Plugin = { name: 'place', apply: 'build', configResolved: (c) => void (out = c.build.outDir) };

/** T3 looks for the icon at the repo root, so the build copies it from there. */
const rootIcon: Plugin = {
  name: 'root-icon',
  apply: 'build',
  closeBundle: () => cpSync('favicon.svg', `${out}/favicon.svg`),
};

/**
 * The film and its picture are for link previews, and the flat loading pictures only for the pages in tools/. Icons for a home
 * screen are fetched when it is put there, .woff is for browsers too old for the game, and nobody plays the licences.
 * Of the emotes on the wheel only your own are kept: src/sheets.ts tells the worker which.
 */
const UNUSED = /\.mp4$|\.woff$|^news\/|^assets\/ultra-.*\.js$|^(licences\.txt|favicon-lit\.svg|apple-touch-icon\.png)$|^art\/(share\.jpg|icon-(192|mask)\.png|start-\d+\.png|load-[a-z]+(-tall)?\.webp|home-[a-z]+-\d\.webp|(run|go)-\d\.webp|emotes-[a-z\d]+\.webp)$/;

/** Tells the service worker which files to save, so one visit is enough to play offline. */
const offlineFiles: Plugin = {
  name: 'offline-files',
  apply: 'build',
  closeBundle() {
    // A failed build leaves no page. Say nothing, so the real error shows.
    if (!existsSync(`${out}/index.html`)) return;
    const files = globSync('**/*.*', { cwd: out }).filter((f) => f !== 'sw.js' && f !== 'index.html' && !UNUSED.test(f)).sort();
    const hash = createHash('sha256');
    for (const f of [...files, 'index.html']) hash.update(readFileSync(`${out}/${f}`));
    const worker = readFileSync('public/sw.js', 'utf8')
      .replace("'BUILD'", JSON.stringify(hash.digest('hex').slice(0, 12)))
      .replace("['/']", JSON.stringify(['/', ...files.map((f) => `/${f}`)]));
    writeFileSync(`${out}/sw.js`, worker);
  },
};

/** The content policy in public/_headers gets the fingerprints of the page's own scripts and the relays of src/net/link.ts. Nothing else may run or be called. */
const policy: Plugin = {
  name: 'policy',
  apply: 'build',
  closeBundle() {
    if (!existsSync(`${out}/index.html`)) return;
    const scripts = [...readFileSync(`${out}/index.html`, 'utf8').matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
    const relays = [...new Set(readFileSync('src/net/link.ts', 'utf8').match(/wss:\/\/[\w.-]+/g))];
    if (!relays.length) return this.error('No relays in src/net/link.ts. Look at policy in vite.config.ts, or nobody can join a room.');
    const headers = readFileSync('public/_headers', 'utf8').replace('SCRIPTS', scripts.join(' ')).replace('RELAYS', relays.join(' '));
    if (/SCRIPTS|RELAYS/.test(headers) || !headers.includes(`connect-src 'self' data: ${relays[0]}`)) return this.error('The policy in public/_headers has changed shape. Look at policy in vite.config.ts.');
    if (headers.split('\n').some((line) => line.length > 2000)) return this.error('Cloudflare takes 2000 letters a line in _headers.');
    writeFileSync(`${out}/_headers`, headers);
  },
};

/** The physics engine comes as 4 MB of text inside its script. In the build it is a file of its own: a quarter less to download, and nothing to decode. What the game never asks for goes too (tools/lean.mjs). */
const physicsFile: Plugin = {
  name: 'physics-file',
  apply: 'build',
  transform(code, id) {
    if (!id.includes('rapier3d-compat')) return;
    const found = /\w+\.toByteArray\("(AGFzbQ[^"]+)"\)\.buffer/.exec(code);
    if (!found) return this.error('The physics engine is packed in another way now. Look at physicsFile in vite.config.ts.');
    const file = this.emitFile({ type: 'asset', name: 'physics.wasm', source: lean(Buffer.from(found[1], 'base64')) });
    // A bad connection: keep trying, as bodies.ts does.
    const get = `(async () => { for (let wait = 500; ; wait = Math.min(8000, wait * 2)) { try { const file = await fetch(import.meta.ROLLUP_FILE_URL_${file}, { priority: 'low' }); if (file.ok) return file; globalThis.lostFile?.(); } catch {} await new Promise((done) => setTimeout(done, wait)); } })()`;
    return { code: code.replace(found[0], () => get), map: null };
  },
};

/** People and things go out with fewer triangles than they were made with, and all shapes squeezed (tools/lighten.mjs). */
const lightFiles: Plugin = {
  name: 'light-files',
  apply: 'build',
  enforce: 'pre',
  async load(id) {
    const [path, query] = id.split('?');
    const kind = /\/src\/(people|things|hands)\/([^/]+\.bin)$/.exec(path);
    if (!kind || query !== 'url') return;
    this.addWatchFile(path);
    const file = this.emitFile({ type: 'asset', name: kind[1] === 'hands' ? `hand-${kind[2]}` : kind[2], source: await lighten(readFileSync(path), kind[1], kind[2]) });
    return `export default import.meta.ROLLUP_FILE_URL_${file};`;
  },
};

/** What the fire behind the menu needs comes while the browser is still reading the script, instead of after. Last in line, so it holds up nothing. */
const earlyFiles: Plugin = {
  name: 'early-files',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(_html, { bundle }) {
      const things = new Set(globSync('src/things/*.bin').map((f) => f.split('/').pop()!));
      const names = Object.values(bundle ?? {}).filter((f) => f.type === 'asset' && f.names.some((n) => things.has(n) || /^[1345]\.bin$/.test(n))).map((f) => f.fileName).sort();
      // Asked for by the page itself and picked up in shapes.ts. Safari does not find what a preload link has fetched, and fetches it again.
      const children = `window.fetch&&(window.early={},${JSON.stringify(names.map((name) => `/${name}`))}.forEach(function(f){early[f]=fetch(f,{priority:'low'}).catch(function(){})}))`;
      return [{ tag: 'script', children, injectTo: 'body' as const }];
    },
  },
};

/** The library stamps its messages with this device's clock, which may be wrong. See src/net/clock.ts. */
const rightTime: Plugin = {
  name: 'right-time',
  apply: 'build',
  transform(code, id) {
    if (/@trystero-p2p\/nostr\/dist\/index/.test(id)) {
      // What was heard before I came into the room again: see src/net/stale.ts.
      const hear = 'if (topicTag?.[1]) {';
      if (code.split(hear).length !== 2) return this.error('Trystero hears its relays in another way now. Look at rightTime in vite.config.ts.');
      return { code: code.replace(hear, 'if (topicTag?.[1] && !globalThis.oldSignal?.(payload)) {'), map: null };
    }
    // One name for as long as the page is open, unless it has slept: see src/net/stale.ts.
    if (/@trystero-p2p\/core\/dist\/strategy\.mjs/.test(id)) {
      const name = '\tconst clientId = createIdentityClientId();\n', enter = '\treturn ((config, roomId, ...extra) => {\n';
      if (code.split(name).length !== 2 || code.split(enter).length !== 2) return this.error('Trystero names a page in another way now. Look at rightTime in vite.config.ts.');
      return { code: code.replace(name, name.replace('const', 'let')).replace(enter, `${enter}\t\tif (globalThis.slept?.()) clientId = createIdentityClientId();\n`), map: null };
    }
    if (!/@trystero-p2p\/nostr\/dist\/protocol/.test(id)) return;
    const clock = 'const now = () => Math.floor(Date.now() / 1e3);';
    if (!code.includes(clock)) return this.error('Trystero reads the clock in another way now. Look at rightTime in vite.config.ts.');
    return { code: code.replace(clock, 'const now = () => Math.floor((globalThis.rightTime?.() ?? Date.now()) / 1e3);'), map: null };
  },
};

export default defineConfig({
  plugins: [place, policy, rootIcon, rightTime, physicsFile, lightFiles, earlyFiles, offlineFiles],
  // It starts workers by an address next to its own files, which moving them in advance would lose. What it takes from three is prepared with ours, or there would be two.
  optimizeDeps: { exclude: ['three-speedrun'], include: ['three', ...addons()] },
  worker: { format: 'es', plugins: () => [physicsFile] },
  build: { target: 'es2023', chunkSizeWarningLimit: 1200 },
});
