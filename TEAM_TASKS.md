# FarmTik – Team Tasks

## Working agreement

1. Work only inside the named ownership paths unless the Boss assigns a shared-file change.
2. Rebase or inspect `develop` before creating a pull request.
3. Every delivery reports files changed, test command/result, known limitations and integration notes.
4. No visual asset files, remote texture downloads, secret files or fake TikTok connectivity.
5. Shared contract changes require a proposed diff and Boss integration review.

## First work packages

### Atlas — `feature/engine`

- Owns: `src/core/`, `src/net/`, `src/types/`, Electron bootstrap after approval.
- Deliver: Vite + TypeScript + Three bootstrap, event bus, game loop, input action map, state store contracts, WebSocket bridge abstraction, local save interface.
- Do not implement gameplay, world meshes or UI screens.

### Panko — `feature/world`

- Owns: `src/world/` and visual shader/material helpers beneath it.
- Deliver: procedural ground, tiled fields, roads, farm structures, vegetation instancing, day lighting and particle-ready effects hooks.
- Depend only on imports declared in `ARCHITECTURE.md`.

### Miso — `feature/gameplay`

- Owns: `src/machines/`, `src/gameplay/`.
- Deliver: real field-work finite state machine, vehicle/task model, basic autonomy route follower and deterministic simulation tests local to this module.
- Emit contract events; never manipulate Three.js scene objects directly.

### Clover — `feature/ui`

- Owns: `src/ui/`, `src/styles/`.
- Deliver: accessible responsive HUD, LIVE board, viewer profile list, machine/field panels, settings shell and loading/error states.
- Use the core state selector API; no direct game-module imports.

### Bramble — `feature/testing`

- Owns: `tests/`, `docs/`, release documentation.
- Deliver: Vitest smoke suite, build verification script, release checklist, known-issues workflow.
- Starts after the initial repository skeleton is present.

## Delivery status (2026-11-24)

All five first work packages were delivered on their feature branches, reviewed and merged into `develop` without conflicts. The integration gap between factory-style module exports and Atlas' `register()` discovery was closed by the Boss in `src/integration/`; see `INTEGRATION_LOG.md` and `DECISIONS.md`.

