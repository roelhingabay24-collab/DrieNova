## Summary

```text
Admin Overview → filtered work queue → record dialog → Supabase transaction
Membership plan → included courses → access for active memberships
Member Home and Account → payment status, orders and notifications
Lesson player → chapter progress and optional knowledge check
```

Staff can create and edit plans, compare a receipt with its order, record a completed refund, replace an expired setup, and filter the audit log. Payment and content tables load summary rows first. Shared sign-in routes staff to the console and members to their dashboard.

## Evidence

- The previous payment page loaded its setup forms and review data together. Playwright now asserts the queue fetches zero receipt URLs before opening a row and one after opening it.
- The replacement dialog initially shifted off-screen at 390 px. The mobile rerun confirmed the dialog stays centered and the payment-method save button remains fully visible.
- Local checks passed with 138 Vitest cases, 101 Playwright cases with one intentional skip, and eight focused browser cases after the final layout changes. The production build, type checks, token contrast, and both Edge Function checks passed.
- The production entry JavaScript chunk is approximately 699 kB minified and 209 kB gzipped.

## Rollout risk

Apply the Supabase migrations and deploy the activation function before releasing the web build. Plan course changes apply to current and future memberships on the plan. Refund recording changes the order, access and audit records in one transaction after staff confirm the bank or wallet transfer. Use the staging checklist in the deployment guide to verify the hosted workflows.
