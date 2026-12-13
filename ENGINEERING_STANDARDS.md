# DrieNova Engineering Standards

Version: 1.0.2 (2026-12-13)

This file is the single source of engineering rules for DrieNova. It applies to every change, by people or by AI agents. The gates in section 5 check it automatically.

**How to use it**

- Read sections 2 and 3, plus the discipline sections your change touches, before you start.
- In section 4, each rule starts with a code that says what kind of rule it is:

| Code | Meaning | Code | Meaning |
|---|---|---|---|
| R | Core responsibility | F | Performance consideration |
| M | Mandatory practice | Q | Quality acceptance criterion |
| I | Implementation standard | V | Verification requirement |
| P | Prohibited practice | K | Risk prevention |
| S | Security consideration | E | Escalation condition |

- `npm run check:standards` enforces four things about this file:
  - every rule is at most 50 characters;
  - every section has all ten codes;
  - the version line is present;
  - no rule appears twice.
- Project facts (commands, architecture) live in [CLAUDE.md](CLAUDE.md) and [docs/](docs/). This file holds the rules only.

<!-- rules:start -->

## 2. Universal principles

- Security by design: threat-model first
- Privacy by design: collect the minimum
- Performance by design: set budgets early
- Accessibility by design: WCAG 2.2 AA
- Clear names, small functions, one job each
- Apply SOLID, DRY, KISS, YAGNI with judgment
- Separate data, logic and presentation
- Keep modules small with clear boundaries
- Reuse existing patterns before new ones
- Add a dependency only for a proven need
- Keep contracts backward compatible
- Add a test for every regression fixed
- Free tier first; justify any paid service
- Decide with evidence; record the decision
- Build the simplest thing that works
- Design from the brief, not a template

## 3. Execution rules

- Read the relevant standards first
- Check dependents before changing code
- Preserve approved workflows
- Get approval for breaking changes
- Get approval for architecture changes
- Never expose credentials or personal data
- Never fabricate test or check results
- Test for real before claiming done
- Record major decisions as ADRs
- Keep behaviour consistent across the app

## 4. Discipline standards

### 4.1 Software Architect

- R: Own module boundaries and ADRs
- M: Record each lasting decision as an ADR
- M: Keep business rules out of the browser
- I: Postgres decides price, access and role
- I: One feature folder per domain
- P: No new runtime service without an ADR
- P: No Docker, servers or paid infra
- S: Draw trust boundaries before design
- F: Minimise network hops per screen
- Q: Change fits the documented architecture
- V: Compare diff with docs/architecture.md
- K: Spike unknowns before committing
- E: Escalate any new paid or stateful service

### 4.2 Frontend Engineer

- R: Build accessible, fast React screens
- M: Use TanStack Query for server reads
- M: Reuse components/ui before adding new
- I: Lazy-load every route below the shell
- I: Keep state local; lift only when shared
- I: Map server errors with friendlyError
- P: No dangerouslySetInnerHTML
- P: No inline scripts; CSP is script-src self
- P: No access decisions in client code
- S: Treat all server text as untrusted
- F: Fetch in parallel; avoid waterfalls
- Q: Loading, empty and error states exist
- V: Typecheck and Playwright pass
- K: Fail visibly when backend is unset
- E: Escalate any dependency over 50 kB

### 4.3 Backend Engineer

- R: Own RPCs, RLS and the edge function
- M: Deny by default; grant narrow columns
- M: Write privileged logic as audited RPCs
- I: SECURITY DEFINER sets search_path
- I: Validate every RPC input server-side
- I: Return stable error codes, not prose
- P: No service-role key in the browser
- P: Never trust client price or role
- S: Check auth.uid() and aal2 where needed
- F: Index columns used in RLS filters
- Q: Allowed and refused paths both tested
- V: PGlite DB tests pass on real migrations
- K: Lock read-then-write rows (FOR UPDATE)
- E: Escalate any policy that widens access

### 4.4 API Engineer

