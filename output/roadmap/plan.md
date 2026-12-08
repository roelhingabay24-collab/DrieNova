# DrieNova improvements

1. Staff operations. Give Overview accurate metrics and linked queues, page payment and invitation lists, improve payment review, add transactional refunds and journal outcomes, and verify role, isolation, retries, and app behavior.
2. Admin usability. Reuse dialogs and tables, keep active filters in URLs, improve audit search and status, and test desktop and mobile.
3. Member workflows. Show access and purchase status, plan content, progress, account tools, video and journal discovery, and notifications backed by actual events.
4. Performance and rollout. Fetch summaries before details, aggregate counts server-side, clean up failed uploads with reference checks, measure bundles, and validate fixture journeys before a hosted rollout.

## Verification

The fixtures represent an MFA-verified owner and a signed-in member. Desktop tests ran at 1366 × 900 and mobile tests at 390 × 844. The screenshots listed below were inspected.

| Criterion | Route and role | Evidence | Result |
|---|---|---|---|
| Failed counters recover and queue links open the correct work | `/admin`, owner | `after-overview-*.png`, Retry and payment queue assertions | Verified |
| Receipts load when a row opens and refund recording requires confirmation | `/admin/payments`, owner | `after-payment-review-*.png` and `after-payment-method-*.png`, signed receipt request count, refund input and save button assertions | Verified |
| Staff manage plan contents and replace a single expired setup | `/admin/plans` and `/admin/invitations`, owner | `after-plan-courses-*.png` and `after-replace-setup-*.png`, save payload and centered dialog assertions | Verified |
| Filtered audit and community details retain their controls | `/admin/audit` and `/admin/community`, owner | `after-audit-*.png`, `after-community-table-*.png`, and `after-community-post-*.png`, filter and detail request assertions | Verified |
| Payment status and setup actions are visible to members | `/dashboard`, `/account`, and `/forgot-password`, member | `after-dashboard-*.png` and `after-account-*.png`, order reference, action link, notification and email field assertions | Verified |
| Buyers can review included courses | `/pricing` and `/membership`, member | `after-pricing-benefits-*.png` and `after-membership-benefits-*.png`, published course and draft exclusion assertions | Verified |
| Learners can retry a question and use persistent filters | Lesson preview, `/trades`, and `/videos`, member | `after-lesson-practice-*.png`, `after-journal-filters-*.png`, and `after-video-search-*.png`, practice feedback, filtered list and URL assertions | Verified |

RESULT 12 focused browser checks passed. The full local browser suite passed 101 cases with one intentional skip. The membership, community, lesson and member video routes have no recorded before screenshots for this pass.

At 390 px the invitation dialog initially shifted horizontally when opening a row in its wide table. The revised table keeps the viewport centered. The payment-method dialog initially required scrolling to its save button. Its footer now keeps the entire button visible at both viewports.

The staging checks for real activation, payment proof storage, test transfers, refund recording and media playback are documented in the deployment guide. Failed uploads are cleaned up when the save is known to have failed. Uploaded files are preserved when the outcome is uncertain, and the app directs staff to check the record.
