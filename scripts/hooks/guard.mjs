#!/usr/bin/env node
// Claude Code PreToolUse hook (see .claude/settings.json). Reads the tool call as JSON on stdin.
//  - deny: writing env files (secrets live only in gitignored local files or provider dashboards)
//  - ask:  editing files whose change needs a person's approval (applied migrations, security headers, gates)
//  - ask:  production-affecting commands (database push, function or site deploys, skipping git hooks)
// Anything else: exit 0 with no output, so the normal permission flow applies.
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';

let input = {};
try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { process.exit(0); }
const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const tool = input.tool_name ?? '';
const args = input.tool_input ?? {};

const decide = (permissionDecision, reason) => {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason: reason } }));
  process.exit(0);
};

if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(tool)) {
  const raw = args.file_path ?? args.notebook_path ?? '';
  if (!raw) process.exit(0);
  const abs = isAbsolute(raw) ? raw : join(root, raw);
  const rel = relative(root, abs).replaceAll('\\', '/');
  if (rel.startsWith('..')) process.exit(0); // outside the project: not this hook's business
  const name = rel.split('/').pop();

  if (/^\.env/.test(name) && name !== '.env.example') {
    decide('deny', `ENGINEERING_STANDARDS 4.12: ${rel} holds secrets. Do not write env files; tell the user which value to set.`);
  }
  if (/^supabase\/migrations\/.+\.sql$/.test(rel) && existsSync(abs)) {
    decide('ask', `ENGINEERING_STANDARDS 4.5: ${rel} may already be applied to hosted Supabase. Add a new migration instead unless the owner confirms it was never pushed.`);
  }
  const critical = [
    [/^apps\/web\/public\/_headers$/, 'security headers (CSP, HSTS)'],
    [/^supabase\/config\.toml$/, 'Supabase project config'],
    [/^\.github\/workflows\//, 'CI merge gate'],
    [/^\.githooks\//, 'Git quality gates'],
    [/^scripts\/(check-standards\.mjs|hooks\/)/, 'quality-gate scripts'],
    [/^ENGINEERING_STANDARDS\.md$/, 'the engineering standards (bump version, log in section 8)'],
  ];
  for (const [re, what] of critical) {
    if (re.test(rel)) decide('ask', `Critical file: ${rel} is ${what}. Confirm this change is approved.`);
  }
  process.exit(0);
}

if (tool === 'Bash' || tool === 'PowerShell') {
  const cmd = String(args.command ?? '');
  if (/supabase\s+db\s+(push|reset)/i.test(cmd) && !/--dry-run/.test(cmd)) {
    decide('ask', 'Production database change. Run "npm run test:db" first (or use "npm run db:push", which does). Owner approval required.');
  }
  if (/supabase\s+functions\s+deploy|wrangler\s+(pages\s+)?deploy/i.test(cmd)) {
    decide('ask', 'Production deploy. Run "npm run predeploy" first, then "npm run smoke -- <url>" after. Owner approval required.');
  }
  if (/git\s+(commit|push)\b[^\n]*--no-verify/i.test(cmd)) {
    decide('ask', 'Skipping Git quality gates (--no-verify) needs owner approval (ENGINEERING_STANDARDS section 5).');
  }
}
process.exit(0);
