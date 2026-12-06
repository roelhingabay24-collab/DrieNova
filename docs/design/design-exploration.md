# Member home: design exploration

| | |
|---|---|
| Version | 0.1 (2026-12-06) |
| Status | **Awaiting owner selection.** No visual direction is final. |
| Prototype | `/design-lab` (dev server, or a build with `VITE_DESIGN_LAB=true`). Production builds exclude it. |
| Data | Every name, price and call in the lab is sample data from `apps/web/src/features/design-lab/sample.ts`. |

## 1. The page's job

A member opens DrieNova several times a day. The home page has to answer three questions in this order:

1. **What's new in the feed since I was last here?** New calls and updates to earlier calls.
2. **What should I learn next?** The next lesson, and how long it takes.
3. **What are other members saying?**

It also has to make the **30-day feed window** visible, since every call leaves the feed 30 days after it was published, and make **long and short** readable without relying on colour.

## 2. Research

### 2.1 Repositories (read as references; none were installed)

| Repository | Licence | Maintained | Use for DrieNova |
|---|---|---|---|
| anthropics/skills | No repo-level licence | Active | Reference only. The `frontend-design` skill was already in use. |
| pbakaus/impeccable | Apache-2.0 | Active | Its critique vocabulary was used for review. |
| Leonxlnx/taste-skill | MIT | Active | Its anti-pattern list was used for review. |
| heydamir/unslop | CC-BY-4.0 (credit required) | Active | Its "AI tells" were checked against each concept. Credit it in any copied text. |
| emilkowalski/skills | MIT | Active | Its motion guidance feeds the motion section of the design system. |
| Nutlope/hallmark | MIT | Active | Rules adopted: one radius per nesting level, at most 2 type families, short headlines. |
| vercel-labs/web-interface-guidelines | MIT | Active | Used as an interaction checklist: URL reflects state, ≥44px targets, ≥16px inputs, no `transition: all`. |
| shadcn-ui/ui | MIT | Active | Candidate for primitives after selection. Copy-in components only; no runtime lock-in. |
| origin-space/ui-experiments | **No licence** | Last push 2025-12 | Look only. **Do not copy code.** |
| satnaing/shadcn-admin | MIT | Active | Reference for the admin console only. The admin stays separate from the member UI. |

**Decision:** use them as references only. A Tailwind v4 token layer plus a few hand-built components already covers what DrieNova needs. Revisit shadcn/ui primitives (dialog, popover, combobox) after the concept is chosen.

### 2.2 Products studied

| Site | Method | Takeaway |
|---|---|---|
| Linear | Screenshot | Quiet chrome and dense rows, with one moment of richness. Source of concept C. |
| Stripe | Screenshot | Precise typography and restrained colour on data. |
| TradingView | Screenshot | Price data in a monospace font, with direction always paired with a sign or arrow. |
| Circle (plus your screenshot) | Screenshot | A three-column community: spaces, feed, and a right-hand context column. Source of concept E. Its marketing site relies on gradient washes, which we avoid. |
| Skool | Screenshot | Utilitarian, but its uniform card grid is a pattern to avoid. |
| OriginUI, 21st.dev | Screenshot | Good component states. 21st.dev's gradient and glow styling is avoided. |
| MasterClass | **Blocked** by a Cloudflare challenge | Not studied. |
| Mobbin, Refero, Pageflows, Dribbble | **Login required** | Not studied. Nothing here is based on them. |

The reference screenshots stayed in the session scratchpad and are not committed, because they are third-party content.

## 3. The five concepts

Each concept has its own layout, navigation model, typeface and accent, in light and dark. They share one rule: **a single accent colour for actions and focus, and long/short colours only on price data, always paired with a word and an arrow.**

| | Layout and navigation | Type | Accent | Signature interaction |
|---|---|---|---|---|
| **A · Ticket Desk** | Sidebar app (bottom tabs on mobile). Today's call is the hero. | Inter, JetBrains Mono, Bricolage for the logo | Violet `#5b3fd9` | A perforated **ticket** with levels and a feed-window meter. Selecting a call in the rail swaps it into the ticket. |
| **B · Session Clock** | Top nav. The page is organised around the **trading day in Manila time**. | IBM Plex Sans and Mono | Graphite with brass `#9a5b00` | A 24-hour session strip with a live "now" line. Calls are pinned to their session, and a session filter (radio group) narrows the table. |
| **C · Ledger** | Icon rail (bottom tabs on mobile). A list with a detail pane. | Geist and Geist Mono | Monochrome | One chronological activity list. **j/k and the arrow keys** move through it, and **Ctrl/⌘K** opens a jump palette. |
| **D · Morning Brief** | A single reading column, written like a dated brief. | Source Serif 4 and Public Sans | Forest `#1f5c3d` | **Day stepping** back through the 30-day window. Each day lists new calls, updates and community quotes. |
| **E · Community Floor** | Three columns: spaces, a mixed feed, and personal context. | Instrument Sans | Teal `#0e6b68` | Calls and discussions in one feed, with a composer, filter tabs and a "Leaving the feed soon" panel. |

