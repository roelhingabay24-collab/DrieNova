# ADR 0008: Automatic payment verification — options and limits

**Status:** proposed (2026-12-06). Waiting for the owner's decision. Nothing in this ADR has been built. Verification stays manual (ADR 0007).
Update 2026-12-14: OCR and the 1 MB receipt limit are assessed in [../payments/verification-feasibility.md](../payments/verification-feasibility.md).

## Context

The owner's brief ("Payment UI/UX and Verification Enhancement") asks:
- whether a payment can be confirmed automatically, so the order is paid and access opens without a person checking it;
- for no monthly fees, settlement straight to the owner, eligibility as an individual, official APIs or webhooks, and a serverless setup;
- that static QR codes are not assumed to send notifications;
- that bank scraping, SMS interception and fabricated confirmations are not used;
- that findings are presented before any integration is built.

The research below was done on 2026-12-06 from public provider pages. Prices, eligibility and terms change; check each provider again before signing up.

## Findings

1. **Personal GCash, Maya and BDO accounts have no API or webhook for incoming money.** A transfer to a personal account or its static QR (InstaPay / QR Ph P2P) reaches the owner as an in-app inbox entry, an SMS or an email. None of these is an official, signed notification that a server can trust.
2. **Automatic confirmation needs a licensed merchant service.** Examples are a payment gateway or aggregator such as PayMongo, HitPay or Maya Checkout, GCash for Business through a provider, or a bank-data provider such as Brankas. Each sends a signed webhook when a payment succeeds, and some issue a dynamic QR Ph code for each order.
3. **What those services require and cost:**
   - Most require a registered business (DTI or SEC, plus BIR) for a full merchant account.
   - They charge per transaction (roughly 2.2–2.75% for GCash and Maya wallets; QR Ph is usually lower), and most advertise no monthly fee.
   - Money settles to the provider first, then out to the owner's bank, not directly.
4. **BSP Open Finance** (Circular 1122) is still in a pilot. Rules for payment initiation were a draft for 2026. There is no consumer-grade API for reading a personal account's incoming credits yet.
5. **Workarounds that are not acceptable:**
   - Parsing SMS or bank email alerts: unofficial, fragile and easy to spoof.
   - Screen-scraping online banking: breaks bank terms and needs the owner's banking credentials.
   - Trusting the uploaded receipt: an image proves nothing about funds received.

## Options

| Option | Auto-confirms | Monthly fee | Settlement | Individual OK | Fits current stack | Owner approval needed |
|---|---|---|---|---|---|---|
| A. Keep manual review (current) | No | None | Direct to owner | Yes | Yes | No |
| B. Gateway or aggregator webhook (PayMongo, HitPay, Maya Checkout) | Yes | Usually none; per-transaction fees | Through the provider | Mostly no (registration needed) | Yes: one edge function receives the webhook and calls the existing grant path | Yes: reverses ADR 0007 |
| C. Bank-data provider (e.g. Brankas) | Partly | Varies | Direct | Unclear; business-oriented | Yes, same shape as B | Yes |
| D. Email or SMS parsing | Unreliable | None | Direct | Yes | — | **Rejected:** not an official source |

## Recommendation

- **Keep option A now.** It satisfies every constraint except "automatic".
- The system is already ready for automation:
  - Approval runs `private.grant_order`. It activates or extends a membership, grants courses (and with them videos and community), notifies the buyer, and is protected against duplicates by status checks, unique indexes and the `payment_events` key.
  - A future verified source only has to call that same path from an edge function holding the service-role key. It would be a new, separately audited entry point; the buyer's receipt would still never count as proof.
- **If the owner wants automation:**
  1. register the business;
  2. choose one provider from option B and confirm its current fees and settlement times;
  3. approve amending ADR 0007.

  Then build a signed-webhook edge function, a `payment_events` mapping and tests, and keep manual review as the fallback for transfers made outside the provider.

## Sources

- https://hitpayapp.com/blog/gcash-api-integration-philippines
- https://developers.maya.ph (Checkout webhooks)
- https://www.maya.ph/business/checkout-old
- https://wise.com/ph/blog/maya-business-account
- https://www.openbankingtracker.com/provider/bdo
- https://www.bsp.gov.ph (Open Finance pilot FAQ)
- https://docs.paymongo.com (QR Ph)
- https://www.transfi.com (QR Ph explainer)
- https://help.gcash.com (SMS-to-inbox notifications)
- https://brankas.com/data-terms-and-conditions/cost-of-service
- https://www.workato.com (Open Finance in the Philippines)
