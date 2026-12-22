import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const api = process.env.API_URL ?? 'http://localhost:8080';

/** Writes dist/sw.js from pwa/sw.js with the list of files this build needs to open offline. */
function serviceWorker(): Plugin {
  return {
    name: 'krikbuzz-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const source = readFileSync(new URL('./pwa/sw.js', import.meta.url), 'utf8');
      const built = Object.keys(bundle).filter((f) => /\.(js|css)$/.test(f) || /inter-latin-wght.*\.woff2$/.test(f));
      const files = ['/', ...built.map((f) => `/${f}`), '/favicon.svg', '/manifest.webmanifest', '/icon-192.png'].sort();
      const html = bundle['index.html'];
      const version = createHash('sha256')
        .update(source + files.join() + (html?.type === 'asset' ? String(html.source) : ''))
        .digest('hex')
        .slice(0, 12);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files)) });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  server: {
    port: 5173,
    proxy: {
      '/api': api,
      '/ws': { target: api.replace(/^http/, 'ws'), ws: true },
    },
  },
  build: { sourcemap: 'hidden', target: 'es2022' },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
  },
});
