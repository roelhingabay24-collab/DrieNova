# Wall of Love: rules for community content

| | |
|---|---|
| Version | 1.0 (2026-12-19) |
| File | `apps/web/public/content/wall.json` |
| Shown by | `apps/web/src/features/catalog/WallOfLove.tsx` (landing page) |

The landing page section stays hidden until the file holds at least one approved entry. Nothing on the wall is written by DrieNova staff or AI, and nothing is paraphrased.

## Before adding an entry

1. The words are the member's own, copied exactly (spelling fixes only, with their agreement).
2. The member agreed **in writing** to be quoted on the public website, with the name shown. Keep that record. Set `"consent": true`.
3. A staff member checked that the person is a real member. Set `"verified": true`.
4. The entry makes no claim about profit, income, win rate or returns, and includes no P&L screenshots or payout figures (Engineering Standards §4.28: never promise returns). Trading results need an owner and legal decision first; they are not supported yet.
5. A photo is optional. Use it only when the written consent covers the photo, save it square (at least 160×160) under `apps/web/public/content/wall/`, and never use stock or AI faces. Without a photo, initials are shown.
6. Remove the entry when the member asks. Removal is immediate: delete it from the file and redeploy.

## Entry format

```json
{
  "entries": [
    {
      "id": "2026-12-ana",
      "quote": "The exact words, as written by the member.",
      "name": "Ana R.",
      "detail": "Member since 2026",
      "photo": "/content/wall/ana-r.jpg",
      "source": "Community",
      "date": "2026-12-10",
      "consent": true,
      "verified": true
    }
  ]
}
```

Entries without `consent: true` and `verified: true`, or with missing fields, are dropped by the page. At most 12 are shown.
