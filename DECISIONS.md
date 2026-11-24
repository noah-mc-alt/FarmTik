# FarmTik – Decision Log

| Date | Decision | Why | Owner |
|---|---|---|---|
| 2026-11-24 | Start with a browser-first Vite/Three.js vertical slice; package in Electron after baseline | Faster feedback and a clean renderer/main boundary | Der Boss |
| 2026-11-24 | Procedural Three.js visuals only | Meets product and licensing constraints | Der Boss |
| 2026-11-24 | Typed snapshots, commands and domain events are the module boundary | Prevents UI/world/gameplay coupling and supports saves/tests | Der Boss |
| 2026-11-24 | GitHub repository is private | Protects early development and avoids accidental release | Der Boss |
| 2026-11-24 | Modules are registered explicitly before `app.start()` instead of glob-based `register()` discovery | The delivered modules expose factories; auto-discovery produced an empty scene | Der Boss |
| 2026-11-24 | Boss-owned `src/integration/` holds the only cross-module wiring and machine meshes | Keeps Atlas/Panko/Miso/Clover module boundaries and file ownership intact | Der Boss |
| 2026-11-24 | UI shell is transparent over the 3D canvas on desktop | The product is a game with a world, not a flat dashboard | Der Boss |
| 2026-11-24 | Reference-video look is reproduced with runtime canvas textures and procedural props, never copied image files | Project rule forbids external textures and third-party models | Der Boss |
| 2026-11-24 | Reference stream overlay is mirroring only real data; webcam and TikTok stay honest placeholders | No fake live connection or invented viewer data | Der Boss |

