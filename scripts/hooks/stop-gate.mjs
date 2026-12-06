#!/usr/bin/env node
// Claude Code Stop hook: runs check-standards before Claude finishes. On violations it blocks the stop once
// and hands the list back to Claude to fix; stop_hook_active prevents a loop when it cannot be fixed.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let input = {};
try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { /* run anyway */ }
if (input.stop_hook_active) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const run = spawnSync(process.execPath, [join(root, 'scripts', 'check-standards.mjs'), '--quiet'], { cwd: root, encoding: 'utf8' });
if (run.status === 0) process.exit(0);
process.stdout.write(JSON.stringify({
  decision: 'block',
  reason: `check-standards failed. Fix these before finishing, or tell the user why they cannot be fixed:\n${(run.stderr || run.stdout).trim()}`,
}));
