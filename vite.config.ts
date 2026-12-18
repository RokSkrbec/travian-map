import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base: the same build works at rokskrbec.github.io/travian-map/ and on a custom domain.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173 },
  build: { outDir: 'dist', emptyOutDir: true },
});
