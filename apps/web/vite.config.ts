import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

// Env files (.env, .env.local, .env.[mode]) are read from the repository root.
const envDir = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, envDir, 'VITE_'), ...process.env };
  return {
  envDir,
  plugins: [react(), tailwindcss()],
  // Always a literal, so a build without demo mode can drop the demo backend entirely.
  define: { 'import.meta.env.VITE_DEMO_MODE': JSON.stringify(env.VITE_DEMO_MODE ?? '') },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: 5173, strictPort: true },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
  };
});
