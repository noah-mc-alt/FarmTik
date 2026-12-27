# FarmTik

**An autonomous miniature farming world built with Three.js, TypeScript and Electron.**

FarmTik is an early-stage farming simulation prototype for the browser and desktop. It combines a procedural miniature farm, autonomous agricultural machinery and an integration layer designed for community-driven events.

> **Project status:** Early development / vertical-slice foundation. The core experience is being built and tested; some integrations are not connected yet. See [PROJECT_STATUS.md](PROJECT_STATUS.md) for the current implementation status and known limitations.

<!-- Add screenshots or a short demo here when they are ready.
Suggested:
![FarmTik world preview](docs/images/farmtik-world.png)
-->

## What FarmTik is aiming to do

- **A living miniature farm** — a compact 3D world rendered with Three.js.
- **Autonomous farm machinery** — vehicles can be assigned field-work tasks and progress through work stages.
- **A simulation you can interact with** — manage fields, machines and the running game through the in-game interface.
- **Community-driven live events** — a planned TikTok LIVE bridge for translating viewer activity into in-game events.
- **Browser and desktop builds** — develop in the browser and package the application for Windows with Electron.

## Current development status

FarmTik is under active development. The current milestone focuses on bringing the world, simulation, machinery and interface together into a working vertical slice.

| Area | Current status |
| --- | --- |
| Three.js farm world | Implemented foundation |
| Fields and farming stages | Implemented foundation |
| Autonomous machinery | Implemented foundation |
| In-game interface | Implemented foundation |
| Local save/load | Initial implementation |
| Browser build | Build workflow available |
| Windows desktop build | Electron packaging workflow available |
| TikTok LIVE connection | Requires a configured WebSocket endpoint; disconnected until configured |

This is a work in progress, not a finished game. Features and interfaces may change as development continues.

## Tech stack

- [TypeScript](https://www.typescriptlang.org/)
- [Three.js](https://threejs.org/)
- [Vite](https://vite.dev/)
- [Electron](https://www.electronjs.org/)
- [Vitest](https://vitest.dev/)

## Getting started

### Requirements

- Node.js (Node 20 or newer recommended)
- npm

### Install dependencies

```bash
npm install
```

### Run the browser development server

```bash
npm run dev
```

### Build the browser version

```bash
npm run build
```

### Run tests

```bash
npm test
```

### Build the Windows desktop application

```bash
npm run electron:build
```

The desktop build is generated in the `release/` directory.

## Project documentation

- [Project status](PROJECT_STATUS.md) — milestone, implemented work, verification notes and known risks.
- [Architecture](ARCHITECTURE.md) — module boundaries, public contracts and integration events.

## Roadmap

The roadmap will evolve as the prototype is tested and refined.

- [x] Establish the browser and Electron project foundation.
- [x] Connect the initial world, gameplay systems and interface.
- [x] Add an initial field-work and autonomous machinery loop.
- [ ] Add screenshots and a short gameplay demonstration.
- [ ] Improve machine navigation, traffic behaviour and job progress reporting.
- [ ] Configure and test a real TikTok LIVE WebSocket connection.
- [ ] Continue performance testing on a range of hardware.
- [ ] Prepare tagged public releases as the project stabilises.

## Contributing

FarmTik is currently maintained by its creator. Feedback, bug reports and focused suggestions are welcome.

- Check the [open issues](../../issues) before reporting a duplicate.
- When reporting a bug, include steps to reproduce it, expected behaviour and actual behaviour.
- For feature suggestions, explain the use case and how it would improve the simulation.

Pull requests may be opened for discussion. Please keep changes focused and describe how they were tested.

## License

No license has been selected for this repository yet. Until a license is added, the project should not be assumed to grant permission to reuse, modify or redistribute its code.

---

*FarmTik is an independent project. Any third-party platform names and services mentioned here are used only to describe planned integrations.*
