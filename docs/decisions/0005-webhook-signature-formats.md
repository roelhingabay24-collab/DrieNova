# ADR 0005: Accept both PayMongo signature formats

> **Superseded by ADR 0007** (2026-12-06): no payment gateway is used, and the webhook was removed.

**Status:** accepted, provisional until a real sandbox event is captured (2026-12-06)

- **Context:** published PayMongo references show a `Paymongo-Signature` header of the form `t=…,te=…,li=…`, signed over `t.body`. Some integrations sign the raw body only. We could not confirm the format without a live sandbox event.
- **Decision:** verify the structured format, using `te` or `li` according to the event's livemode, within a 300 s tolerance. Also accept a hex HMAC of the raw body. Comparisons are constant-time.
- **Consequences:** once a real event is captured, remove whichever format is not used. **This is a release gate.**
