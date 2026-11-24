# FarmTik – Project Status

**Updated:** 2026-11-24 15:53 Europe/Berlin
**Milestone:** M0 – playable vertical slice, video-matched look integrated
**Health:** All five work packages merged; browser build, tests and Windows installer verified

## Product goal

One playable, stable Three.js/Electron farming world: viewers can affect a running farm, autonomous vehicles execute real field-work stages, the world visibly responds, and the application can be built for Windows.

## Current baseline (verified)

- Local project directory: `C:\Users\PC\Documents\TikFarm`, private remote `noah-mc-alt/FarmTik`.
- `develop` carries every feature branch through explicit merge commits; `main` receives tested `develop` state only.
- Public contract: `src/types/index.ts`. Architecture and event contract: `ARCHITECTURE.md`.
- Toolchain: Vite 6.4.6, TypeScript 5.9.x, Vitest 3.2.x, Node 20.20.0, Three.js 0.176, Electron 35.
- `npx tsc --noEmit`: 0 errors. `npm test`: 8 files, 62 passed / 4 todo. `npm run build`: green. `node tests/validate-build.mjs`: OK.
- Browser check at 1280x720: canvas renders the procedural world, UI panels are readable, simulation advances, field buttons dispatch real commands, pause freezes and resumes the loop, no console errors or unhandled commands.

## M0 delivery tracks

| Owner | Branch / commit | Scope | State |
|---|---|---|---|
| Der Boss | develop | integration glue, composition root, overlay tuning, verification | done |
| Atlas | feature/engine / `16f33d2` | core loop, events, state, input, persistence, net bridge, Electron shell | merged, verified |
| Panko | feature/world / `5b4cd6a` | procedural miniature farm world, lighting, instancing, FX hooks | merged, verified |
| Miso | feature/gameplay / `fa88d77` | field-work FSM, machines, autonomy, traffic, job planning | merged, verified |
| Clover | feature/ui / `b0e302e` | HUD, live board, viewer profiles, panels, settings, CSS | merged, verified |
| Bramble | feature/testing / `a4bf3da` | tests, build validation, release checklist, docs | merged, verified |

All five worked in isolated worktrees with disjoint file ownership; no merge conflicts occurred.

## Integration work done by the Boss

- `src/integration/registerModules.ts`: explicit registration of world, gameplay and UI with `window.FarmTik` before `app.start()`. Replaces Atlas' auto-discovery, which found no `register()` export in the delivered factory modules and therefore produced an empty scene.
- `src/integration/machineView.ts`: procedural, snapshot-driven meshes for all five machine kinds (chassis, cabin, wheels, implements, status lamp). Closes the gap between Miso's headless simulation and Panko's world, which contains no vehicle meshes.
- `src/integration/videoTextures.ts` + `videoLook.ts`: canvas-generated grass, crop, soil, gravel, roof, silo, wall and cow-hide maps derived from the supplied reference video, plus the field grid, gravel lanes, red-roofed shed, silo, windmill, open cattle barn with black-and-white cows and the blue yard truck.
- `src/integration/streamOverlay.ts` + `stream.css`: stream-style red banner, yellow viewers card, green chat prompt, event strip and projected in-world labels, matched to the reference.
- Camera switched to a steep orthographic top-down view; the simulation starts with four 40x30 m fields in a 2x2 grid. Machines run at 0.0075 units/ms and work whole fields on serpentine paths. UI widgets accept real mouse clicks again.
- `src/integration/overlay.css`: transparent UI shell and narrower desktop side columns so the 3D world is the visible centrepiece; narrow-screen behaviour left to Clover's responsive rules.
- `src/core/app.ts`: removed dead auto-discovery code; `src/core/events.ts`: added the typed `world.effectRequested` boundary event.

## Acceptance criteria for M0

- [x] `npm run dev` starts a browser build with a visible world.
- [x] World, vehicle simulation and HUD run together through typed contracts.
- [x] Game state is saved/loaded locally with schema version 1.
- [x] `npm run build` passes with no TypeScript errors.
- [x] QA baseline and release checklist exist.
- [x] Windows installer from `npm run electron:build` — `release/FarmTik Setup 0.1.0.exe` (85 MB) and `release/win-unpacked/FarmTik.exe` produced.

## Open risks

1. TikTok LIVE needs an explicit WebSocket URL; status is truthfully `disconnected` until then. No simulated feed exists.
2. Machine traffic uses deterministic yielding, no pathfinding or collision physics; manual assignments can be re-planned by the autonomous planner.
3. `GameSnapshot` carries no per-job progress; progress bars in the UI reflect field stages only.
4. Production bundle is ~576 kB (Three.js); a chunk-size warning is expected, not a failure.
5. 60 FPS target is not measured on real GPU hardware yet.

## Next step

Publish the tested `develop` state to `main`; keep the TikTok bridge opt-in and add a real WebSocket endpoint when one exists.
