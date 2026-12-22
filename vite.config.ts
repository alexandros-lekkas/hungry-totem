import { createHash } from 'node:crypto';
import { cpSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** T3 looks for the icon at the repo root, so the build copies it from there. */
const rootIcon: Plugin = {
  name: 'root-icon',
  apply: 'build',
  closeBundle: () => cpSync('favicon.svg', 'dist/favicon.svg'),
};

/** Tells the service worker which files to save, so one visit is enough to play offline. */
const offlineFiles: Plugin = {
  name: 'offline-files',
  apply: 'build',
  closeBundle() {
    const files = globSync('**/*.*', { cwd: 'dist' }).filter((f) => f !== 'sw.js' && f !== 'index.html').sort();
    const hash = createHash('sha256');
    for (const f of [...files, 'index.html']) hash.update(readFileSync(`dist/${f}`));
    const worker = readFileSync('public/sw.js', 'utf8')
      .replace("'BUILD'", JSON.stringify(hash.digest('hex').slice(0, 12)))
      .replace("['/']", JSON.stringify(['/', ...files.map((f) => `/${f}`)]));
    writeFileSync('dist/sw.js', worker);
  },
};

export default defineConfig({
  plugins: [rootIcon, offlineFiles],
  build: { target: 'es2023', chunkSizeWarningLimit: 1200 },
});
