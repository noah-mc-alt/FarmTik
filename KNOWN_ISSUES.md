# FarmTik – Known Issues

## Active (accepted limitations, not build blockers)

- TikTok LIVE is intentionally `disconnected` until a real WebSocket URL is configured; no demo feed is simulated. The UI labels this honestly.
- Traffic is deterministic yielding on the XZ plane without pathfinding or collision physics; parked/offline machines are not obstacles. An autonomous re-plan can override a manual job assignment.
- `GameSnapshot` has no per-job progress field; progress bars show field stages only. Extending the public contract needs Boss review.
- World visuals have no weather, LOD or real-GPU FPS measurement; particle pool is capped at 512 and vegetation at 5000 plants per field.
- The production bundle is ~614 kB (Three.js) and Vite emits a chunk-size warning. This is expected for a single-page 3D app.
- The Electron installer is unsigned (no signing certificate configured); Windows may show a SmartScreen warning.
- The video-matched look is stylized/low-poly, not photorealistic: the reference streamer's real webcam feed and TikTok viewer names cannot be recreated without a real connection, so those areas stay honest placeholders.

## Resolved during integration

- Empty browser scene despite a green build: factory modules did not satisfy Atlas' `register()` auto-discovery. Fixed by an explicit composition root in `src/integration/registerModules.ts`.
- No visible vehicles: gameplay was headless and the world had no machine meshes. Added procedural snapshot-driven machine meshes in `src/integration/machineView.ts`.
- 3D world completely hidden by the opaque dashboard background. Fixed in `src/integration/overlay.css` (transparent shell, narrower desktop columns).
- `npm run build` failed before Atlas delivered `src/main.ts`; today's integrated build passes, including Bramble's `tests/validate-build.mjs`.
- `electron/main.cjs` missing; the Electron shell exists and `npm run electron:build` produced `release/FarmTik Setup 0.1.0.exe`.
- The dynamic expansion existed only as contracts. One GoalManager + expansion system now runs in `src/core/expansion.ts`, is wired in `src/integration/registerModules.ts` to simulation fields, silos, world construction animations and the UI, pays each reward once, and restores from `farmtik.expansion.v1` without duplicates. Verified by `tests/integration/expansion-wiring.test.ts`.
- Machines used to drive autonomously and the dashboard covered the farm. Auto-planning is off, a chat `join` spawns a fresh tractor carrying the viewer's name (label in world and panel), distance fog is off with fixed daylight, and the panels start collapsed behind a HUD toggle. Verified by `tests/integration/join.test.ts` and a browser click/join check.
