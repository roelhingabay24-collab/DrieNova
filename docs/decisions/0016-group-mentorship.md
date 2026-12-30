# 0016. Group mentorship

Date: 2026-12-30. Status: accepted (owner). Replaces the part of the 2026-12-19 decision that excluded live sessions. One-to-one coaching is still not offered.

## Decision

- Staff open live group sessions, each with its own price, start, end and seats. Members reserve a seat or request a topic and time.
- Seats are paid with the existing bank-transfer orders (`product_kind = 'mentorship'`), so receipts, approval with MFA, refunds, revenue and audit are the same as for courses. Staff check them in Admin > Payments, filtered by session.
- A seat is held for `mentorship_hold_hours` (12) while the member pays, or 48 hours after a request is accepted. It stays held while proof is under review.
- The meeting link is in `mentorship_links`, readable by staff only. `mentorship_link()` gives it to a member with a confirmed seat, from 15 minutes before the start until the end.
- A paid member can move once, up to 24 hours before, to a session with the same or a lower price. A time change by staff allows another move. If staff cancel, the payment becomes a credit for any session.
- `mentorship_for_members` is off by default. The database enforces it.
- No calendar, email or video-call service is connected. Staff paste a Google Meet or Zoom link.

## Consequences

- Before the switch is turned on, the public policies and FAQ must describe live sessions, and `apps/web/tests/legal.test.ts` must be changed with them.
- A member can still forward the link, so staff should use the waiting room and admit only the names under Payments > Approved.
- Whether paid sessions need a licence depends on what is taught. The owner was told to check this with a lawyer or the SEC.
- Deploy both `20261231*` migrations before the web app. The enum value needs its own migration.
