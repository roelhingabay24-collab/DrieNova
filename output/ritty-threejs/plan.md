# Ritty Three.js short — implementation and verification plan

## Outcome and decisions

Build an original polished vertical Three.js short, preserving the supplied V3 English narration and its existing 30-shot cadence through 63.2667 seconds (1,898 frames at 30 fps). The review reference informs pacing and clarity; do not copy its assets or distinctive shots. Deliver the final source and compatible MP4 under `D:\My projects\AI Automation` after staging and verification in this folder.

Use reusable procedural sets and expressive articulated characters, with time-driven animation and simple cinematic lighting. This retains actual depth and controlled camera moves without the complexity and rendering expense of physics, external character rigs, or heavy postprocessing. A Three.js rewrite fails its purpose if shots merely resemble flat illustrated panels: verify parallax, character silhouette, lighting, and actual object interactions early.

Source evidence: existing `../ritty-short/film.js` contains the 30 timed shots; `../ritty-short/render.cjs` exports 1080x1920 at 30 fps, 1,898 frames, reusing reference audio. Preserve the previous output. Root has verified Three.js 0.172, esbuild, Playwright, reusable renderer-page/proceduralTextures.ts, and Chrome hardware WebGL2 via Intel Direct3D11 in the AI Automation environment; reuse that proven toolchain and inspect the existing texture/renderer contracts before extending them.

## Build order and file ownership

The expanded overhaul is benchmark-first. Before the full Ritty timeline or export, research freely usable browser/CDN techniques and reusable kits, build an actual moving coin/hand and mechanical benchmark, inspect before/contact/after states and continuous motion, collect independent critique, and integrate fixes. Free-to-use tools/assets and reproducible browser delivery are constraints. Do not spend the full-film render budget until motion legibility and render throughput pass this gate.

Reusable platform integration is a separate release gate after the kit and benchmark pass: inspect the existing platform's actual renderer entry, configuration, consumers, and regression checks; integrate the approved kits as the default for future relevant productions; verify a new production uses that default and existing unrelated render modes continue working. The standalone Ritty film does not itself prove this integration. Stage/review changes before any deployment; no paid services or publication is authorized by this plan.

| Slice | Files / owner boundary | Contract and risk | Required check |
| --- | --- | --- | --- |
| 1. Runtime and representative shot | Root: `index.html`, `main.js`, pinned local Three.js dependency | One renderer at 1080x1920; explicit `renderAt(t)`; await readiness; no wall-clock, random frame accumulation, or network dependencies during export. Prove one saloon and one mechanical shot before full build. | Render identical times twice and compare pixels; zero browser errors; capture and inspect desktop and phone previews. Benchmark representative frames to estimate total render time. |
| 2. Sets and characters | Build owner: `world.js` (or explicitly agreed scene module) | Factory returns reusable groups, named pose controls, and lights. Root owns camera and time. Objects use consistent scale; facial/hand detail must survive phone-size viewing. No allocations or material creation per frame. | Inspect saloon, ship, workshop, and factory shots for depth, silhouettes, clipping, finger/object contact, and camera composition. |
| 3. Mechanics and interactions | Build owner: `mechanisms.mjs` | Self-contained Three.js PBR factories `makeShipCounter()`, `makeRegister(options)`, `makeBell()` return `{root, animate(state), anchors}`. Local +Z faces camera; anchor objects belong to their assembly. Pose is a pure function of supplied state, including reverse seeks. These are simplified explanatory mechanisms, not claims of exact patent engineering. | Before full film, benchmark continuous motion and capture before/contact/transfer/after coin frames, nine-to-zero rollover, key down, linkage travel, meshed gears, dial increment, jam, and bell response. No floating coin, intersections, or independently spinning decorative gears. |
| 4. Timeline and captions | Root: `timeline.js`, caption overlay/compositor | Preserve 30 existing boundaries and audio beats; root chooses scene visibility/camera and poses by time. Caption text is canvas-composited into exported frames, not DOM-only. Avoid static freeze frames and perpetual camera wobble. | Sample every shot midpoint plus both sides of every cut. Verify captions and scene are synchronized; inspect action moments at final and phone size. |
| 5. Export and delivery | Root: `render.cjs`, verification scripts, review artifacts | Export after renderer/texture/font readiness with deterministic frame times. Pipe bounded batches with backpressure; use temporary output until successful. H.264 yuv420p, faststart, AAC compatible audio (copy only after codec verification), exact duration matching source. | ffprobe dimensions/fps/duration/streams; full ffmpeg decode; audio coverage and ending inspected; compare selected encoded frames with browser capture. Copy only verified deliverables to destination and verify file sizes/hash. |

