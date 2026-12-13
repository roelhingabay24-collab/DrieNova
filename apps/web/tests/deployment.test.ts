// @vitest-environment node

import { afterEach, describe, expect, it, vi } from 'vitest';
import configureVite from '../vite.config';

const build = { command: 'build', mode: 'production' } as const;
const serve = { command: 'serve', mode: 'development' } as const;
const url = 'https://fixture.supabase.test';
const key = 'fixture-anon-key';
const productionUrl = 'https://ttjnhjytdtgvjigudwom.supabase.co';

const jwtRole = (jwt: string) => JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString('utf8')).role;

function stubSupabase(supabaseUrl: string, supabaseKey: string) {
  vi.stubEnv('VITE_SUPABASE_URL', supabaseUrl);
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', supabaseKey);
}

afterEach(() => vi.unstubAllEnvs());

describe('production build Supabase connection', () => {
  it.each([[true], [false]])('uses the committed public project when neither value is set (Workers CI: %s)', (workersCi) => {
    vi.stubEnv('WORKERS_CI', workersCi ? '1' : undefined);
    stubSupabase('', '');

    expect(() => configureVite(build)).not.toThrow();
    expect(process.env.VITE_SUPABASE_URL).toBe(productionUrl);
    // Only the public anon role may ever be committed.
    expect(jwtRole(process.env.VITE_SUPABASE_ANON_KEY ?? '')).toBe('anon');
  });

  it.each([
    ['', key],
    [url, ''],
  ])('stops when only one Supabase value is set (%j, %j)', (supabaseUrl, supabaseKey) => {
    vi.stubEnv('WORKERS_CI', '1');
    stubSupabase(supabaseUrl, supabaseKey);

    expect(() => configureVite(build)).toThrow('Set both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, or neither');
  });

  it('keeps explicitly configured values', () => {
    vi.stubEnv('WORKERS_CI', '1');
    stubSupabase(url, key);

    expect(() => configureVite(build)).not.toThrow();
    expect(process.env.VITE_SUPABASE_URL).toBe(url);
    expect(process.env.VITE_SUPABASE_ANON_KEY).toBe(key);
  });

  it('leaves the dev server unconnected without values, so the app shows Backend not connected', () => {
    stubSupabase('', '');

    expect(() => configureVite(serve)).not.toThrow();
    expect(process.env.VITE_SUPABASE_URL).toBe('');
  });
});
