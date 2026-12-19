# Running DrieNova properly: the owner's checklist

Date: 2026-12-19. Written for the owner, in plain language.

**Read this first.** This checklist is not legal advice, and it cannot guarantee that you will never need a lawyer. It does three things:

- It narrows the legal questions to a few.
- It sends you to free government help desks for the ones that remain.
- It makes the website honest and complete enough that problems are unlikely.

Each step says who does it: **You**, **Claude** (in the code), or a **free government help desk**. The sources are in [compliance-assessment.md](compliance-assessment.md).

## Why tutorials-only makes this much simpler

The decisions of 2026-12-19 removed the riskiest parts:

- no coaching;
- no live trade calls (the journal holds worked examples written up after the trade);
- no member community.

Recorded education is a sale of a digital service. The main open legal question, SEC investment-adviser registration, mostly arose from live entry, stop and target posts for paying members. Keep it that way: **never post a trade before or while it is open, and never tell members what to buy or sell.**

## Step 1. Register the business (You, with free help)

| # | What | Where | Cost (as reported) | Status |
|---|---|---|---|---|
| 1 | **BIR registration** as a self-employed individual (Form 1901). Ask about the 8% tax option and the invoice requirement. | Online through BIR ORUS, or your Revenue District Office (RDO) | About ₱30 documentary stamp tax; the ₱500 annual fee was abolished in 2024 | ☐ |
| 2 | **DTI business name "DrieNova"**, needed because you sell under a name other than your own | bnrs.dti.gov.ph (online) | Barangay-level scope is the cheapest | ☐ |
| 3 | **Barangay clearance, then mayor's permit** for a home-based online business | Your barangay hall, then your city or municipal BPLO | Varies by locality | ☐ |
| 4 | Ask a **DTI Negosyo Center** your questions | Any Negosyo Center; consultation is free | Free | ☐ |

Bring this checklist to the Negosyo Center and the RDO. They answer registration questions for free.

## Step 2. Data privacy (You and Claude)

| # | What | Who | Status |
|---|---|---|---|
| 5 | You handle privacy requests yourself. The privacy policy says DrieNova is run by an individual and gives the contact email; **no name is published** (owner decision 2026-12-19). | Done | ✅ |
| 6 | Privacy policy matches what the app collects | Claude: done, updated 2026-12-19 | ✅ |
| 7 | No tracking cookies, so no cookie banner is needed | Checked on the live site 2026-12-19 | ✅ |
| 8 | A written routine for privacy requests (access, deletion) and for a data breach | Claude: [privacy-operations.md](privacy-operations.md) | ✅ |
| 9 | NPC registration: **probably not required** below the thresholds (250 employees, or sensitive data of 1,000+ people). To be sure, ask the NPC's free helpdesk (privacy.gov.ph, complaints and queries). | You | ☐ |

## Step 3. Selling online honestly (Claude, once you give the details)

The Internet Transactions Act requires sellers to show who they are, the price and what is sold.

| # | What | Who | Status |
|---|---|---|---|
| 10 | One contact email on the "Who runs DrieNova" block. No name or address is published (owner decision 2026-12-19). | You supply the email; Claude fills it in | ☐ |
| 11 | Prices in pesos before payment, what is included and how long it lasts | Built | ✅ |
| 12 | Refund rules, with concrete reply and refund times | Reply within **1 business day** (owner, 2026-12-19), now written into the refund, privacy, terms and contact pages | ✅ |
| 13 | A complaints path: email first, then DTI (consumer) or NPC (privacy) | Added to the terms and contact page, 2026-12-19 | ✅ |
| 14 | **Invoices.** The owner's view (2026-12-19) is that none are needed because payment is by GCash or e-wallet. **This is likely wrong:** BIR's invoice duty depends on the *sale*, not on how the money arrives, so GCash payments are sales like any other. The policies no longer promise invoices; they promise a payment record in the account, which the app already shows. **Ask your RDO** how invoices must be issued for online e-wallet sales once you are registered. | You, at BIR registration | ☐ |

## Step 4. Put the policies in force (decided 2026-12-19: publish as the owner's own)

The policies come into force **automatically** once the contact email in `OPERATOR` (`apps/web/src/features/legal/content.ts`) is filled in. That is the only detail needed. Until then, each page says "takes effect once DrieNova's business details are published".

The Policies page (`/legal`) has a dated **change log**: add a line whenever a policy changes in substance.

You take responsibility for the policies as the operator. Plain, honest policies that match what the app really does are the best protection you have.

## Step 5. Keep it honest every day (You)

- **Never promise income, profits or win rates**, and never post profit screenshots as marketing.
- **Worked examples only after the trade is closed**, wins and losses alike.
- **Testimonials only with written consent**, in the member's exact words, and never about money made (see `docs/design/wall-of-love.md`).
- **Intro video audio:** muted on 2026-12-19, because the narration's text-to-speech licence was unclear. Captions carry the words. Use a human voice or a licensed voice in future.
- **Images and music:** only your own, properly licensed, or generated by a tool whose terms allow commercial use. Keep a record in `apps/web/public/media/photo/LICENSES.md`.
- **Answer support emails** within the time the policies promise.

## When to get professional help anyway

Low-cost help is enough for these. A single consultation usually costs far less than a full review.

- Before you **post live trade ideas**, offer **coaching or signals**, or **pool or manage anyone's money**.
- If a customer **files a formal complaint** with DTI or a court, or if you receive a **letter from SEC, NPC or BIR**.
- Before you **hire staff** or **form a corporation**.

Free or cheap options:
- the DTI Negosyo Center;
- the IBP (Integrated Bar of the Philippines) legal aid offices in your province;
- the SEC's public assistance desk for a written question about your activity.