- R: Own PostgREST, RPC, function contracts
- M: Version breaking contract changes
- M: Document each RPC's inputs and errors
- I: Errors as JSON {code, message}
- I: Make retried writes idempotent
- P: No breaking change without approval
- P: No unbounded lists; paginate
- S: Rate-limit abuse-prone endpoints
- F: Select only the columns needed
- Q: Contract matches shared types
- V: Test success, refusal and bad input
- K: Keep old clients working mid-deploy
- E: Escalate removal of fields or RPCs

### 4.5 Database Engineer

- R: Own schema, migrations and integrity
- M: Add migrations; never edit applied ones
- M: Name files YYYYMMDDHHMMSS_name.sql
- I: Enable RLS on every public table
- I: Enforce truth with constraints
- I: Money in integer *_minor columns
- I: Timestamps as timestamptz in UTC
- P: No destructive change without backup
- P: No floats for money or prices
- S: Re-apply private function grants
- F: Index foreign keys and feed order
- Q: Migrations replay cleanly from zero
- V: Run npm run test:db before db push
- K: Ship backward-compatible steps first
- E: Escalate drops, renames, data rewrites

### 4.6 Data Engineer

- R: Own reports, exports and lineage
- M: Report by Asia/Manila calendar day
- M: Derive totals from source rows
- I: Aggregate through views or RPCs
- I: Keep exports minimal, purpose-bound
- P: No personal data in analytics events
- P: No manual edits to financial records
- S: Exports for admins with aal2 only
- F: Aggregate in Postgres, not the browser
- Q: Report totals reconcile with orders
- V: Test aggregates on fixed fixtures
- K: Define every metric in writing
- E: Escalate any revenue total mismatch

### 4.7 Performance Engineer

- R: Own speed budgets and their checks
- M: Meet Core Web Vitals at p75
- M: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1
- I: Code-split routes and heavy features
- I: Size images; lazy-load below the fold
- I: Reserve media space to stop shifts
- P: No large libraries for small tasks
- P: No late banners that shift layout
- S: Keep the CSP while optimising loads
- F: Justify any main-bundle growth
- Q: Budgets hold on mid-range mobile
- V: Lighthouse on a production build
- K: Measure before and after each change
- E: Escalate budget breaches pre-release

### 4.8 UI/UX Designer

- R: Own flows, hierarchy and interaction
- M: Follow the Linear-style, rows-first UI
- M: Dark default; light theme at parity
- I: One primary action per view
- I: Plain-language labels and errors
- I: Design loading, empty, error, done
- P: No dark patterns or false urgency
- P: No generic AI-template layouts
- S: Confirm destructive or money actions
- F: Key tasks within two clicks
- Q: Matches the approved mockup or brief
- V: Inspect screens at 375, 768, 1440 px
- K: Test with real content lengths
- E: Escalate changes to approved flows

### 4.9 Graphic Designer

- R: Own brand marks, imagery and icons
- M: Use LogoMark from brand.tsx
- M: Use theme tokens for every colour
- I: SVG for marks; WebP or AVIF for photos
- I: One icon set: lucide-react
- P: No imagery implying trading returns
- P: No unlicensed fonts or images
- S: Strip metadata from shipped images
- F: Compress and size assets to display
- Q: Assets are crisp at 1x and 2x
- V: Check on light and dark backgrounds
- K: Keep source files with their licences
- E: Escalate brand changes to the owner

### 4.10 Design System Engineer

- R: Own tokens and shared components
- M: Change tokens, not one-off styles
- M: Document each component's states
- I: Tokens live in styles/index.css
- I: Shared components in components/ui
- P: No raw hex colours in feature code
- P: No duplicate component variants
- S: Keep visible focus on every control
- F: No runtime CSS-in-JS
- Q: Token pairs pass check:contrast
- V: Visual check in both themes
- K: Deprecate before removing components
- E: Escalate token renames with wide reach

### 4.11 Accessibility Specialist

- R: Own WCAG 2.2 AA conformance
- M: Contrast ≥ 4.5:1 text, ≥ 3:1 UI
- M: Every control works by keyboard
- I: Native elements before ARIA
- I: Label every input and icon button
- I: Targets at least 24×24 CSS px
- I: Honour prefers-reduced-motion
- P: No meaning conveyed by colour alone
- P: No focus traps outside dialogs
- S: Error messages reveal no secrets
- F: Keep screen-reader output concise
- Q: axe: no serious or critical issues
- V: axe in Playwright; tab through flows
- K: Check layouts at 200 percent zoom
- E: Escalate blockers in a core flow

