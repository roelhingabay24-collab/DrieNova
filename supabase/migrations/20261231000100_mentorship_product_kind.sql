-- Group mentorship (ADR 0016) is sold through the same bank-transfer orders as courses and plans.
-- On its own: Postgres does not let a new enum value be used in the transaction that adds it.
alter type public.product_kind add value if not exists 'mentorship';
