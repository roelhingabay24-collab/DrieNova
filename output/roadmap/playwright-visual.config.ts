import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import original from './playwright.config';

export default defineConfig({
  ...original,
  testDir: fileURLToPath(new URL('.', import.meta.url)),
  testMatch: 'additional-visual.spec.ts',
  outputDir: fileURLToPath(new URL('./visual-results', import.meta.url)),
});
