import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
const { version } = JSON.parse(readFileSync('./package.json', 'utf8'));
// Built into docs/ so GitHub Pages can serve it straight from the branch.
export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(version) },
  build: { outDir: 'docs', emptyOutDir: true, target: 'safari16', chunkSizeWarningLimit: 6000 },
});
