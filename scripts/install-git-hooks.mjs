#!/usr/bin/env node
// Runs on `npm install` (the "prepare" script): points Git at the versioned hooks in .githooks/.
// Skipped in CI and outside a Git checkout, so it never fails an install.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
if (process.env.CI || !existsSync(join(root, '.git'))) process.exit(0);
try {
  for (const hook of ['pre-commit', 'pre-push']) chmodSync(join(root, '.githooks', hook), 0o755);
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: root, stdio: 'ignore' });
  console.log('Git hooks installed (.githooks: pre-commit, pre-push).');
} catch (error) {
  console.warn(`Git hooks not installed: ${error.message}`);
}