## 4. Review evidence

All results below come from real runs in Microsoft Edge via Playwright on 2026-12-06 (`tests/e2e/design-lab.spec.ts`).

| Check | Result |
|---|---|
| Switcher: tabs pattern, roving focus, ←/→/Home/End, `?concept=` and `?theme=` in the URL, survives reload | Pass, desktop and mobile. A stale-state bug with fast key presses was found and fixed: focus now drives the selection. |
| A: swap the hero ticket | Pass |
| B: session filter | Pass |
| C: j/k focus movement; Ctrl+K palette search with Enter | Pass |
| D: day stepping, with Next disabled on today | Pass |
| E: feed filter, like toggle (`aria-pressed`) | Pass |
| axe-core (WCAG 2.0/2.1/2.2 A and AA), 5 concepts × 2 themes × 2 devices | **0 serious or critical violations** |
| Horizontal overflow at 1440, 768 and 375 px, light and dark | None (30 captures) |
| Screenshots | `tests/e2e/screenshots/design-lab/{concept}-{width}-{theme}.png`, 30 files |

**Problems the visual review found, all fixed before this document:**
- A's target and stop values collided ("1.09601.0798"). Targets now stack.
- A and D always said "Good evening", even at 01:36. The greeting now follows the hour in Manila.
- B's lesson card always said "Before London opens". It now names the next session to open.
- A and C had no navigation below the md breakpoint. Both now have a bottom tab bar.
- B's call dots sat on top of the session labels. They are now placed mid-session, side by side.

**Not verified:** screen-reader output (NVDA or VoiceOver), real touch devices, and contrast in Windows forced-colours mode. Axe covers only part of WCAG, so it does not establish conformance.

## 5. Critique

### Anti-slop check

None of the concepts use gradients, glow, glassmorphism, bento grids, decorative icons, fabricated statistics, emoji, uppercase tracked eyebrows or `transition: all`.

| Risk | Where | Note |
|---|---|---|
| Violet sits close to the generic AI accent | A | Your original spec asked for a "restrained purple". The design directive says to avoid generic purple-and-blue. **These two conflict, so you decide.** |
| One card per item | E | Every feed item is a bordered card. It is acceptable for a social feed, but rows separated by rules would be quieter. |
| A one-off decorative treatment | A | The perforation is the only decoration. It is justified, because a trade call *is* a ticket. |
| A serif plus forest green could read as the "editorial" AI look | D | Mitigated: the background is near-white rather than cream, and the content is real trading data. |

### Per concept

- **A · Ticket Desk.** The most familiar app shell, with the strongest single object (the ticket). It is the closest to what is already built, so it costs the least to adopt. Weaknesses: the purple question above, and only one call gets attention at a time.
- **B · Session Clock.** The most specific to trading. No generic template organises by session, and for members in Manila the question "which market is open right now?" is real. Weaknesses: the strip is cramped at 375px, and the frame depends on a live clock, so it needs care with time zones and daylight saving (London and New York change their hours; Manila does not).
- **C · Ledger.** The fastest for a daily habit and the most accessible to keyboard users. It treats every item as a row and is calm in both themes. Weaknesses: it feels austere to a first-week member, there is little brand expression, and the shortcuts need to be taught.
- **D · Morning Brief.** The best reading experience. It turns the 30-day window into navigation, which suits an education product. Weaknesses: it is slow for scanning many calls, it leans on editorial taste, and it is weak on mobile for quick checks.
- **E · Community Floor.** It matches your Circle reference and makes the community feel alive. Weaknesses: calls compete with chatter, it looks the most like other community platforms, and it is the least distinctive.

## 6. Recommendation: the strongest three

1. **B · Session Clock.** It is the most distinctive and the most specific to DrieNova's subject. Use it as the home frame.
2. **C · Ledger.** Its speed and keyboard model suit daily members. Its list-and-detail pattern is also the best fit for the full **Trades** page, whichever home you choose.
3. **A · Ticket Desk.** It costs the least to adopt, and the ticket is a strong signature. Keep the ticket as the call component in any direction.

A credible combination: **B's home frame + C's list/detail for the Trades page + A's ticket for each call**, with B's graphite-and-brass palette. D and E are not recommended as the home page. D's day stepping could become a "Daily brief" email or digest later. E's three-column layout could serve the Community page itself.

## 7. Decision needed (resolved, see §8)

The question was which concept, or combination, to build, and whether the accent stays violet.

## 8. Decision (2026-12-06)

The owner did not pick one of the five concepts. They asked for the product to **look like Linear** (linear.app, with a screenshot of the Linear app as the reference) after rejecting the first restyle.

What was built is closest to **concept C (list/detail)** with **A's ticket** for each call:
- Linear's frame: a sidebar on the background colour, an inset content panel, a slim toolbar header, dense two-line rows, a command palette, and dark by default.
- The trade ticket from A is kept as the detail view, because the levels and "where the idea is wrong" are the product's core.
- The violet accent stays, as a cooler, Linear-like violet. Neutrals are plain greys.

The concept code stays in `/design-lab` (development only) for reference; none of it is imported by product routes.
