import { defineConfig } from '@playwright/test';
import config from '../roadmap/playwright.config';

export default defineConfig({ ...config, testDir: '.', outputDir: './test-results' });
