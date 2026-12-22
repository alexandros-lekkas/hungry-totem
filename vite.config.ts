import { cpSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** T3 looks for the icon at the repo root, so the build copies it from there. */
const rootIcon: Plugin = {
  name: 'root-icon',
  apply: 'build',
  closeBundle: () => cpSync('favicon.svg', 'dist/favicon.svg'),
};

export default defineConfig({
  plugins: [rootIcon],
  build: { target: 'es2023', chunkSizeWarningLimit: 1200 },
});
