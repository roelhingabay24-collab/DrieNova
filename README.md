# DrieNova

DrieNova is a trading education, membership and community platform. It is **serverless and free-tier first**:

- **Web:** a React 19 + TypeScript + Vite single-page app, served with Cloudflare Workers static assets.
- **Data, auth and storage:** hosted Supabase (Postgres with row-level security, Auth with TOTP MFA, private Storage).
- **Payments:** direct bank or e-wallet transfer to the owner's own accounts (with optional static QR images), verified by an admin. No payment gateway or other third-party payment service. Automatic verification options are in [ADR 0008](docs/decisions/0008-payment-verification-options.md).

No Docker is used anywhere: not to develop, not to test, not to deploy.

## Repository

```
apps/web/              React SPA (member, public and admin route trees)
packages/shared/       Money, time, access-window and validation logic shared by web and tests
supabase/migrations/   Schema, access (RLS + grants), RPCs, storage, hardening (applied in order)
supabase/functions/    get-signed-media and activate-account (Deno)
supabase/tests/        Database tests: real migrations in in-process Postgres (PGlite)
tests/e2e/             Playwright UI tests (backend intercepted) and the design-lab review
scripts/               check-contrast.mjs (WCAG contrast of every token pair)
docs/                  Architecture, security, deployment, operations, design, ADRs, evidence ledger
```

## Develop

Requirements: Node 24+ and npm. Microsoft Edge is needed for the local UI tests, or set `PW_CHANNEL=chromium`.

```bash
npm install
npm run dev                           # http://localhost:5173
```

### Connect the backend

The app needs a Supabase project. Without one it shows a "Backend not connected" notice.

```bash
cp .env.example .env   # at the repository root; keep the two VITE_ values and point them at the Supabase project
```

Vite reads env files from the repository root. Members sign in at `/login`; staff sign in at `/admin/login`. Sign-up is invitation-only; the first owner account is created as in `docs/deployment.md` §6.

## Check

| Command | What it runs |
|---|---|
| `npm run typecheck` | `tsc` for shared and web |
| `npm test` | Vitest: database (PGlite, real migrations), unit and component tests |
| `npm run check:functions` | `deno check` of all edge functions (`npx -y deno@2.9.6` works without installing Deno) |
| `npm run check:contrast` | WCAG 4.5:1 for every text/background token pair |
| `npm run test:e2e` | Playwright in Edge, desktop and mobile, against intercepted Supabase |
| `npm run build` | Production build into `apps/web/dist` |
| `npm run check:standards` | Policy gate from [ENGINEERING_STANDARDS.md](ENGINEERING_STANDARDS.md): secrets, env files, RLS, `search_path`, owner constraints |
| `npm run ci` | standards gate, typecheck, test, contrast and build |
| `npm run smoke -- <url>` | After a deploy: site routes, security headers and assets (site only) |

`npm run smoke -- <site URL> --supabase-url <Supabase origin>` also checks credential-free OPTIONS preflights for both Edge Functions. It does not verify activation, JWT enforcement, entitlements or playback; see the separate staging gates in [deployment.md](docs/deployment.md).

`npm install` also installs Git hooks from `.githooks/`: `pre-commit` runs the standards gate, and `pre-push` runs typecheck and tests.

## Design exploration

Run `npm run dev` and open `/design-lab`. Five member-home concepts run on sample data, with an accessible switcher and light/dark themes. Read [docs/design/design-exploration.md](docs/design/design-exploration.md) for the recommendation. The owner chose a Linear-style direction; see §8 of that document.

## Deploy

See [docs/deployment.md](docs/deployment.md). Read [docs/evidence-ledger.md](docs/evidence-ledger.md) first: it lists what has and has not been verified against real services.
