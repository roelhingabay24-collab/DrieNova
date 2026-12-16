# Payment verification: feasibility assessment (2026-12-14)

**Brief:** the owner's request "Improve payment verification". It asked for:
- a 1 MB receipt limit;
- OCR (reading the text on a receipt automatically);
- reference, account, amount, date and status matching;
- duplicate and fraud prevention;
- a unique payment ID;
- automatic activation through an authorized API or webhook.

**Constraints that still apply:**
- bank or e-wallet transfer only, with no payment gateway (ADR 0007);
- security is enforced in Postgres;
- no Docker;
- no unnecessary third-party services;
- a receipt is never enough to approve a payment.

**Related:** ADR 0008 (automatic verification options). This document extends it and does not replace it.

## Summary

| Requested | Status | Where |
|---|---|---|
| Receipt at most 1 MB, PNG/JPG/WebP/PDF, checked in browser and backend | **Built** (this change) | `prepareReceipt.ts`, migration `20261214002300_receipt_limit.sql` |
| Unique internal payment ID per purchase | **Already exists** | `orders.id` (UUID, unique) plus the `DN-XXXXXXXX` payment code shown at checkout |
| Duplicate reference numbers blocked | **Already exists** | `payment_submissions_reference_uidx` (per receiving account, ignoring case and punctuation) |
| The same receipt file reused | **Already exists** | `payment_submissions_receipt_uidx` on the SHA-256 of the original file |
| Amount, date and receiving account checked | **Already exists** | `submit_payment_proof`: exact order total; paid within the last 30 days; enabled account only; at most 5 attempts per order |
| Mismatches go to admin review | **Already exists** | Every submission waits for an admin with MFA; a rejection shows the reason to the buyer |
| OCR of the receipt | **Not built. Needs an owner decision** (see below) | — |
| Automatic activation via API or webhook | **Not possible** with personal GCash, Maya or bank accounts. Needs a licensed merchant service, which reverses ADR 0007 | ADR 0008 |

## What changed

- **Browser:**
  - Picking a file over 1 MB no longer fails for screenshots. The image is resized to a long side of at most 2000 px and re-encoded as WebP, or as JPEG if WebP is not available. Receipt text stays readable at that size.
  - A PDF over 1 MB is refused with a plain message, because it cannot be shrunk in the browser.
  - Sources over 20 MB are refused before they are decoded, to protect phones.
  - The duplicate-receipt hash is taken from the **original** file before it is resized. Re-uploading the same screenshot is still caught.
- **Storage:** the `payment-receipts` bucket limit drops from 5 MB to 1 MB. Storage itself refuses larger uploads.
- **Database:**
  - `submit_payment_proof` reads the size and type Storage recorded for the object. It refuses `receipt_too_large` and `receipt_type_invalid`.
  - This also catches a receipt uploaded under the old limit and sent afterwards.
  - Nothing else in the function changed: same signature, same checks, same audit trail.
- **Tests:**
  - 5 PGlite tests: the bucket limit; exactly 1 MB is allowed; 1 MB + 1 byte is refused; a wrong type is refused; a refused receipt leaves the order open for a new upload.
  - 7 unit tests for the browser rules and the error messages.

## Why each part is or is not feasible

### OCR

Possible approaches:

1. **In the browser (for example tesseract.js):**
   - It runs on WebAssembly with language data files of about 10–20 MB.
   - The CSP (`script-src 'self'`) would need `'wasm-unsafe-eval'`, which means editing `public/_headers`, and that needs approval.
   - It would add a dependency of several MB.
   - The result is computed on the buyer's device, so the buyer controls it. Postgres must not trust it.
2. **In an Edge Function:**
   - Supabase Edge Functions have tight CPU-time limits, and WebAssembly OCR of a full-size screenshot is likely to exceed them.
   - This was not measured, and that is the first test to run if this route is chosen.
3. **A cloud OCR or document AI API (for example Google Vision, AWS Textract or Azure):**
   - It is a third-party service with a per-call cost.
   - Receipts contain names and partial account numbers, so this sends personal data abroad. The privacy notice and the NPC (National Privacy Commission) duties would need updating first.

Under every approach, **OCR can only help the admin; it can never confirm a payment.**
- A receipt is an image. It can be edited, reused from another buyer or generated, so text read from it proves nothing about money received.
- The trusted fact is the credit in the owner's own GCash or bank history, and today only the admin can see that.

**If the owner wants OCR**, the safe shape is:
- Run it as an admin-side hint. On the review screen, show the reference, amount and date read from the receipt next to what the buyer typed, and highlight differences.
- Store it as advisory data that never changes the order status.
- The browser route keeps the data in the Philippines and costs nothing per call, but it needs the CSP change and the dependency.

**Recommendation:** not now. The fields OCR would read are already typed by the buyer and checked by the database. The admin still has to open the GCash or bank history to confirm the credit. Revisit when monthly volume makes reviews slow.

### Automatic activation

Personal GCash, Maya and bank accounts give the owner no official, signed notification of incoming money (ADR 0008, finding 1).
- Parsing SMS or email alerts or scraping online banking is unreliable, easy to spoof and against provider terms. It is ruled out.
- Automatic activation therefore needs a licensed merchant service that sends a signed webhook (for example a gateway, GCash for Business through a provider, or a dynamic QR Ph provider). That:
  - reverses ADR 0007;
  - usually needs DTI or SEC and BIR registration;
  - charges per transaction;
  - settles through the provider.

The integration point already exists. A webhook handler (an Edge Function that checks the provider's signature) would call the same grant path an admin approval uses. Until the owner chooses that, **an admin approves every payment with MFA.**

### Status validation

"Status" on a receipt ("Successful" or "Sent") is text on an image and cannot be validated. The status that matters is in the owner's account history, checked by the admin.

### Unique payment ID

- `orders.id` is a UUID and unique.
- The payment code `DN-` plus 8 hex characters is derived from it. It identifies an order at checkout and in the buyer's transfer note.
- The code is not enforced unique. Two orders sharing a code is about a 1 in 4 billion chance per pair. That is harmless, because review is done on the order, not the code.
- A unique index was not added: on a collision it would make checkout fail with a database error, which is worse than the collision.

## Decisions for the owner

1. **OCR as an admin hint:** not now (recommended), browser-based (needs the CSP change and a dependency), or a cloud API (needs a privacy update and has a cost).
2. **Automatic activation:** stay manual (current), or adopt a licensed merchant service and supersede ADR 0007 (see ADR 0008).

## Deploy notes

- Migration `20261214002300_receipt_limit.sql` must be applied to hosted Supabase (`npm run db:push`, which needs approval). Until then:
  - production keeps the 5 MB bucket limit;
  - the new web app still shrinks images to 1 MB, so this order of deploys is safe;
  - only PDFs between 1 and 5 MB behave differently: the new app refuses them while the old database would accept them.
- Not verifiable locally: the size and type that hosted Storage writes into `storage.objects.metadata` (`size`, `mimetype`). The check skips a missing value instead of failing, so if hosted Storage records them under other keys, the bucket limit still applies. Confirm on the hosted project after the push.
