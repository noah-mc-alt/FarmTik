# FarmTik – Project Status

**Updated:** 2026-11-24 14:22 Europe/Berlin  
**Milestone:** M0 – vertical-slice foundation  
**Health:** Initial setup in progress

## Product goal

One playable, stable Three.js/Electron farming world: viewers can affect a running farm, autonomous vehicles execute real field-work stages, the world visibly responds, and the application can be built for Windows.

## Current baseline

- Local project directory: initialized from an empty folder.
- Remote: private GitHub repository `noah-mc-alt/FarmTik` created; default branch `main`.
- Shared contracts and delivery ownership: defined in `ARCHITECTURE.md`.
- Integration rule: `main` only receives tested `develop` commits; feature branches merge through `develop`.

## M0 delivery tracks

| Owner | Branch | Scope | State |
|---|---|---|---|
| Der Boss | develop | integration, contracts, repository governance | active |
| Atlas | feature/engine | Vite/TypeScript/Three foundation, runtime contracts | assigned |
| Panko | feature/world | procedural miniature farm world | assigned |
| Miso | feature/gameplay | field-work state machine and autonomous vehicle logic | assigned |
| Clover | feature/ui | responsive live dashboard and game HUD | assigned |
| Bramble | feature/testing | test/build/release harness | queued after capacity frees |

## Acceptance criteria for M0

- `npm run dev` starts a browser build.
- A procedural world, vehicle simulation and HUD can run together through typed contracts.
- Game state can be saved/loaded locally.
- `npm run build` passes with no TypeScript errors.
- QA baseline and release checklist exist.

## Open risks

1. TikTok LIVE authentication/event format requires an opt-in configuration and must never be simulated as a live connection.
2. Electron packaging will follow after browser baseline and production dependency audit.
3. External visual assets are excluded; world art is procedural only.

