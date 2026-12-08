import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import original from '../../playwright.config';

const { webServer: _server, ...config } = original;
export default defineConfig({
  ...config,
  testDir: fileURLToPath(new URL('../../tests/e2e', import.meta.url)),
  outputDir: fileURLToPath(new URL('./test-results', import.meta.url)),
});
