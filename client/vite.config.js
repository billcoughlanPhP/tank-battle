import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  publicDir: false,
  server: {
    port: 5173,
    proxy: Object.fromEntries(
      ['/socket.io', '/lobby', '/game', '/tank', '/bot', '/status', '/tournaments'].map((route) => [
        route,
        { target: 'http://localhost:3001', ws: route === '/socket.io' },
      ])
    ),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