Keep one writer for each owned file. Explicit module signatures and coordinate convention must be agreed before builders start; no worker edits root-owned files. If contracts change, update this plan before continuing.

## Visual action acceptance

- Coin theft: make one high-contrast coin unmistakable on the counter, hold a visible anticipation, close the fingers onto that exact coin, then move the same coin with the hand toward a clearly visible pocket. Keep counter, hand, and pocket in frame until arrival. Hide the coin only when it crosses the pocket opening; leave the counter visibly empty. Reserve at least three distinct readable states in the existing 11.4–13.7-second shot. No text may cover the hand/coin path.
- Counter and carry: choose a near-front cutaway or three-quarter camera that clearly separates shaft, first wheel, carry tooth, and second wheel. Let the first wheel reach nine, pass zero, and only then show the next digit increment. Avoid too many simultaneous moving parts.
- Key-to-total chain: reveal key depression, rod travel, gear transmission, and dial change in one stable view or two contiguous close-ups. Gear centers, radii/tooth pitch, and opposite rotation must remain visibly consistent. Use restrained highlight color to trace the active part; explanatory labels must not substitute for the motion.
- Character storytelling: readable gaze, posture, hands, and reaction poses; differentiated James/John/customer/worker silhouettes. Frame expressions close enough to read. Secondary crowd motion stays subordinate.
- Captions: high contrast with safe margins, maximum two short lines, consistent baseline, no overlap with critical action. At a 390px-wide preview, body captions should remain comfortably readable. Keep hook visuals immediate and final beat long enough to resolve.

## Performance and rendering gates

Reuse geometry/materials and static scene groups; hide inactive sets. Limit shadow-casting lights and shadow map size; avoid SSAO, screen-space reflections, realtime depth-of-field, and excessive transparent layers unless a measured benchmark supports them. Browser WebGL must be tested before assuming the earlier Canvas2D launch flags work: `--disable-gpu` may force software rendering. Prefer a proven hardware path where available, otherwise benchmark software rendering and choose simpler lights/geometry while retaining native export resolution. Dispose only at teardown.

Start with six representative stills and a short action clip, then inspect and integrate critique before spending time on the full export. A full render is not a substitute for checking motion.

## Verification and feedback integration

1. Establish baseline from the existing supplied/previous short; record actual frames inspected. Do not manufacture a new baseline.
2. Browser harness loads local assets, waits for readiness, records page/console errors, calls `renderAt` at all boundaries and action checkpoints, captures actual frames, and verifies dimensions and finite transforms.
3. Review every contact-sheet frame plus enlarged coin/mechanics/face details with the image viewer. Preview at 390x844 and approximately 1366x900; verify page fit/no horizontal overflow if a preview UI is shipped. Screenshots prove composition, not continuous motion.
4. Independent critique must identify concrete expected-versus-observed problems at timestamps. Root records each actionable item, fixes in scope, and recaptures affected times. Reject speculative redesign that does not improve the requested outcome.
5. Inspect continuous action clips, then the final full encode for cut timing, narration synchronization, ending, audio continuity, and black/blank frames. Report technical checks separately from subjective art review.
6. Delivery evidence: final MP4 path, source entry/export command, stream/duration result, screenshots actually inspected, critique fixes integrated, and any remaining limitation. Never claim full visual or audio review if only stills/metadata were checked.

## Principal risks

Three-dimensional geometry alone does not create polished character animation; prioritize expressive poses and readable staging over prop quantity. Gear movement that is mechanically inconsistent undermines the central explanation. Existing narration length is 63.2667 seconds rather than exactly 63.000; preserve the supplied ending unless the user explicitly requires a trim. Destination writes may require permission, so complete a concrete verified staging result before requesting any necessary escalation.

