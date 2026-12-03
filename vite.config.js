import { defineConfig } from 'vite';

// Served from a sub-path, so every asset URL is relative.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 800,
  },
});
