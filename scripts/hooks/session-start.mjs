#!/usr/bin/env node
// Claude Code SessionStart hook: puts a short pointer to the standards in context (not the whole file).
const context = [
  'DrieNova engineering standards apply: read ENGINEERING_STANDARDS.md sections 2-3 and the discipline sections your change touches before implementing.',
  'Hard constraints: no Docker; bank transfers only (no gateways); access enforced in Postgres RLS/RPCs; Linear-style dark UI.',
  'Gates: check:standards runs when you stop; edits to env files are blocked; applied migrations, CI, hooks and deploys need approval.',
  'Never report a check as passing unless it ran and passed.',
].join('\n');
process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context } }));
