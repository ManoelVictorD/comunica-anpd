import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/**/*.ts'],
      exclude: ['src/server.ts'],
      thresholds: { statements: 89, branches: 70, functions: 97, lines: 94 },
    },
    
    environment: 'node',
    testTimeout: 60_000,
    hookTimeout: 60_000,
    poolOptions: {
      threads: { singleThread: true },
    },
  },
});
