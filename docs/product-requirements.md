# Product requirements: MVP scope status

Version 0.1 (2026-12-06). Requirements source: `DrieNova_Architecture_MVP.md` (owner-supplied). The business requirements have not been changed. Where the document left a choice open, a default was implemented, and it is listed as a **pending owner decision**.

## Scope status

Legend:
- **Built + tested:** implemented, and covered by executed tests.
- **Built:** implemented and type-checked, with no dedicated behavioural test.
- **Not verified live:** works locally; never run against real services.

| Area | Status |
|---|---|
| Public site: landing, catalog, course detail, pricing, legal drafts | Built + tested (E2E) |
| Auth: sign up, sign in, password reset, TOTP MFA | Built + tested (E2E with intercepted backend). Not verified live. |
| Courses, chapters, lessons, preview lessons, progress | Built + tested (DB + E2E) |
| Private lesson media via signed URLs | Built + tested (DB authorisation). Function not verified live. |
| Plans, memberships, course purchases, renewals stacking | Built + tested (DB) |
| Promotions: code or automatic, no stacking, caps, once per user | Built + tested (DB) |
| Bank-transfer checkout: proof upload, admin review, order expiry | Built + tested (DB + E2E). Payment gateway removed (ADR 0007). |
| Recording a refund and revoking access | **Not built** for bank transfers (the gateway webhook was the only path) |
| Payment and refund policy, refund and cancellation policy | Published at `/legal/payments` and `/legal/refunds` (owner text) |
| Trade feed with a 30-day window, updates, charts | Built + tested (DB + E2E) |
| Community: posts, comments, reactions, blocks, reports, rate limits | Built + tested (DB) |
| Admin: courses, trades, promotions, members and roles, moderation, revenue, audit, settings | Built + tested (DB for every RPC; E2E for the admin guard and overview) |
| Notifications table | Schema only. No delivery channel. |
| Member home visual design | **Five concepts awaiting selection** (`docs/design/design-exploration.md`) |

## Pending owner decisions

| # | Decision | Default in code | Where |
|---|---|---|---|
| 1 | Visual direction, and whether the accent stays violet | The current provisional styling | design-exploration.md |
| 2 | Does the community require a paid membership? | `community_requires_membership = false` | `settings` |
| 3 | Minimum checkout amount | ₱20.00 (2000 centavos) | `settings.checkout_min_total_minor` |
| 4 | Payment methods | Bank or e-wallet transfer with the owner's static QR codes; no gateway (decided 2026-12-06) | Admin → Payments |
| 5 | Lesson video hosting, which exceeds the Free storage and egress quotas | Supabase Storage (fine only for a small pilot) | operations.md §1 |
| 6 | Supabase inactivity pause: upgrade or accept it | Free | operations.md |
| 7 | Custom SMTP for auth email | The built-in sender (rate-limited) | deployment.md §3 |
| 8 | Legal texts: terms, mentorship agreement, payments and refunds, privacy, risk, community | **Drafts** pending lawyer review; see `docs/legal/compliance-assessment.md` | `/legal/*` |
| 9 | Operator details (name, address, support email, DPO) | Placeholders | `OPERATOR` in `features/legal/content.ts` |
| 11 | Invitation-only membership | **Not built**: sign-up is open | compliance-assessment.md §5 |
| 12 | Trade feed framing (journal, delayed posting) | Live setups for paying members | compliance-assessment.md §4 |
| 10 | Order expiry and signed URL lifetime | 60 min / 300 s | `settings` |
