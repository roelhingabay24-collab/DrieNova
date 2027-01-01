# 0020: Member home, trading questions, trailers and plan sales

Date: 2027-01-02. Status: design approved by the owner from pictures on 2027-01-02. Not live until the owner approves the release.

## Context

The owner asked for page numbers on long lists, a phone bar with Home, Courses, Videos, Q&A and Menu, a better Home for people
without a membership, multiple-choice questions for members, trailers, and a sale price on plans that ends by itself. While
answering a question about renewals we also found that moving to another plan lost the days left on the first one.

## Decisions

- **Days always add up.** `private.next_membership_period` gives every new period. The same plan starts when the current one
  ends. Another plan starts at once and gets the days left added: 20 left plus 365 is 385. Payment approval and admin grants use it.
- **Bought courses never lock.** Nothing here touches `entitlements`. Only membership items lock when a membership ends.
- **A plan sale is a promotion** (`promotions.is_plan_sale`), so checkout keeps one discount path. One sale per plan. Each person
  gets it once. An order keeps its price until the order expires. `plan_offers()` shows the price checkout would use; the browser
  never calculates it. Buyers see an end date, never a countdown.
- **Questions are for active members, enforced in Postgres.** The tables have no direct grants. `qa_today()` returns
  `locked: true` and no questions to anyone else, and returns the right answer only after the member has answered. A question
  closes 24 hours after it is posted and stays in the admin list, where it can be posted again.
- **A trailer needs a tap.** The page shows a still picture; the video element does not exist before the tap, so nothing
  downloads. It plays once and the still comes back. A browser test fails if that changes. Trailers are public files of up to
  20 MB and 30 seconds in the `trailers` bucket. They use the browser's own controls, an exception to ADR 0019: a 15-second
  clip needs no chapters, speed or saved position.
- **New videos.** A New tag for 24 hours after publishing. Home always shows everything from the last 24 hours, with lessons
  added to a course the person can open. Lessons get `published_at` from now on; older lessons have none and never count as new.
- **Page numbers.** One component, `components/ui/pages.tsx`. Member lists keep the page in the address. Admin tables read an
  exact count with the rows.

## Consequences

- Apply the two migrations before the web app. The older web app works with the new database; the new admin pages need it.
- Members who lost days by moving to another plan before this release are not corrected by the migration. Look for them with a
  read-only query and correct each one with an admin grant.
- Refunding the first plan after someone moved to another plan does not take back the days that were added to the second one.
  Check the end date after such a refund.
- Mentorship sessions in Admin still page without a total: their RPC does not return one.
