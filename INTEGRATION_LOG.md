# FarmTik – Integration Log

| Date | Change | Verification | Result |
|---|---|---|---|
| 2026-11-24 | Empty local workspace audited; private `noah-mc-alt/FarmTik` remote created | GitHub repository query | pass |
| 2026-11-24 | M0 contracts and team ownership recorded | documentation review | pass |
| 2026-11-24 | Five feature branches merged into `develop` (engine, world, gameplay, UI, testing) | `git merge --no-ff`, no conflicts; five merge commits | pass |
| 2026-11-24 | First integrated check: type-check, 62 tests, production build | `npx tsc --noEmit`, `npm test`, `npm run build` | pass |
| 2026-11-24 | Browser boot showed empty scene: delivered modules export factories, not Atlas' expected `register()` | DOM inspection: no canvas, no `.ft-ui`, no registered modules | defect found |
| 2026-11-24 | Explicit composition root added (`src/integration/registerModules.ts`); removed dead auto-discovery | canvas 1280x720, `.ft-ui` present, simulation ticking | pass |
| 2026-11-24 | Procedural machine meshes added (`src/integration/machineView.ts`) so simulation state is visible in the world | scene graph and screenshot: vehicles visible and moving | pass |
| 2026-11-24 | Opaque dashboard background made transparent and side columns narrowed (`src/integration/overlay.css`) | screenshot: 3D world visible, panels readable | pass |
| 2026-11-24 | End-to-end interaction test: field job button, pause/resume, error and unhandled-command listeners | command reached simulation, loop froze/resumed, 0 errors, 0 unhandled | pass |
| 2026-11-24 | Final integrated verification incl. Bramble's build validator | tsc 0, 62 tests green, validator `OK`, dev server HTTP 200 | pass |
| 2026-11-24 | Reference video analysed (62 s, 576x1024): steep top-down farm grid, lime/gold fields, pale lanes, red-roof buildings, silo, windmill, cow barn, stream overlay | frame-by-frame extraction and review | pass |
| 2026-11-24 | Procedural canvas textures and video-matched scene props added; camera switched to orthographic top-down | browser screenshot: grid, lanes, buildings, cows, labels and banners visible | pass |
| 2026-11-24 | Re-verified after video look and rebuilt Windows installer | tsc 0, 62 tests green, validator `OK`, electron build exit 0 | pass |
| 2026-11-24 | Corrected scale: four 40x30 m fields in a 2x2 grid, wider lanes, camera reframed | browser screenshot and DOM: 4 fields, wide lanes, machines small relative to plots | pass |
| 2026-11-24 | Fixed real mouse input: buttons and selects now have pointer-events auto | browser click dispatched `machine.assign` to seeder-1 | pass |
| 2026-11-24 | Slowed machines to 0.0075 units/ms and added serpentine field work | browser sampling: ~7.5 units/s; working machine traverses field rows | pass |
