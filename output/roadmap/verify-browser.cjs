const { spawn } = require('node:child_process');
const path = require('node:path');

async function run() {
  const port = Number(process.env.PW_PORT ?? 5218);
  process.env.PW_PORT = String(port);
  process.env.VITE_SUPABASE_URL = 'https://fixture.supabase.test';
  process.env.VITE_SUPABASE_ANON_KEY = 'fixture-anon-key';
  const root = path.resolve(__dirname, '../..');
  const config = process.env.DRIENOVA_PLAYWRIGHT_CONFIG ?? 'playwright.config.ts';
  const { createServer } = await import('vite');
  const server = await createServer({ root: path.join(root, 'apps/web'), server: { port, strictPort: true } });
  await server.listen();
  try {
    process.exitCode = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [
        require.resolve('@playwright/test/cli'), 'test', '-c', path.join(__dirname, config), ...process.argv.slice(2),
      ], { cwd: root, stdio: 'inherit' });
      child.once('error', reject);
      child.once('exit', (status) => resolve(status ?? 1));
    });
  } finally {
    await server.close();
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
