# DrieNova design system

| | |
|---|---|
| Version | 0.4 (2026-12-22) |
| Status | **Decided: a Linear-style product UI** (owner's choice, with linear.app as the reference). See `design-exploration.md` §8. |
| Source of truth | `apps/web/src/styles/index.css` (product tokens) and `apps/web/src/components/` |
| Checks | `npm run check:contrast`, the Playwright and axe specs, and `npm run typecheck` |

The member and admin experiences share these tokens and components, but **they are separate layouts and route trees.** The admin console is a denser, utilitarian shell that never appears to members.

## 1. Principles

1. **The trade call is the material.** Levels, direction and the time left in the 30-day feed are what members come for. Give them the most typographic care.
2. **One accent.** It marks actions, focus, links and the current location, and nothing else.
3. **Long and short always use colour, an arrow and a word together.** Colour alone never carries the meaning.
4. **Quiet surfaces, real material.** Surfaces stay quiet, but they are not blank (owner decision, 2026-12-19). Background art is drawn only from the product's own material: an annotated chart, the mentor's journal page and film grain, rendered by `scripts/art/render-art.mjs` (`npm run art:render`), never stock photos or AI-generated images. One faint grid with a screen-light wash is allowed behind the landing hero and the sign-in page. Text never sits on busy art. Exceptions asked for by the owner on 2026-12-22: the hero's background film (licensed stock footage of a trader at his screens, cut by `scripts/art/cut-hero-film.mjs`; sources in `hero-film-sources.md`; it replaced a code-rendered film the owner rejected the same day), the payout card (the instructor's largest genuine Topstep payout in `--gold`, its card in front of two more) and the pricing ribbon with near-opaque frosted cards. Still banned elsewhere: glow blobs, glass panels, decorative icons, bento grids, fabricated stats and uppercase tracked eyebrows.
5. **Honest numbers.** Money is formatted from integer centavos, and times display in Asia/Manila with "PHT".
6. **Landing: one idea per screen** (owner-approved concept, 2026-12-22). Film, payout, one lesson, the library, the price list, three questions; few words and no repeated explanations. The lesson chart draws itself once, left to right, as it scrolls in, and is complete with reduced motion. The price list sits on light paper (`.landing-paper`) in both themes. Elsewhere, motion stays short and rare; no infinite or looping decoration, except the hero film and the stories rows. Both stand still with reduced motion. The stories can also be paused; the film has no pause button by owner decision (2026-12-22), an accepted exception to WCAG 2.2.2.
7. **Member home: the next lesson first** (owner-approved concept, 2026-12-22). A greeting, the membership in one line (gold only in its last days), then the next lesson large with one primary button. Below it: courses as rows and up to three new videos. Display type is for the greeting and the lesson title; text is 14 px or larger, mostly 16. A payment row appears only while one is open. No profit figures, streaks or badges. In dark mode the member app uses the landing page's black (`.landing-noir`); the admin console keeps the slate palette below.

## 2. Tokens

The tokens have three layers:

1. **Primitive values**, kept as hex values in CSS custom properties.
2. **Semantic roles**: `--bg`, `--ink`, and so on.
3. **Tailwind utilities** that `@theme inline` generates (`bg-surface`, `text-muted`, `text-long`, …).

Components use only the semantic utilities. Raw hex values never appear in components.

| Role | Purpose | Light | Dark (default) |
|---|---|---|---|
| `bg` | App frame behind the panel | `#f4f6f9` | `#0a0e15` |
| `surface` / `surface-2` | Content panel / hover, selection, inset | `#ffffff` / `#edf0f4` | `#111722` / `#19212e` |
| `ink` / `muted` | Primary and secondary text | `#0d1521` / `#566173` | `#e3e8ef` / `#8794a8` |
| `line` | Borders and row dividers | `#dde2e9` | `#222b39` |
| `accent` / `accent-ink` / `accent-soft` / `accent-text` | Actions, focus, links, selection | `#1d5cf0` / `#fff` / `#e7eefe` / `#1a4fcf` | `#2962ff` / `#fff` / `#14213d` / `#82a6ff` |
| `long` / `long-soft` | Long, profit, target | `#0b7a52` / `#e1f4ec` | `#26c08a` / `#0f2a21` |
| `short` / `short-soft` | Short, loss, stop, destructive | `#c42a33` / `#fdeaec` | `#f6656b` / `#2e1519` |
| `warn` / `warn-soft` | Expiring, needs attention | `#8a5800` / `#fdf3dc` | `#e3b34f` / `#2a2212` |
| `chart-*` | Dark chart canvas & text roles (`bg`, `grid`, `ink`, `muted`, `text`, `accent`, `up`, `up-text`, `down`, `down-text`) | `#0e1624` canvas | `#0b111b` canvas |

