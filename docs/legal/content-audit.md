# DrieNova public content and policy audit

Date: 2026-12-14. Prepared for the owner, and for the Philippine lawyer who must review the policies before they take effect.

**This is not legal advice.** The policies are drafts, and each page says so until a lawyer approves it. The regulatory basis is in [compliance-assessment.md](compliance-assessment.md).

## 1. Audit findings (before the changes)

| # | Finding | Severity | Action |
|---|---|---|---|
| 1 | Seller and controller details are placeholders: legal name, address, support email, Data Protection Officer, venue city. They show on the live pages in brackets. The Internet Transactions Act needs seller contact details. | **Blocker for go-live** | Kept as visible flags in `OPERATOR` (`apps/web/src/features/legal/content.ts`). **The owner must supply them.** Nothing was invented. |
| 2 | No contact or support page; the only support route was an email placeholder inside the refund text. | High | Added `/contact`: how to reach support, what to include, a scam warning and the business information. |
| 3 | No About page. | Medium | Added `/about`, brand only, with no personal names. |
| 4 | The FAQ existed only on the landing page (6 questions); there was nothing on renewal, expiry, course access, cancellation or account sharing. | Medium | Added `/faq` (14 questions). The landing page shows 6 of them from the same list, so the two can't drift apart. |
| 5 | Payment and refund rules lived on one combined page. The membership rules were spread across the terms, the mentorship agreement and the payment page. | Medium | Split into **Membership and access**, **Payments**, and **Refunds and cancellation**. The terms now point to them instead of repeating them. |
| 6 | No educational disclaimer, intellectual property policy or cookie notice. | Medium | Added the **Educational disclaimer** and the **Intellectual property policy**. A cookie policy isn't needed (see §3). |
| 7 | The brand rule was broken: the operator's name was the contracting party in the terms ("operated by …") and the mentorship agreement ("the mentor, [name]"). | Medium | DrieNova is now the party everywhere. The operator's legal name appears only in the **Business information** block (terms, contact) and as the privacy controller, where the law requires it. A unit test enforces this. |
| 8 | A social media handle (`@drieztrading`) was in the intro video's end card and in the link-preview image. | Medium | The video was re-rendered (v4) without the handle; the preview image was regenerated. v3 is kept in `output/drienova-ad/`. |
| 9 | Overpromise: course pages said "One-time purchase, yours to keep". In the database a purchased course has no end date, but "yours to keep" implies a guarantee even if the course is retired. | Medium | Changed to "no end date". The terms now explain notice and remedy if a course is retired or DrieNova closes. |
| 10 | The membership renewal rule (a new period starts when the current one ends) appeared only on the pricing page, not in any policy. | Low | Added to the Membership and access policy and the FAQ. |
| 11 | Checkout linked only the mentorship agreement and the payment policy. Sign-up didn't link the membership policy or the disclaimer. Pricing and course pages had no policy links next to the buy buttons. | Medium | Checkout now links the terms, mentorship agreement, payment policy, refund policy and risk disclosure. Sign-up links the terms, membership policy, community guidelines, privacy, risk disclosure and disclaimer. Pricing and course pages link the payment, refund and membership policies. |
| 12 | The footer listed six policies with no company links. The app sidebar's "Help" group would have grown to ten policy links. | Low | The footer is grouped: DrieNova (About, FAQ, Contact) and Legal (all ten policies). The sidebar Help group links FAQ, Contact and a new **Policies** index at `/legal`. |
| 13 | The privacy policy didn't mention invitation requests, certificates, video progress or usernames, all of which the app collects. | Medium | Added. A "Cookies and local storage" section was also added. |
| 14 | The community guidelines described member posts. Since 2026-12-06 only staff post, and members comment. | Low | Corrected. |
| 15 | The landing step "we email a personal invitation link" didn't match the current flow (staff may also share username setup details directly). | Low | Changed to "we send you personal sign-up details". |
| 16 | The payment policy says "We issue an invoice for each verified payment". The app doesn't issue invoices (compliance assessment §5). | **Open** | The wording was kept because BIR requires invoices, but the owner must issue them outside the app until invoicing is built. If that isn't happening, change the wording. |
| 17 | "New journal entries on market days" (landing page, membership band) is an implied posting commitment. | Low | Not changed: it's a business promise for the owner to confirm or soften. |
| 18 | The intro video's end card shows `drienova.drienova.workers.dev`. | Low | Kept, because it is the real address. Re-render when a custom domain is set (`output/drienova-ad/film-v4.js`, one line). |