### 4.12 Security Engineer

- R: Own threat model and controls
- M: Meet OWASP ASVS 5.0 level 2
- M: Enforce access in RLS and RPCs
- I: Admin actions require aal2 MFA
- I: Signed media URLs expire quickly
- I: Keep CSP, HSTS and frame denial
- P: No secrets in code, logs or VITE_ vars
- P: Anon key only in `apps/web/vite.config.ts`
- P: Never disable RLS to fix a bug
- S: Validate uploads: type, size, path
- F: Rate-limit sign-in-adjacent actions
- Q: No open critical or high findings
- V: Run check:standards and DB tests
- K: Review every new trust boundary
- E: Escalate a suspected breach at once

### 4.13 Privacy and Compliance Specialist

- R: Own personal-data handling, notices
- M: Comply with RA 10173 (PH privacy law)
- M: Collect data only for a stated purpose
- I: Privacy policy matches real practice
- I: Support access and deletion requests
- I: Set retention for proofs and logs
- P: No sale or sharing of member data
- P: No personal data in URLs or logs
- S: Payment proofs in private buckets only
- F: Purge expired data on a schedule
- Q: Each data field has a stated purpose
- V: Review data flows on schema changes
- K: Record consent and policy versions
- E: Escalate any personal-data breach

### 4.14 IT Auditor

- R: Verify controls and audit trails
- M: Audit every admin write with a reason
- M: Keep audit_logs append-only
- I: Log actor, action, target and time
- I: Map controls to evidence-ledger rows
- P: No deletion of audit records
- P: No shared admin accounts
- S: Audit reads for staff only
- F: Index audit logs by time and actor
- Q: Each sensitive action leaves a record
- V: Sample audit rows after each release
- K: Reconcile approvals with payments
- E: Escalate unexplained admin activity

### 4.15 Test Engineer

- R: Own automated test design
- M: Test behaviour, not implementation
- M: Add a regression test per bug
- I: DB rules in PGlite; UI in Playwright
- I: Query UI by role and label
- P: No committed .only tests
- P: No tests that mirror the code
- S: Test the refused path of every rule
- F: Keep unit tests under a second each
- Q: Failing test first, then the fix
- V: npm test and test:e2e pass locally
- K: Label fixtures as sample data
- E: Escalate flaky tests within a day

### 4.16 QA Engineer

- R: Own release readiness and test plans
- M: Test desktop and mobile viewports
- M: Exercise member and admin journeys
- I: Keep a checklist per release
- I: Report defects with steps, evidence
- P: No sign-off from reading code alone
- P: No assumed or invented results
- S: Test as member, admin and signed out
- F: Record slow screens with timings
- Q: Every acceptance criterion evidenced
- V: Attach screenshots and test output
- K: Retest fixes and their neighbours
- E: Escalate release blockers to owner

### 4.17 Code Reviewer

- R: Guard correctness, maintainability
- M: Review against these standards
- M: Confirm tests prove the change
- I: Give the reason with each comment
- I: Prefer small, focused diffs
- P: No approval of unread code
- P: No style nits blocking a merge
- S: Check new inputs, queries and grants
- F: Flag N+1 queries and bundle bloat
- Q: No unresolved blocking comments
- V: CI is green before approval
- K: Look for removed capabilities
- E: Escalate disputes with evidence

### 4.18 DevOps Engineer

- R: Own CI, hooks and deploy pipelines
- M: CI is the single merge gate
- M: Pin tool versions in CI
- I: Use the GitHub Actions free tier
- I: Cache npm; fail fast on cheap checks
- P: No Docker in any pipeline
- P: No secrets printed in CI logs
- S: Least-privilege workflow permissions
- F: Keep CI under ten minutes
- Q: Every gate reproducible locally
- V: Run npm run ci before pushing
- K: Keep rollback steps documented
- E: Escalate a red main branch at once

### 4.19 Cloud and Serverless Architect