Neutrals are cool slate-grey; the only colour is the TradingView blue accent and the long/short/warn signals. The design-lab concepts in `features/design-lab/lab.css` keep their own value sets for reference.

**Contrast, measured:** `npm run check:contrast` checks every text-on-background pair across the product palette (including chart canvas tokens) and all five concepts, in light and dark. Every pair is at least **4.64:1**; the WCAG 2.2 AA requirement for body text is 4.5:1. CI runs this check.

## 3. Typography

| Role | Current | Rules |
|---|---|---|
| Body / UI | Inter Variable | 16px base, line-height 1.55. Inputs are at least 16px on mobile (this prevents iOS zoom). |
| Data | JetBrains Mono Variable | Use it **only** for prices, levels, instrument codes and times. Never for labels. |
| Display | Archivo Variable (118% width) | Use it for display headings (`h1`/`h2`/`h3`). |

- **Type scale:** 12 / 14 / 16 / 18 / 20 / 24 / 30 / 36 / 48. Text smaller than 12px is allowed only for axis ticks.
- **Weights:** 400 for body, 500 for labels, 600 for headings and emphasis. Use 700 only for the logo.
- **Faces:** at most two families plus one data face.
- **Headlines:** seven words or fewer, in sentence case.
- **Numbers:** prices use `tabular-nums` or the data face, so columns don't shift.
- **Fonts:** all are self-hosted with @fontsource (OFL), so no third-party font requests are made. The CSP sets `font-src 'self'`.

## 4. Space, radius, elevation and layout

- **Spacing:** a 4px base, using Tailwind steps 1, 2, 3, 4, 5, 6, 8, 10, 12 and 16. Use 16px of padding inside panels on mobile and 24px from md up.
- **Radius:** use **one radius per nesting level.** Controls get 8px, panels 12–16px, and pills (meters only) are fully rounded. A child element never has a larger radius than its parent.
- **Elevation:** use borders, not shadows. Shadows are for overlays only (the dialog, the palette and toasts), with one shadow token.
- **Breakpoints** (Tailwind defaults):
  - `sm` 640: tables gain columns.
  - `md` 768: the sidebar or rail replaces the bottom tabs.
  - `lg` 1024: two-column layouts.
  - `xl` 1280.

  The app is tested at 375, 768 and 1440 px, with no horizontal page scroll at any of them.
- **Containers:** member content goes up to `max-w-5xl` or `6xl`. The admin console sets `--page-width: 84rem` (`.admin-console`), because staff work in lists with details beside them. Reading columns are 65–75 characters wide.
- **Z-index scale:** content 0, sticky bars 30, the design-lab bar 40, overlays and dialogs 50.

## 5. Components and states

Every interactive component has these states:

- **default**
- **hover**, which is never the only way to signal something
- **focus-visible**, a 2px accent outline with a 2px offset
- **active**
- **disabled**, which uses the `disabled` attribute plus 50% opacity, and keeps a non-pointer cursor
- **loading**, where relevant

