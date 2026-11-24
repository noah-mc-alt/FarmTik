# FarmTik – Project Status

**Updated:** 2026-11-24 14:40 Europe/Berlin
**Milestone:** M0 – vertical-slice foundation
**Health:** Shared baseline ready; five parallel work packages dispatched

## Product goal

One playable, stable Three.js/Electron farming world: viewers can affect a running farm, autonomous vehicles execute real field-work stages, the world visibly responds, and the application can be built for Windows.

## Current baseline (verified)

- Local project directory: `C:\Users\PC\Documents\TikFarm`, private remote `noah-mc-alt/FarmTik`.
- `develop` at `0c665e4`, pushed to origin. `main` holds the governance commit only.
- Shared build config committed: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`.
- Public type contract committed: `src/types/index.ts` (FieldStage, MachineSnapshot, GameSnapshot, GameCommand, GameStateStore, events).
- `npm install` succeeded (462 packages); `npx tsc --noEmit` exits 0; Vite 6.4.6, TypeScript 5.9.3, Node 20.20.0.
- Five isolated git worktrees exist under `.worktrees/` and are synced to `develop`. They are ignored by git.
- Integration rule: `main` only receives tested `develop` commits; feature branches merge through `develop`.

## M0 delivery tracks

| Owner | Branch / worktree | Scope | State |
|---|---|---|---|
| Der Boss | develop | integration, contracts, repository governance | active |
| Atlas | feature/engine / `.worktrees/engine` | core loop, events, state, input, persistence, net bridge, Electron shell | dispatched |
| Panko | feature/world / `.worktrees/world` | procedural miniature farm world, lighting, instancing, FX hooks | dispatched |
| Miso | feature/gameplay / `.worktrees/gameplay` | field-work FSM, machines, autonomy, traffic, job planning | dispatched |
| Clover | feature/ui / `.worktrees/ui` | HUD, live board, viewer profiles, panels, settings, CSS | dispatched |
| Bramble | feature/testing / `.worktrees/testing` | tests, build validation, release checklist, docs | dispatched |

All five work in their own worktree only. Nobody edits shared config files without Boss review.

## Acceptance criteria for M0

- `npm run dev` starts a browser build.
- A procedural world, vehicle simulation and HUD can run together through typed contracts.
- Game state can be saved/loaded locally.
- `npm run build` passes with no TypeScript errors.
- QA baseline and release checklist exist.

## Open risks

1. TikTok LIVE authentication/event format requires an opt-in configuration and must never be simulated as a live connection.
2. Electron packaging will follow after browser baseline and production dependency audit; `electron/main.cjs` is still missing.
3. External visual assets are excluded; world art is procedural only.
4. Module registration API must be defined by Atlas before world/gameplay/UI can be composed into one app.

## Next integration step

Collect all five branches, resolve overlaps, merge into `develop`, run `npm test` and `npm run build`, then verify `npm run dev` in a browser before touching `main`.
