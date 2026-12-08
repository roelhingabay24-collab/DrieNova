# ADR 0009: Strict role portals, guest-only landing, and Coursera-style learner shell

Date: 2026-12-08
Status: Accepted

## Context

Previously, signed-in staff had an account-menu switcher (`Open member app` / `Open Admin console`) and shared `/account` inside `MemberLayout`. Signed-in users could also navigate back to the public landing page (`/`), `/apply`, and `/signup`, and clicking a course from the member dashboard ejected learners out of `MemberLayout` into `PublicLayout`.

This caused three recurring UX and architecture problems:
1. Staff switching into the member shell saw empty/locked membership screens (such as the trading journal without a paid plan) and could confuse operator and learner contexts.
2. Signed-in users could unintentionally return to the public marketing landing page via browser navigation or header links.
3. Learners experienced a broken study loop (losing sidebar navigation, progress continuity, and command palette when opening a course or lesson).

## Decision

1. **Remove role/POV switching completely.** Staff (`owner` / `admin`) stay strictly inside `AdminLayout` (`/admin/*`, including their own `/admin/account` settings page). Learners stay strictly inside `MemberLayout`. Route guards (`RequireAdmin`, `RequireMember`) redirect cross-role visits back to the caller's own portal. Postgres RLS and MFA (`aal2`) remain the security boundary.
2. **Enforce a guest-only wall on public landing and onboarding routes.** `RequireGuest` immediately redirects signed-in users away from `/`, `/apply`, `/signup`, and `/activate-account` to their role home (`/admin` or `/dashboard`), and `LoginPage` redirects declaratively without flashing the sign-in form. `/pricing` redirects signed-in learners to `/membership` and staff to `/admin/plans`.
3. **Adopt a Coursera-style unified learner workspace.** `/courses`, `/courses/:slug`, and `/courses/:slug/lessons/:lessonId` render inside `CatalogLayout`: guests see the public storefront and free preview lessons; signed-in learners stay seamlessly inside `MemberLayout` with direct **Resume** links, course progress bars, and completed-lesson indicators; staff redirect to `/admin/courses`. `/legal/*` adapts via `LegalLayout` so signed-in users never drop back into the marketing header.
4. **Clear client query caches on auth user boundaries.** `AuthProvider` awaits role/MFA detail loading before publishing the initial session and clears the TanStack Query cache on sign-out or user change.

## Consequences

- Staff who want to test the learner experience sign out and use a dedicated test learner account, preventing cross-role UI states and stale session caches.
- Learners get an uninterrupted Coursera-style progression loop: Home → Resume / Course Syllabus → Lesson Player → Knowledge Check → Explore Catalog.
