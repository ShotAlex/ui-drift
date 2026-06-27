import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    host: true,
    port: 5173,
    open: true,
  },
  build: {
    target: 'es2018',
    outDir: 'dist',
  },
});
