import { defineConfig } from 'vitest/config';

// The common gate: the shared code and the borders between the games.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], environment: 'node' } });
