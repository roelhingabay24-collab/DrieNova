---
name: positioning-tutorials-first
description: "DrieNova positioning decided 2026-12-19: educational video tutorials only, no coaching, journal and community switched off for members (enforced in the database); owner keeps \"FEAR NOT.\""
metadata:
  node_type: memory
  type: project
  originSessionId: 98593139-ca39-499e-ad88-dbfc1b8d7607
  modified: 2026-12-19T17:06:35.081Z
---

The owner insists, and has said it many times, that DrieNova is NOT a business. It is one individual sharing video tutorials with people who want them. Never describe it as a business or company in public copy or policies (use "Who runs DrieNova" and "an individual"). Never ask for or publish the owner's name, address or city; do not state where the owner is located either. The only detail needed is one contact email, which the owner has set aside for later (OPERATOR.email is empty, so the policies show 'not yet in force'). The owner was upset at being asked for a name. Mention the registration point (paid sales may count as business income for BIR and DTI regardless of the label) at most once, and do not repeat it.

Owner decisions on 2026-12-19, made during the legal review (docs/legal/review-2026-12-19.md):
- DrieNova is an independently run educational website for video tutorials. It is not presented as a company or a "mentorship".
- The trading journal, if it ever returns, is framed as worked examples posted after the trade, never live signals.
- No live or one-to-one coaching is sold. Public copy and policies must not contain the words coach, mentor(ship), community or journal; "instructor" is used instead. apps/web/tests/legal.test.ts enforces this.
- Policies are published as the owner's own without a lawyer, and come into force automatically once OPERATOR is complete. The support reply promise is 1 working day (`REPLY_TIME` in apps/web/src/features/legal/content.ts). No invoices are promised; the owner believes GCash payments are exempt, and was told to check with the RDO.
- The intro video was muted on 2026-12-19 because the TTS licence is unclear. The voiced backup is in output/drienova-ad/.
- The hero keeps "FEAR NOT." by the owner's informed choice, even though it is Tradeify's line. It is recorded as an accepted risk for the lawyer.
- Owner-supplied "photos" turned out to be AI-generated. The window/person image was removed. The owner explicitly kept the AI-generated building (towers) image as the hero background, which is an informed exception. Do not remove it again. Always ask where an image came from before publishing it.

**Journal and community are off for members:**
- UI: no member menu items. `/community` and `/trades` redirect to /dashboard (`?view=charts` goes to `/charts`). The chart library has its own `/charts` route. Staff keep `/admin/trades` and `/admin/community`.
- Database: migration `20261219002400_member_feature_switches`, applied to hosted Supabase on 2026-12-19, sets `journal_for_members` and `community_for_members` to false and gates `can_view_trades` / `can_use_community` on them.

**Hero background video (2026-12-20):** the owner asked about a background clip like a Bing "trading video background" result, then rejected the code-rendered loop I made before they had chosen a source ("i am not okay with that i don't approved it"). `HERO_LOOP` stays empty. Do not make or apply site media until the owner has picked the source and approach.

**Why:** The journal with entry, stop and targets for paying members is the main SEC investment-adviser risk. Using AI imagery breaks [[linear-style-ui]].

**How to apply:**
- Write copy and policies that lead with tutorials.
- Never write "daily analysis", "levels" or posting-frequency promises.
- Never put AI or unlicensed imagery on the site.
- The intro video's edge-tts narration is a licensing risk; prefer a muted-first film with original sound.
