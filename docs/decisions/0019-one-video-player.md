# 0019: One video player with its controls on the picture

Date: 2026-12-30. Status: accepted by the owner on 2026-12-31 after seeing the before and after pictures.

## Context

The browser's own controls were inside the video and DrieNova's speed, skip and full-screen buttons sat in a bar below it.
The owner asked for a player that works like Netflix, with every button inside the video, on desktop and mobile.

## Decision

- `features/learning/VideoPlayer.tsx` is the only player. The Video Library, lessons, the free preview and both admin
  previews use it. Browser controls are off.
- Controls lie on the picture, fade 3 seconds after the last movement while playing, and stay while the video is paused,
  a panel is open or a control has keyboard focus.
- Narrow players (container query, not screen size) put large play and 10-second buttons in the middle. Tap shows or hides
  the controls; a double tap on a side skips 10 seconds. On wide players a click plays or pauses, a double click is full screen.
- The timeline and volume are native range inputs, so keyboard and screen-reader use come from the browser.
- Shortcuts keep their keys. Left and right arrows (5 seconds) are new. They also work in the admin previews.
- No player library: the native element plus about 450 lines covers the need without a dependency.

## Consequences

- iPhone Safari cannot put a page element in full screen, so full screen there uses Apple's own player and controls.
- Lessons of one course keep the player mounted, so full screen survives moving to the next lesson.
- A captions button belongs in `VideoControlsBar`, next to speed; `VideoPlayer` already accepts `<track>` children.
