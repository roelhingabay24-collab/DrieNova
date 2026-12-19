# Privacy operations: requests and breaches

Internal routine for the Data Protection Officer (the owner). Date: 2026-12-19. Not legal advice; anything marked *to confirm* should be checked with the NPC helpdesk (privacy.gov.ph).

## 1. A member asks about their data

Requests arrive by email at the support address on the privacy policy.

1. **Confirm it is them.** The request must come from the email on the account. If it comes from another address, ask them to send it from the account email or to sign in and confirm.
2. **Log it.** Note the date received, who asked, what they asked for, and when it was answered. Keep this in `data/` (git-ignored) or a private note, not in the repository.
3. **Answer within 15 days.** This is our own target. *To confirm:* the legal deadline under NPC rules.

| They ask to… | What you do |
|---|---|
| **Know or access** their data | Admin → Members shows their profile, orders, payments and progress. Send a short summary, plus a copy of their uploaded receipts if they ask. |
| **Correct** something | Fix it in Admin, or ask them to change it in Account. |
| **Delete** their account | Delete the profile and personal content, but **keep orders, payments and receipts for the period tax law requires.** Tell them what is kept and why. |
| **Object** or **withdraw consent** (for example, a testimonial) | Remove the testimonial from `apps/web/public/content/wall.json` and redeploy. Stop the processing unless a contract or the law needs it. |
| **Portability** | Send their data as a JSON or CSV file. |

## 2. Something leaks or is exposed (a breach)

Examples: a receipt link shared publicly, a staff account taken over, a database misconfiguration.

1. **Contain it at once.**
   - Rotate the affected keys in the Supabase dashboard.
   - Sign out sessions.
   - Disable the staff account.
   - Fix the RLS rule.
2. **Write down** what happened, when, which data, and how many people are affected.
3. **Decide whether to notify.** Under NPC Circular 16-03, notify the **NPC within 72 hours** of knowing, and the affected people, when **sensitive personal information** or information that could enable identity fraud is involved and real harm is likely.
   - Payment receipts can show names and account numbers, so treat a receipt leak as notifiable.
   - *To confirm with the NPC* if unsure; when in doubt, notify.
4. **Tell the people affected:**
   - what happened;
   - what data;
   - what you have done;
   - what they should do (for example, watch their bank account);
   - how to contact you.
5. **Fix the cause.**
   - Add a test.
   - Record the incident in `docs/evidence-ledger.md`. Describe the incident only; no personal data.

## 3. Yearly check (about 10 minutes)

- The privacy policy still matches what the app collects. Re-read its "What we collect" section after any new feature.
- Staff accounts: remove people who no longer help, and check that each one has two-step verification.
- Backups: run `npm run backup:verify`. Old backups in `data/backups` are deleted when no longer needed.
- No new trackers or cookies have been added. If any are, a consent banner is required first.
