# FarmTik — Project Status

**Milestone:** Early vertical-slice development  
**Project stage:** Prototype / actively being built

This file is the public-facing status overview. It describes the current direction and known limitations; it is not a guarantee that every feature is production-ready.

## Goal

Build a browser and desktop farming simulation in which a procedural miniature farm, autonomous agricultural machinery and a live community-event bridge work together.

## Implemented foundation

The project currently contains the foundations for:

- A Three.js miniature farm world and rendering loop.
- Field data and farming-stage progression.
- Machine state and autonomous field-work task logic.
- A user interface for interacting with the simulation.
- Local game-state persistence.
- Browser development/build workflow with Vite.
- Windows desktop packaging through Electron.

The project is still being developed. Individual systems may be incomplete, subject to change or not yet fully integrated in every runtime environment.

## Verification notes

The repository's previous development notes recorded the following checks on **2026-11-24**:

- TypeScript check completed without reported errors.
- Vitest reported 62 passing tests and 4 todo tests across 8 files.
- Browser production build completed.
- A manual browser check recorded the world rendering, simulation updates, UI interaction and pause/resume behaviour.

These are historical verification notes, not a claim that the current latest commit has been re-tested. Run the commands below against the current checkout before relying on them.

```bash
npx tsc --noEmit
npm test
npm run build
```

## Known limitations and open work

1. **TikTok LIVE:** The bridge requires a real WebSocket endpoint/configuration. It should be treated as disconnected until one is supplied and verified.
2. **Machine navigation:** Traffic behaviour is currently basic and does not provide full pathfinding or collision physics.
3. **Job progress:** The public game snapshot does not yet expose detailed per-job progress; some UI progress is based on field stages.
4. **Performance:** The 60 FPS target has not been validated across a representative range of real hardware.
5. **Release readiness:** The prototype needs further testing, documentation and a public demo before it should be considered a stable release.

## Next priorities

- Add current screenshots and a short gameplay capture.
- Improve autonomous machine navigation and traffic behaviour.
- Expose more accurate job progress to the interface.
- Configure and test the TikTok LIVE bridge against a real endpoint.
- Measure performance on different hardware.
- Publish versioned releases with clear testing notes.

## Development commands

```bash
npm run dev
npm test
npm run build
npm run electron:build
```

See [README.md](README.md) for setup instructions and [ARCHITECTURE.md](ARCHITECTURE.md) for the module and integration contracts.
