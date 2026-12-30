// @vitest-environment node

import { readFileSync } from 'node:fs';
import { parseConfigFileTextToJson } from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';
import configureVite from '../vite.config';

const build = { command: 'build', mode: 'production' } as const;
const url = 'https://fixture.supabase.test';
const key = 'fixture-anon-key';

afterEach(() => vi.unstubAllEnvs());

describe('Cloudflare Workers build', () => {
  it('declares a Wrangler preview and serves the built SPA from the same assets directory', () => {
    const source = readFileSync(new URL('../../../wrangler.jsonc', import.meta.url), 'utf8');
    const { config, error } = parseConfigFileTextToJson('wrangler.jsonc', source);
    expect(error).toBeUndefined();
    expect(config.previews).toEqual(expect.any(Object));
    expect(config.assets).toMatchObject({
      directory: './apps/web/dist',
      not_found_handling: 'single-page-application',
    });
  });

  it.each([
    ['', key, 'VITE_SUPABASE_URL'],
    [url, '', 'VITE_SUPABASE_ANON_KEY'],
    ['', '', 'VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY'],
  ])('stops when a required Supabase value is missing', (supabaseUrl, supabaseKey, missing) => {
    vi.stubEnv('WORKERS_CI', '1');
    vi.stubEnv('VITE_SUPABASE_URL', supabaseUrl);
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', supabaseKey);

    expect(() => configureVite(build)).toThrow(`Missing Cloudflare build variables: ${missing}.`);
  });

  it('allows a configured deployment build', () => {
    vi.stubEnv('WORKERS_CI', '1');
    vi.stubEnv('VITE_SUPABASE_URL', url);
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', key);

    expect(() => configureVite(build)).not.toThrow();
  });

  it('allows a local build without Supabase', () => {
    vi.stubEnv('WORKERS_CI', undefined);
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');

    expect(() => configureVite(build)).not.toThrow();
  });
});

describe('font assets and the CSP', () => {
  it('never inlines fonts as data: URIs, because font-src allows only self', () => {
    const limit = configureVite(build).build?.assetsInlineLimit as (file: string, content: Buffer) => boolean | undefined;
    const tiny = Buffer.alloc(100);
    expect(limit('/src/fonts/inter-latin-ext.woff2', tiny)).toBe(false);
    expect(limit('/src/fonts/mono.woff', tiny)).toBe(false);
    expect(limit('/src/icon.svg', tiny)).toBeUndefined();
  });
});