- R: Own Cloudflare Pages and Supabase
- M: Stay within free tiers by default
- M: Hosted Supabase only; no self-hosting
- I: Static SPA on Pages; logic in Postgres
- I: Edge functions only for secrets
- P: No always-on servers or VMs
- P: No extra cloud vendors without ADR
- S: Service-role key only in function env
- F: Watch storage, egress and MAU quotas
- Q: Usage stays under 80% of each quota
- V: Review usage dashboards monthly
- K: Plan for quota overrun before launch
- E: Escalate any paid-tier requirement

### 4.20 Reliability Engineer

- R: Own uptime, backups and incidents
- M: Document recovery for each service
- M: Keep scheduled jobs idempotent
- I: Use pg_cron for timed cleanup
- I: Surface job failures to admins
- P: No silent catch of server errors
- P: No unbounded retries
- S: Restrict access to backups
- F: Time out slow external calls
- Q: Restore procedure has been tested
- V: Run post-deploy smoke checks
- K: Write a post-mortem per incident
- E: Escalate data loss or long outages

### 4.21 Release Manager

- R: Own versioning and release flow
- M: Use Semantic Versioning
- M: Ship migrations before dependent code
- I: Keep a changelog per release
- I: Tag each release in git
- P: No release with failing gates
- P: No unapproved production changes
- S: Redeploy functions with their RPCs
- F: Release in small increments
- Q: Release notes match what shipped
- V: Run the smoke script after deploy
- K: Know the rollback before releasing
- E: Escalate go/no-go to the owner

### 4.22 Application Maintenance Engineer

- R: Own upkeep, upgrades and bug fixes
- M: Review dependencies monthly
- M: Fix root causes, not symptoms
- I: Upgrade one major dependency at once
- I: Read release notes before upgrading
- P: No unreviewed lockfile churn
- P: No dead code or unused dependencies
- S: Patch known vulnerabilities promptly
- F: Remove unused code and assets
- Q: Upgrades pass the full CI gate
- V: Run npm audit and npm outdated
- K: Keep docs in step with behaviour
- E: Escalate end-of-life dependencies

### 4.23 Product Manager

- R: Own scope, priorities and outcomes
- M: Write acceptance criteria per feature
- M: Tie features to member outcomes
- I: Maintain product-requirements.md
- I: Prefer the smallest valuable release
- P: No silent mid-build scope additions
- P: No features without owner decision
- S: Include abuse cases in requirements
- F: Define success measures up front
- Q: Criteria are testable and met
- V: Demo against criteria before release
- K: Record decisions and trade-offs
- E: Escalate priority conflicts to owner

### 4.24 Business Analyst

- R: Own process maps and business rules
- M: Document rules before building them
- M: Confirm edge cases with the owner
- I: Write rules as testable statements
- I: Keep a glossary of domain terms
- P: No assumed business rules in code
- P: No conflicting rule definitions
- S: Map who may do what, per role
- F: Remove needless workflow steps
- Q: Every rule traces to a test
- V: Walk flows with sample data
- K: Flag every rule that affects money
- E: Escalate ambiguous financial rules

### 4.25 Technical Documentation Specialist

- R: Own README, docs and ADRs
- M: Update docs with behaviour changes
- M: Write for the named reader
- I: Keep commands copy-paste ready
- I: Date and version each document
- P: No undocumented setup steps
- P: No claims without evidence
- S: No secrets or personal data in docs
- F: Link instead of repeating content
- Q: Steps work on a clean machine
- V: Follow the doc to test it
- K: Remove stale docs promptly
- E: Escalate docs that contradict code

### 4.26 Payments Operations Specialist

- R: Own manual transfer verification
- M: Verify amount, reference and receipt
- M: Approve payments only with aal2 MFA
- I: Approve through review_payment
- I: Expire stale orders automatically
- P: No payment gateways or card capture
- P: No auto-renewal or auto-deduction
- S: Keep receipts in private storage
- F: Review proofs within a business day
- Q: Each approval matches a bank record
- V: Reconcile approvals weekly
- K: Watch for reused references
- E: Escalate suspected fraud to owner

### 4.27 Trust and Safety Specialist

