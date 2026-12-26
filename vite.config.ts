/// <reference types="vitest/config" />
import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { serveData } from './pipeline/serve.ts';

/** GitHub Pages serves 404.html for addresses it has no file for, so a copy of the app there makes deep links work. */
function deepLinks(): Plugin {
  let outDir = 'dist';
  return {
    name: 'deep-links',
    apply: 'build',
    configResolved: (config) => void (outDir = path.resolve(config.root, config.build.outDir)),
    closeBundle: () => fs.copyFileSync(path.join(outDir, 'index.html'), path.join(outDir, '404.html')),
  };
}

/** While developing, serves the current data and reloads open pages once new ratings are written. */
function liveData(): Plugin {
  return {
    name: 'live-data',
    apply: 'serve',
    configureServer(server) {
      const dir = path.resolve(server.config.publicDir, 'data');
      const index = path.join(dir, 'index.json'); // written last, so everything else is ready by then
      server.middlewares.use(`${server.config.base}data`, serveData(dir));
      const reload = () => server.ws.send({ type: 'full-reload' });
      fs.watchFile(index, { interval: 1000, persistent: false }, reload); // never keeps a finished test run open
      server.httpServer?.once('close', () => fs.unwatchFile(index, reload));
    },
  };
}

export default defineConfig({
  // A GitHub Pages project site lives under /<repository>/. The deploy workflow sets this.
  base: process.env.BASE_PATH || '/',
  plugins: [react(), liveData(), deepLinks()],
  server: { watch: { ignored: ['**/data/**'] } },
  // Flags and character images stay separate files, so a page only loads the ones it shows.
  build: { target: 'es2023', assetsInlineLimit: 0 },
  test: {
    projects: [
      { test: { name: 'pipeline', include: ['test/pipeline/**/*.test.ts'], environment: 'node' } },
      {
        test: { name: 'site', include: ['test/site/**/*.test.tsx'], environment: 'jsdom', setupFiles: ['test/site/setup.ts'], css: false },
      },
    ],
  },
});
