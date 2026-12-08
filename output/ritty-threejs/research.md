# Ritty Three.js production research

The benchmark separates three jobs. Characters carry emotion with clear faces and silhouettes, textured sets place the action in a believable space, and close-ups show what caused the result. For Ritty, spend the most screen time and rendering detail on the coin handoff, the ship counter, and the register’s key-to-dial mechanism.

## Evidence and limits

Reviewed all 20 cached storyboards from `data/reference-intelligence/rea-breakdowns` in AI Automation, plus three cached shot strips and seven first-to-last frame groups from the four most relevant Shorts. The channel and those Shorts were located on YouTube. Frame observations come from the project cache. Coverage is sampled, so the review cannot establish every in-between movement, audio cue, or the creator’s software. The automated production labels attached to the thumbnails are unverified. [Rick’s Clips channel](https://www.youtube.com/@RicksClips3000)

Recomputed timings from all 20 cached `breakdown.json` files using each detected segment’s end minus its start. The cache contains 283 segments across 1,201.3 seconds. Median segment length is 2.90 seconds and mean is 4.25 seconds. Mine has 25 segments in 61.1 seconds, Prisoner has 12 in 55.3, and Crash has 19 in 59.4. A segment may include a transition or a move, so these counts describe the project’s segmentation rather than a count of literal hard cuts. The spread supports holding the geography where needed and cutting tighter for contact and reaction. [Mine Salting](https://www.youtube.com/shorts/TRUkQ1wbV2E) · [Prisoner](https://www.youtube.com/shorts/7dGWuCeZ8Ic) · [Crash](https://www.youtube.com/shorts/aD73kaL_PtY)

| Observed frame evidence | Transfer to Ritty |
| --- | --- |
| **Mine, 27.47–31.00 s.** The character leans over the pan. The scene cuts to an overhead insert where the pan grows in frame and the gold remains visible against its dark interior. The surrounding timber, tub, and lamp establish depth first. [Video](https://www.youtube.com/watch?v=TRUkQ1wbV2E&t=27s) | Show eyes, hand, and coin together before the move. Track or cut in as the hand closes. Keep the coin rim visible as the pocket opening receives it. |
| **Prisoner, 43.73–47.37 s.** Ordered stills show floor-level evidence, a character above it, and a change to a guard’s view through repeating bars. Amber illumination on the prop separates it from the cool cell. [Video](https://www.youtube.com/watch?v=7dGWuCeZ8Ic&t=43s) | Use the bar edge to lead the eye from till to clerk. Keep the tray and its few coins readable at the lid’s highest point. Give brass the warm highlight and dress the background in lower contrast. |
| **Crash, 27.17–31.27 s and 43.53–45.63 s.** The approach, nearer aftermath with debris, and a dashboard view use different camera positions. Across four dashboard samples, the road and sign visibly change size while the foreground remains a recognizable anchor. [Video](https://www.youtube.com/watch?v=aD73kaL_PtY&t=27s) | For the failed register, hold crank and gears together through the stop. Give the spring recoil a separate trajectory and let the aftermath settle before cutting. Use a slow physical dolly to reveal the counter and retain a stable frame of reference. |
| **Ancient Jar, 48.70–58.37 s.** The cutaway set first presents the circular mechanism, then the rod and the external result. Bright bronze against a cooler interior separates the path from the housing. [Video](https://www.youtube.com/watch?v=VS1Z_Q-Klt8&t=48s) | Establish the ship shaft and counter together, then show the rollover in detail. For the register, keep the key, lever, pawl, ratchet, and dial connected in a single view before using a macro insert. |

## Three.js choices

The AI Automation dependency resolved to Three.js **0.172.0**. Keep the render and preview on one pinned version and one time-based scene implementation.

| Decision | Practical route and alternative |
| --- | --- |
| **Character performance** | Use articulated procedural characters with explicit wrist and prop targets. A two-link elbow solution gives predictable contact and is cheap enough for repeated shots. Reserve bone-based CCD for a future skinned rig where shoulder limits, wrist orientation, and reusable clips warrant it. The official example demonstrates CCD on a skinned mesh. `GLTFLoader` gives a path for importing an original or licensed costume, prop, or retargetable character when the model justifies the extra pipeline. [CCDIK example](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_animation_skinning_ik.html) · [CCDIKSolver](https://threejs.org/docs/pages/CCDIKSolver.html) · [glTF example](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_loader_gltf.html) · [GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html) |
| **Sets and metals** | Reuse seeded `CanvasTexture` maps and shared mesh materials across shots. Use color-space-aware albedo, linear data maps, and restrained bump or normal relief for wood grain and brick. Separate brass, felt, and paper through roughness and specular response. A small authored environment map can enrich brass if the test frame shows insufficient reflection. Build geometry for edges, fasteners, and teeth that need to cast silhouettes. [CanvasTexture](https://threejs.org/docs/pages/CanvasTexture.html) · [MeshStandardMaterial](https://threejs.org/docs/pages/MeshStandardMaterial.html) |
| **Light and depth** | Start with one shadow-casting practical or key in an active set, cool fill, and restrained rim lighting. Keep the shadow camera close to the action and tune bias using the actor’s feet, the coin at the bar, and prop-to-bench contact. Each shadow-casting light adds a scene pass. Favor framing, haze, and background contrast for separation across most shots. The official `BokehPass` is a focused test for a hero macro, with its focal distance tied to the prop and the frame cost measured against the simpler shot. [Shadows](https://github.com/mrdoob/three.js/blob/dev/manual/pages/shadows.html) · [Spotlight example](https://github.com/mrdoob/three.js/blob/r172/examples/webgl_lights_spotlight.html) · [DOF example](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_postprocessing_dof.html) · [BokehPass](https://threejs.org/docs/pages/BokehPass.html) |
| **Browser and export** | Bundle the local npm package for repeatable offline renders. A hosted viewer can use a pinned CDN import map with core and addons at the same version when network access is part of the target. Sample at explicit output frame times, send frames to FFmpeg, and mux the supplied audio. Chrome’s WebGL2 renderer can use SwiftShader for a CPU fallback. WebCodecs is a candidate for in-browser encoding or frame processing if the local browser supports the exact codec/configuration and the application provides container demuxing and muxing. A decoded browser frame and a phone-size final playback test still verify the delivered MP4. [Three.js installation](https://threejs.org/manual/pages/installation.html) · [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html) · [SwiftShader](https://github.com/google/swiftshader) · [WebCodecs specification](https://www.w3.org/TR/webcodecs/) · [Chrome WebCodecs guide](https://developer.chrome.com/docs/web-platform/best-practices/webcodecs) · [FFmpeg formats](https://ffmpeg.org/ffmpeg-formats.html) |

Keep `frame index → shot time → actor/prop state → camera → renderer` deterministic. Give the actor rig responsibility for pose and contact points, the mechanism one input timeline and its linked outputs, and the shot responsibility for camera, lights, and captions. Reuse saloon, ship, and workshop assets so the next angle preserves geography. A matched style can emerge from the same visuals at different scales, without creating new assets for each shot.

## Acceptance gates

- **Sound-off story.** At phone size, review the coin before contact, in the hand, and at the pocket. Check the open till and empty space, shaft-to-counter connection, 9→0 rollover with its carry, gear jam and recoil, and a complete key-to-dial cycle. Check before, contact, and after frames.
- **Character and camera.** During contact, keep the active hand and destination in frame at the same time. Confirm both faces in the handshake, readable expressions in practical light, usable silhouettes against the background, and clear props above the caption zone. Inspect sampled frames for occlusion and play the intervals to catch jitter, jumps, or sliding feet.
- **Motion and materials.** Compare the warm practicals, grounded shadows, resolved material detail, and camera parallax against the prior Ritty cut at the same moments. Keep detail strongest inside the action zone. Verify changes in the encoded video, including reflections, fine texture, and dark gradients at phone size.
- **Delivery.** Render edit checkpoints first, apply independent reviewer feedback, then encode the full 9:16 runtime at the selected frame rate. Probe streams and duration, decode end to end, and play/seek in Chrome. Compare the V3 audio stream if it was preserved or log and check the new mix if it was changed.

## Indexed reference storyboards

Durations and segment counts come from the cache. The last column records visual cues inspected in the storyboard.

| # | Video | s / segments | Cue |
| --- | --- | --- | --- |
| 01 | [Why Astronauts Can’t Flush in Space](https://www.youtube.com/shorts/NpRAk-5VKlo) | 61.2 / 19 | Cabin panels and instruments, window and scope framing |
| 02 | [The Prisoner Who Tunneled Into a Bank](https://www.youtube.com/shorts/7dGWuCeZ8Ic) | 55.3 / 12 | Repeated vault geometry and transparent layered transitions |
| 03 | [Why Samurai Feared The Flying Thunder](https://www.youtube.com/shorts/R-mWVMM-LAs) | 59.1 / 12 | Long shot through night haze, prop and reaction inserts |
| 04 | [The Instinct That Makes You Crash](https://www.youtube.com/shorts/aD73kaL_PtY) | 59.4 / 19 | Repeated tree landmark, road-axis POV and aftermath |
| 05 | [How Mine Salting Worked](https://www.youtube.com/shorts/TRUkQ1wbV2E) | 61.1 / 25 | Lamp pools and leading rails, pan close-up |
| 06 | [How One Cart Stopped an Entire Army](https://www.youtube.com/shorts/i4hYq1oSXTg) | 66.8 / 9 | Wide formation views and exceptionally close mechanical viewpoint |
| 07 | [Why Drivers Started Filming The Road](https://www.youtube.com/shorts/e9NoHjAXYIY) | 62.2 / 19 | Exterior driving angles and dashcam viewpoint |
| 08 | [This Shape Saved Roller Coasters](https://www.youtube.com/shorts/QlDPMzGmYac) | 63.2 / 10 | Moonlit loop silhouette and rider-height angle |
| 09 | [The Pink Prison Cell Experiment](https://www.youtube.com/shorts/HxqtHI62otM) | 65.2 / 14 | Pink door/cell against cool corridors |
| 10 | [Why Perfect Railroads Don’t Work](https://www.youtube.com/shorts/7xS87iActkU) | 65.2 / 15 | Rails against canyon depth, track hardware insert |
| 11 | [Why Sailors Carried Storm Oil](https://www.youtube.com/shorts/Mz72MuPgnGY) | 64.6 / 9 | Ship-scale views alternate with close object illustrations |
| 12 | [How a Mirror Rigged a Horse Race](https://www.youtube.com/shorts/5WMQhPObNqQ) | 64.1 / 11 | Repeated circular race view and physical betting signs |
| 13 | [The Town Built Around a Button](https://www.youtube.com/shorts/ZDy3xXA2iHk) | 65.5 / 9 | Red button held as a motif across close and wide views |
| 14 | [Why the Second Draw Always Wins](https://www.youtube.com/shorts/LC8hYwUZ-kU) | 56.1 / 12 | Hand-detail views, eye direction, and effect inserts |
| 15 | [What the Grave Bell Really Meant](https://www.youtube.com/shorts/GM9UKnZ6JFw) | 59.5 / 11 | Isolated warm practicals in blue-night scenes |
| 16 | [The Job Nobody Wants in Japan](https://www.youtube.com/shorts/0m6G8pDtzNs) | 60.5 / 20 | Clock and calendar inserts give time a physical anchor |
| 17 | [The Ancient Jar That Warned an Empire](https://www.youtube.com/shorts/VS1Z_Q-Klt8) | 64.8 / 22 | Repeated bronze object, inside rod and outside effect |
| 18 | [Levels of Pirate Cannonballs](https://www.youtube.com/shorts/lnYLIWP2l-I) | 63.5 / 14 | Ship context and close cross-sections |
| 19 | [The Window That Breaks Japan’s Gambling Law](https://www.youtube.com/shorts/eQR3pgMiUF0) | 45.0 / 14 | Wet nighttime street, warm counters and readable signs |
| 20 | [Your Brain’s Secret Idea Zone](https://www.youtube.com/shorts/PL-Yro2meY4) | 39.1 / 7 | Lighting isolates floor motif, tank and elevator labels |