## 2. How each policy matches the app

| Policy statement | Where the app does it |
|---|---|
| Access starts when the payment is verified | `review_payment` → `private.grant_order` |
| A membership lasts the plan's days, and early renewal starts when the current period ends | `private.grant_order`: `greatest(now(), max(ends_at))` |
| No automatic renewal or deductions | Bank transfer only (ADR 0007); there is no recurring logic |
| A course bought on its own has no end date | Entitlements from orders have `ends_at` null |
| When a membership ends, the journal, chart library, community, membership videos and plan courses lock | `can_use_community`, `can_view_chart`, `can_watch_video`, `can_access_lesson` check an active membership |
| The checkout stays open for the time shown | `manual_order_ttl_hours` (72 by default) |
| Duplicate references and reused receipts are refused | Unique indexes on (account, normalised reference) and on the receipt's SHA-256 |
| A refund ends the access bought with that payment | `admin_record_manual_refund` → `private.revoke_order` |
| A rejected receipt shows its reason on the checkout page | `payment_submissions.review_note` on the checkout page |
| Only staff post; members comment and report | Community RLS (ADR on the admin-led community) |
| Staff need two-step verification, and their actions are logged | `is_admin()` requires `aal2` (switchable, see the ledger); audit trigger |

No business logic was changed.

## 3. Cookies

The app sets no cookies of its own and has no analytics or advertising trackers. The sign-in session and the theme choice are kept in `localStorage`, and the privacy policy says so.

**To confirm:** whether Cloudflare sets any security cookie on the production domain (for example bot protection). Check the browser's cookie list on the live site. If one appears, add a sentence naming it as strictly necessary. If analytics are ever added, a consent banner and a cookie policy become necessary.

## 4. What the owner must supply

1. Operator's full legal name, as on the BIR registration.
2. Business address.
3. Support email (it is also used for refunds and privacy requests).
4. Data Protection Officer's name (the owner may designate themself).
5. Venue city for disputes, if the lawyer keeps the clause.
6. DTI business-name registration, if trading as "DrieNova" (compliance assessment §3.2).

## 5. Questions for the lawyer

These are in addition to compliance assessment §7:

1. Is "not refundable for change of mind once access is given" valid for digital services under the Consumer Act and the Internet Transactions Act? Is the remedies list enough?
2. Can a course "with no end date" be retired with notice and a remedy, as the terms say? Is a minimum notice period or a pro-rated refund required?
3. Should the Business information block also show DTI or BIR registration numbers?
4. Is the liability clause, as written, valid in consumer contracts?
5. Are the 18+ eligibility clause and an unverified age declaration enough?

## 6. Pages delivered

All drafts are in `apps/web/src/features/legal/content.ts`. The FAQ is in `faqs.ts`.

| Page | Path | Status |
|---|---|---|
| Terms and conditions | `/legal/terms` | Draft |
| Membership and access policy (new) | `/legal/membership` | Draft |
| Payment policy (split) | `/legal/payments` | Draft |
| Refund and cancellation policy (split) | `/legal/refunds`; `/legal/refund-policy` redirects here | Draft |
| Mentorship agreement | `/legal/mentorship` | Draft |
| Privacy policy, including cookies and local storage | `/legal/privacy`; `/legal/cookies` redirects here | Draft |
| Intellectual property policy (new) | `/legal/ip` | Draft |
| Trading risk disclosure | `/legal/risk` | Draft |
| Educational disclaimer (new) | `/legal/disclaimer` | Draft |
| Community guidelines | `/legal/community` | Draft |
| Policies index | `/legal` | — |
| About | `/about` | Live content, no legal effect |
| Contact and support | `/contact` | Needs the support email |
| FAQ | `/faq` | Live content |

Guards: `apps/web/tests/legal.test.ts` checks that every policy is listed and still a draft, that links resolve, that the operator name appears only where required, that there are no social handles or banned claims, and that the FAQ and membership policy agree. The browser test in `tests/e2e/app.spec.ts` opens every page from the footer.
