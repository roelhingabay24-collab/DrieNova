-- Bank transfer is the only way to pay (owner decision, 2026-12-06): no payment gateway or other
-- third-party payment service. Static QR images of the owner's own accounts are allowed
-- (payment_accounts.qr_path); gateway-issued QR codes are not.
--
-- The PayMongo edge functions were removed. What stays in the database is provider-neutral and
-- reachable only by service_role: public.apply_payment_event, orders.provider_checkout_id and
-- payment_events.livemode. Nothing calls them now.

alter table public.orders alter column provider set default 'manual';
alter table public.payment_events alter column provider set default 'manual';

update public.settings
   set description = 'Smallest payable total in centavos. Applies to bank-transfer orders after any discount.'
 where key = 'checkout_min_total_minor';
