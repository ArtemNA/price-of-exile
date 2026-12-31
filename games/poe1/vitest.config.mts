import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url));

export default defineConfig({
  // The shared code lies outside this folder, where the runner does not look for a tsconfig.
  oxc: { decorator: { legacy: true } },
  resolve: {
    // Same aliases as tsconfig.json `paths`.
    alias: {
      '@shared': fileURLToPath(new URL('../../shared', import.meta.url)),
      '@game': src('app'),
      '@/assets/data': src('lib/apt/data'),
      '@/parser': src('lib/apt/parser'),
      '@/web/Config': src('app/apt-shims/web-config'),
      '@/web/map-check': src('lib/apt/web/map-check'),
      '@/web/background/IPC': src('app/apt-shims/ipc'),
      '@/web/overlay/interfaces': src('app/apt-shims/overlay-interfaces'),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // The build machine runs all gates at once: tests of a second or two here took over five there.
    testTimeout: 60_000,
  },
});