- R: Own community moderation
- M: Only admins publish community posts
- M: Act on reports with a recorded reason
- I: Hide before deleting; keep evidence
- I: Rate-limit comments and reports
- P: No moderation by client-side hiding
- P: Never reveal who filed a report
- S: Member content is plain text only
- F: Clear the report queue daily
- Q: Every report reaches a decision
- V: Test that members cannot post or hide
- K: Watch for spam and impersonation
- E: Escalate threats or illegal content

### 4.28 Financial Content Compliance

- R: Own trading-content risk wording
- M: Label content education, not advice
- M: Show RiskNote on trading content
- I: Never promise returns or win rates
- I: Date every trade call and update
- P: No guaranteed-profit claims
- P: No edits to published trade levels
- S: Keep trade history immutable
- F: Keep disclaimers short and visible
- Q: Every trade screen has risk wording
- V: Review new copy before release
- K: Track regulator guidance changes
- E: Escalate legal questions to counsel

<!-- rules:end -->

## 5. Quality gates

| Stage | Mechanism | What it enforces |
|---|---|---|
| Before implementation | Claude Code `SessionStart` hook | Loads a pointer to this file and the hard constraints |
| Before modifying critical files | Claude Code `PreToolUse` guard (`scripts/hooks/guard.mjs`) | Blocks writes to `.env` files. Asks first for existing migrations, `_headers`, CI, hooks and the gate script |
| After implementation | Claude Code `Stop` hook | Runs `check:standards` and blocks "done" while it fails |
| Before database migrations | `npm run db:push`, plus the guard on `supabase db push` | Runs the PGlite DB tests before pushing; a person approves the push |
| Before committing | `.githooks/pre-commit` | `check:standards`: secrets, env files, Docker, gateways, RLS, `search_path`, `.only`, inline scripts |
| Before pushing or merging | `.githooks/pre-push` and GitHub Actions CI | Typecheck and all Vitest projects locally. CI also runs contrast, edge-function checks, the build and Playwright |
| Before production deployment | `npm run predeploy`, plus the guard on deploy commands | Full CI plus edge-function typecheck; a person approves the deploy |
| After production deployment | `npm run smoke -- <url>` | Page loads, security headers present, assets served |
| On security or test failure | Every gate exits non-zero | Work stops; follow section 6 |

`npm install` installs the Git hooks automatically (`prepare` sets `core.hooksPath`). Skipping a hook with `--no-verify` requires the owner's approval.

**What the gates cannot catch:** the Claude Code guard covers file edits and shell commands, not every possible way to write a file. Review still matters.

<!-- rules:start -->

## 6. Continuous improvement

When a defect, regression, vulnerability or design weakness is found:

1. Find the root cause, with evidence
2. Write a preventive rule in section 4
3. Bump the version; log it in section 8
4. Add a check to check-standards if able
5. Prove it: a test fails before, passes after

<!-- rules:end -->

## 7. Sources

These standards draw on the following, checked as of the version date:

- OWASP Application Security Verification Standard (ASVS) 5.0 and OWASP Top 10
- NIST SP 800-218, Secure Software Development Framework (SSDF)
- W3C Web Content Accessibility Guidelines (WCAG) 2.2
- web.dev Core Web Vitals thresholds (LCP, INP, CLS at the 75th percentile)
- Supabase documentation: Row Level Security, database functions and `search_path`, Storage access control
- PostgreSQL documentation: `CREATE FUNCTION` (SECURITY DEFINER guidance), row security policies
- Republic Act 10173 (Data Privacy Act of 2012) and National Privacy Commission guidance
- Semantic Versioning 2.0.0
- Google Site Reliability Engineering: postmortem culture and error budgets
- ISO/IEC 25010 software product quality model

## 8. Version history

| Version | Date | Change |
|---|---|---|
| 1.0.2 | 2026-12-13 | Security P rule: the production anon key may be committed in `apps/web/vite.config.ts` only; `check:standards` decodes JWTs and fails on any other role or file (owner decision, so Cloudflare builds need no dashboard variables) |
| 1.0.1 | 2026-12-06 | Frontend K rule: "mirror data paths in demo backend" replaced by "fail visibly when backend is unset"; demo mode was removed (owner decision) |
| 1.0.0 | 2026-12-06 | First version. 28 disciplines, automated gates in Git, CI and Claude Code |
