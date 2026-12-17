import { defineConfig } from 'vite';

// Relative base: the same build works at rokskrbec.github.io/travian-map/ and on a custom domain.
export default defineConfig({
  base: './',
  server: { port: 5173 },
  build: { outDir: 'dist', emptyOutDir: true },
});