| Component | File | Variants and notes |
|---|---|---|
| Button / ButtonLink | `components/ui/button.tsx` | Variants: `primary`, `secondary`, `ghost`, `danger`. Sizes: `sm` is 36px (dense admin tables only), `md` 44px (the default) and `lg` 48px. `loading` keeps the label and adds a spinner. |
| TextField, TextArea, SelectField, Checkbox | `components/ui/field.tsx` | Always a visible `<label>`. Helper text and errors sit under the field and are linked by `aria-describedby`. Errors use `role="alert"` and say how to fix the problem. Fields set the right `autocomplete` and `inputMode`. |
| Card | `components/ui/misc.tsx` | A bordered surface. Use it to group content, not to wrap every item. |
| Badge | `misc.tsx` | Tones: neutral, accent, long, short and warn. Use badges for statuses only, never for decoration. |
| Notice / ErrorNotice | `misc.tsx` | Kinds: info, success, warn and error. ErrorNotice maps a server error code to plain text and offers a retry. |
| Skeleton / LoadingBlock | `misc.tsx` | Show a skeleton once loading takes more than 300ms. Skeletons keep the space reserved, so nothing shifts. |
| DetailPanel / ListWithDetail | `features/admin/shared.tsx` | Admin lists: the open row sits beside the list from `xl` (a non-modal dialog; Escape closes it and focus returns to the row) and in a modal dialog below that. States: placeholder, loading, error, open, busy, unsaved (asks before closing). |
| ViewTabs | `features/admin/shared.tsx` | Underlined views of one page. The number waiting in a view follows its label and is left out at zero. |
| RevenueChart | `features/admin/RevenueChart.tsx` | Daily bars in the accent colour. Days without a sale stay as gaps. Pointing at or touching a day shows its figures above the chart; the table on the Revenue page holds the same numbers. |
| EmptyState | `misc.tsx` | Says what is missing and offers one next action. |
| PageHeader | `misc.tsx` | Title and actions. **Fix needed:** its `eyebrow` currently renders uppercase tracked mono text, a known AI tell. Change it to a sentence-case muted label when the concept is applied. |
| AsyncContent | `components/ui/async-content.tsx` | Composes the loading skeleton, empty state, safe recovery message and ready content for an enabled data query. |
| EditorDialog | `features/admin/shared.tsx` | Native modal with `title`, optional visible `description`, `onDismiss`, and optional `busy` and `dirty` states. |
| FilterGroup | `components/ui/filter-group.tsx` | Controlled buttons with a group label, typed options and `aria-pressed` for the active filter. |
| MediaCardLink | `components/ui/media-card-link.tsx` | One linked preview and title. `compact` fits mixed video grids. `surface` fits course grids. |
| TradeTicket | `features/trades/TradeTicket.tsx` | The signature component, provisional. It shows levels in the data face, direction with an arrow and a word, a feed-window meter, and updates in a log. |
| Logo, ThemeToggle, RiskNote | `components/brand.tsx` | RiskNote ("education only, not financial advice") appears wherever a call is shown. |

### Patterns

- **Forms.** Keep to one column. Mark required fields. Validate on blur, then again on submit. After a failed submit, focus the first invalid field. Server errors are mapped to plain sentences by `friendlyError`.
- **Tables.** Use a semantic `<table>` with a `<caption>`. Numbers are right-aligned and use tabular figures. Lower-priority columns hide below `sm`, and the full detail stays reachable from the row. Admin tables page through results with a page size and a visible count.
- **Charts.** These are trade chart images, served through signed URLs, and admin revenue figures. Revenue is a plain table first; any chart must have a data-table equivalent and use colour plus a label. No chart library is installed yet. Choose one, using the `dataviz` skill, when a real need appears.
- **Video.** Use the native `<video controls>` element with a signed URL. The URL is fetched when playback starts; when it expires, it is requested again. Progress is saved every 15 seconds during playback, on pause and on end. The playback position is restored when a lesson reopens. Provide captions or a transcript when the owner supplies them.
- **Page states.**
  - **Loading:** a skeleton.
  - **Empty:** an EmptyState with an action.
  - **Error:** an ErrorNotice with a retry.
  - **Success:** an inline Notice, or a toast with `aria-live="polite"` that never steals focus.
  - **Not entitled:** explain why, and link to Pricing.
  - **Expired from the feed:** say that the call left the feed after 30 days.

### Shared component APIs

Feature modules own queries, filters, permissions and product wording. Shared components own layout and interaction semantics. Keep URL state in the page so filters survive reload and browser navigation.

```tsx
<AsyncContent
  query={requests}
  loadingLabel="Loading invitation requests"
  errorMessage="Check your connection and try loading requests again."
  onRetry={() => requests.refetch()}
  empty={(rows) => rows.length === 0 ? <EmptyState title="No requests waiting" /> : null}
>
  {(rows) => <RequestRows rows={rows} />}
</AsyncContent>
```

