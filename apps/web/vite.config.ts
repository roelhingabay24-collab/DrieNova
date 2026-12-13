import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

// Env files (.env, .env.local, .env.[mode]) are read from the repository root.
const envDir = fileURLToPath(new URL('../..', import.meta.url));

// Public connection to the production Supabase project (owner decision 2026-12-13). Both values are
// sent to every browser anyway; the anon role can do only what RLS and grants allow. Builds without
// their own values (Cloudflare Workers Builds) use these, so no dashboard build variables are needed.
// Never put a service-role or sb_secret_ key here: check-standards allows only an anon-role JWT, only in this file.
const PUBLIC_SUPABASE = {
  url: 'https://ttjnhjytdtgvjigudwom.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR0am5oanl0ZHRndmppZ3Vkd29tIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0ODUyMDIsImV4cCI6MjExMjA2MTIwMn0.tM6lkWWa6dVmdqa3apEJ1xzX9VjNRgdPrh3_bGhxwPg',
};

export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    const env = loadEnv(mode, envDir, 'VITE_SUPABASE_');
    const url = env.VITE_SUPABASE_URL?.trim();
    const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim();
    if (Boolean(url) !== Boolean(anonKey)) {
      throw new Error('Set both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, or neither to build for the production project.');
    }
    if (!url) {
      process.env.VITE_SUPABASE_URL = PUBLIC_SUPABASE.url;
      process.env.VITE_SUPABASE_ANON_KEY = PUBLIC_SUPABASE.anonKey;
    }
  }

  return {
  envDir,
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: 5173, strictPort: true },
  build: {
    target: 'es2022',
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/, priority: 30 },
            { name: 'vendor-supabase', test: /node_modules[\\/]@supabase[\\/]/, priority: 25 },
            { name: 'vendor-query', test: /node_modules[\\/]@tanstack[\\/]/, priority: 20 },
          ],
        },
      },
    },
  },
  };
});
