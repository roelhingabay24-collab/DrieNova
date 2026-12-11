import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'db',
          include: ['supabase/tests/**/*.test.ts'],
          environment: 'node',
          testTimeout: 60_000,
          hookTimeout: 120_000,
        },
      },
      {
        test: {
          name: 'unit',
          include: ['packages/shared/test/**/*.test.ts', 'supabase/functions/_shared/**/*.test.ts', 'scripts/**/*.test.mjs'],
          environment: 'node',
        },
      },
      'apps/web/vitest.config.ts',
    ],
  },
});
