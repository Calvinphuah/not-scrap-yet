import { defineConfig } from 'vite';

export default defineConfig({
  // relative paths, so the build works from any folder on any static host
  base: './',
  build: {
    target: 'es2022',
    // Phaser alone is about 1.2 MB minified
    chunkSizeWarningLimit: 2000,
  },
  server: { port: 5173 },
});
