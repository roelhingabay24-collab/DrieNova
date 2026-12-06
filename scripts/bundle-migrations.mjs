#!/usr/bin/env node
// Builds supabase/bundle.sql: every migration in order, in one transaction, for pasting into the
// Supabase dashboard SQL Editor when the CLI cannot be used (no login or database password needed).
// It also records each version in supabase_migrations.schema_migrations, exactly like `supabase db push`,
// so a later `db push` skips them instead of applying them twice.
//
//   node scripts/bundle-migrations.mjs            all migrations (new, empty project)
//   node scripts/bundle-migrations.mjs --from 20261206001100   only that version and later
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'supabase/migrations';
const fromIdx = process.argv.indexOf('--from');
const from = fromIdx > -1 ? process.argv[fromIdx + 1] : null;
const files = readdirSync(dir).filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort()
  .filter((f) => !from || f.slice(0, 14) >= from);
if (files.length === 0) { console.error('No migrations selected.'); process.exit(1); }

const quote = (s) => `'${s.replace(/'/g, "''")}'`;
let out = `-- DrieNova: ${files.length} migration(s), generated ${new Date().toISOString()} by scripts/bundle-migrations.mjs.
-- Paste all of this into Supabase Dashboard -> SQL Editor -> New query, then Run.
-- It runs in one transaction: if anything fails, nothing is applied.
begin;
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text not null primary key, statements text[], name text);
`;
for (const f of files) {
  const version = f.slice(0, 14);
  const name = f.slice(15, -4);
  out += `\n-- ===================================================== ${f}\n`;
  out += `do $guard$ begin if exists (select 1 from supabase_migrations.schema_migrations where version = ${quote(version)}) then raise exception 'Migration ${version} is already applied. Re-run the bundler with --from <next version>.'; end if; end $guard$;\n`;
  out += readFileSync(join(dir, f), 'utf8').replace(/\s*$/, '\n');
  out += `insert into supabase_migrations.schema_migrations (version, name) values (${quote(version)}, ${quote(name)});\n`;
}
out += '\ncommit;\n';
writeFileSync('supabase/bundle.sql', out);
console.log(`Wrote supabase/bundle.sql: ${files.length} migration(s), ${(out.length / 1024).toFixed(0)} KB.`);
