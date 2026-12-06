# ADR 0007: Bank transfer only, no payment gateway

**Status:** accepted (2026-12-06, owner decision). Amended the same day: static QR codes restored (see below).

- **Context:** a hosted gateway (PayMongo) needs a registered business or organisation account, and adds a third party between the buyer and the owner. The owner chose not to pursue PayMongo or any other payment gateway or intermediary, and not to use QR codes for now.
- **Decision:**
  - Buyers pay by direct bank or e-wallet transfer to accounts the owner lists in Admin → Payments.
  - An admin with MFA approves each payment against the bank statement. Approval uses the same grant path as before (`private.grant_order`).
  - Removed:
    - The `create-checkout`, `payment-webhook` and `reconcile-payment` edge functions, and the PayMongo helper with its tests.
    - The web app's gateway option and the `/checkout/return` page.
  - **QR codes:** the owner's revised operating model asks for "direct QR bank transfers". The earlier "no QR for now" is read as meaning no gateway-issued QR codes. Admins can upload the static QR image from their own bank or e-wallet app for each receiving account, and buyers see it at checkout.
  - `pg_cron` calls `public.expire_stale_orders()` directly.
  - Migration `20261206000700` sets the default `provider` to `manual`.
- **Kept, dormant:** `apply_payment_event`, `orders.provider_checkout_id`, `payment_events.livemode` (service role only, nothing calls them) They keep the grant and revoke logic tested. Migrations are forward-only, so dropping them would take a new migration and test rewrites, for no security gain.
- **Consequences:**
  - No gateway fees, keys or webhooks.
  - Every payment needs a human review.
  - **Recording a refund and revoking access has no path for bank-transfer orders yet.** The webhook used to do it. An admin refund action is needed before refunds are promised in practice.