`query` needs `data`, `isError` and `isFetching`. Pass it only where the query is enabled. `undefined` means the first response is still missing. An empty renderer returns an element only after data arrives, and returns `null` to show the regular content. Loaded results stay visible while a refresh runs. Set `retainDataOnError` only when the feature verifies a temporary failure and can safely show the last result. Permission errors should hide cached records. Use public recovery copy for `errorMessage`.

```tsx
<EditorDialog
  title="Set up a member"
  description="The member will choose a password at first sign-in."
  onDismiss={close}
  busy={saving}
>
  <MemberSetupForm />
</EditorDialog>

<FilterGroup label="Video categories" options={categories} value={filter} onChange={setFilter} />

<MediaCardLink to="/courses/risk-first" media={<CourseCover slug="risk-first" />}
  title="Risk First" headingLevel={2} variant="surface">
  <p>Position sizing and trade review</p>
</MediaCardLink>
```

Give dialogs a short description when users need context before acting. Keep field errors beside the relevant inputs. Use normal buttons for filters and a single link for each card. Place separate buttons outside the card link. Keep authorization and form submission in the feature layer.

## 6. Themes

Light and dark are designed together, not by inverting colours.

- **Dark is the default.** `public/theme-init.js` sets the `.dark` class before the first paint, from the stored choice (`drienova-theme`: dark, light or system) or dark when nothing is stored. It is an external file, so it complies with the CSP.
- The toggle cycles dark → light → system. The command palette can set the theme too. Where the View Transitions API exists, the new theme spreads in a circle from the toggle.
- `color-scheme` follows the theme, so native controls and scrollbars match.
- Dark surfaces step up in lightness for elevation, and accents are lighter and less saturated.
- Every pair is contrast-checked in both themes, as described in section 2.

## 7. Motion

- Animate only transform and opacity, never `transition: all`.
- Durations are 150–200ms for micro-interactions and up to 300ms for overlays. Use ease-out on enter; exits take about 70% of the enter duration.
- Motion must mean something: a state change, where an overlay came from, or a list arriving in order.
- **Motion is opt-in:** every animation sits inside `prefers-reduced-motion: no-preference`. Under `reduce`, elements render in their final static state. The spinner slows down rather than stopping.
- Utilities in `index.css`: `motion-page` and `motion-rise` (rows rise in, staggered by `--i` × 70ms), `motion-print` (the trade ticket reveals top-down), `motion-fill` (meters and progress fill), `motion-pop` (menus, notices, dialogs), `motion-reveal` (landing sections on scroll, via `animation-timeline: view()` inside `@supports`), `lift` and `nudge-arrow` (hover).

## 8. Accessibility baseline (WCAG 2.2 AA target)

- There is a skip link, one `<h1>` per route, and focus moves to the main region on navigation.
- Everything works from the keyboard, with a visible focus ring, and focus is never trapped except inside an open dialog.
- Targets are at least 24×24 CSS px (WCAG 2.2) and 44px on touch layouts.
- Icon-only buttons have an `aria-label`, and decorative icons use `aria-hidden`.
- Live regions are polite, and errors use `role="alert"`.
- **Evidence and limits:** automated axe scans and the contrast script pass. Testing with a real screen reader is **not done yet**; see `docs/evidence-ledger.md`.

## 9. App shell (Linear-style)

- **Frame:** a sidebar on the `bg` colour (logo, avatar, "Search or jump to…" with Ctrl K, 32px nav rows, a collapsible Help group, then sign out and the theme toggle). Content sits in an inset, rounded, bordered `surface` panel that scrolls on its own.
- **Page header:** inside the app, `PageHeader` becomes a slim sticky toolbar: breadcrumb › title on the left, actions on the right, an optional description row below it.
- **Lists over cards:** trade posts, courses and community posts are dense rows: two lines each, metadata on the right, dividers instead of shadows. The trade feed is a list/detail view; the selected post is in the URL (`?post=`).
- **Command palette:** Ctrl K or ⌘K opens a native `<dialog>` with the combobox/listbox pattern, for navigating and changing the theme.
- **Mobile:** a top bar (search, theme, sign out), a bottom tab bar for members, a scrolling nav strip for admins. The trade detail opens inline under the selected row.

## 10. Open items

1. The admin trade and content screens still use the earlier card layout. They work, but are denser and less consistent than the member side.
2. Decide whether to copy in shadcn/ui primitives (dialog, popover, combobox) or keep the hand-built ones.
