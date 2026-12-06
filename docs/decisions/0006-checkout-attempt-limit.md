# ADR 0006: Rate-limit checkout attempts

**Status:** accepted (2026-12-06)

- **Context:** promo codes could be brute-forced, because failed attempts never created an order and so were never counted.
- **Decision:** checkout (now `start_bank_transfer`; originally the `create-checkout` function) calls `register_checkout_attempt` before pricing. The limit is 10 attempts per user per 10 minutes, after which checkout is refused with `rate_limited`. Settings values are range-validated by trigger.
- **Consequences:** a small `private.checkout_attempts` table. Old rows are pruned on insert.
