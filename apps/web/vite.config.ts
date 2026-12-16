import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Env files (.env, .env.local, .env.[mode]) are read from the repository root.
const envDir = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig(({ command }) => {
  if (command === 'build' && process.env.WORKERS_CI === '1') {
    const missing = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']
      .filter((name) => !process.env[name]?.trim());
    if (missing.length) {
      throw new Error(`Missing Cloudflare build variables: ${missing.join(', ')}. Set them in Settings > Build > Build variables and secrets, then retry the build.`);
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
    // Never inline fonts as data: URIs. The CSP allows fonts only from 'self' (public/_headers),
    // so an inlined small font subset is blocked in production. Other small assets keep the default.
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf|eot)$/i.test(file) ? false : undefined),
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
