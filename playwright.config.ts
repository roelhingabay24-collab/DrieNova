import { defineConfig, devices } from '@playwright/test';

// E2E/visual checks run the real SPA against intercepted Supabase HTTP calls (synthetic fixtures in
// tests/e2e/fixtures.ts). They verify rendering, navigation, guards and client behaviour, not the
// backend: database rules are covered by supabase/tests on PGlite. Uses the installed Edge browser.
// Ports can be moved (PW_PORT, PW_DEMO_PORT) so tests never collide with a dev server you already have open.
const port = Number(process.env.PW_PORT ?? 5173);
export const demoPort = Number(process.env.PW_DEMO_PORT ?? 5174);

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'tests/e2e/.results',
  fullyParallel: false,
  // One worker: the suite runs three dev servers; parallel browsers on a busy laptop caused load timeouts.
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${port}`,
    channel: process.env.PW_CHANNEL ?? 'msedge',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Edge'], viewport: { width: 1366, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel: process.env.PW_CHANNEL ?? 'msedge' } },
  ],
  webServer: [
    {
      command: `npm run dev -w @drienova/web -- --port ${port} --strictPort --bypass-lock`,
      url: `http://localhost:${port}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { VITE_SUPABASE_URL: 'https://fixture.supabase.test', VITE_SUPABASE_ANON_KEY: 'fixture-anon-key' },
    },
    {
      // No backend configured: the app falls back to its built-in demo backend (tests/e2e/demo.spec.ts).
      command: `npm run dev -w @drienova/web -- --port ${demoPort} --strictPort --bypass-lock`,
      url: `http://localhost:${demoPort}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' },
    },
  ],
});
