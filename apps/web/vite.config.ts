import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
  return {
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
