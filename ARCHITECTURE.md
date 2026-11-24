# FarmTik – Architecture Contract

## Technology baseline

- TypeScript, Vite, Three.js and Electron.
- `src/core` is dependency-light and may not import `src/world`, `src/machines` or `src/ui`.
- `src/world`, `src/machines` and `src/ui` depend only on public `src/core` and `src/types` contracts.
- Browser game is authoritative for the local simulation. Network input is translated into typed commands; it never mutates scene objects directly.

## Directory contract

```text
src/
  core/       loop, events, input, state, persistence, app composition
  types/      stable public contracts only
  net/        TikTok bridge and transport adapters
  world/      procedural terrain, props, lighting, effects
  machines/   vehicle implementations and steering adapters
  gameplay/   fields, jobs, economy and autonomous planning
  ui/         DOM/HUD/dashboard components
  styles/     global UI styles
```

## Public type contract (initial)

```ts
export type FieldStage =
  | 'idle' | 'cultivated' | 'seeded' | 'growing' | 'ready' | 'harvested';

export type MachineKind = 'tractor' | 'seeder' | 'harvester' | 'trailer' | 'yardRobot';
export type MachineStatus = 'idle' | 'routing' | 'working' | 'blocked' | 'refueling' | 'offline';

export interface Vec3 { x: number; y: number; z: number }
export interface FieldSnapshot {
  id: string; name: string; stage: FieldStage; progress: number;
  crop: 'wheat' | 'corn' | 'grass'; bounds: { x: number; z: number; width: number; depth: number };
}
export interface MachineSnapshot {
  id: string; kind: MachineKind; status: MachineStatus; position: Vec3;
  fuel: number; assignedFieldId?: string; activeJobId?: string;
}
export interface GameSnapshot {
  version: 1; simulatedAtMs: number; fields: FieldSnapshot[];
  machines: MachineSnapshot[]; credits: number;
}
export type GameCommand =
  | { type: 'machine.assign'; machineId: string; fieldId: string; job: 'cultivate' | 'seed' | 'harvest' }
  | { type: 'viewer.effect'; viewerId: string; effect: 'boost' | 'delivery' | 'confetti' }
  | { type: 'game.pause'; paused: boolean };
export interface DomainEvent<T = unknown> { type: string; atMs: number; payload: T }
export interface TikTokInboundEvent { kind: 'chat' | 'gift' | 'follow' | 'like'; viewerId: string; displayName: string; value?: number; }
```

## Event contract

| Emitter | Event | Payload | Consumer |
|---|---|---|---|
| `gameplay` | `field.stageChanged` | `{ fieldId, from, to }` | world, UI, persistence |
| `gameplay` | `machine.statusChanged` | `{ machineId, status }` | world, UI |
| `net` | `viewer.eventReceived` | `TikTokInboundEvent` | gameplay, UI |
| `core` | `game.snapshotChanged` | `GameSnapshot` | UI, persistence |
| `world` | `world.ready` | `{ sceneReady: true }` | core |

## Integration boundaries

- **Miso → Panko:** machines publish snapshots and semantic events; Panko maps them to visual entities.
- **Atlas → all:** owns update cadence, state store, EventBus, input, persistence and network adapter interfaces.
- **Clover → all:** reads `GameSnapshot` plus public events; UI dispatches `GameCommand` only.
- **TikTok:** production bridge remains disconnected unless configured. The UI must label disconnected/degraded states truthfully.

## Dynamic expansion contract (M1)

- One `ExpansionSystemApi` implementation in `src/core/expansion.ts` owns TikTok goals, expansion state, stage progression and silo storage. There is no second GoalManager.
- Goal definitions are configurable milestones; finishing a goal emits `goal.completed`, creates exactly one expansion of its declared kind, emits `expansion.created`, and records the goal id so a repeated event cannot pay out twice.
- New fields enter gameplay through `Simulation.addField(seed)` and appear in `GameSnapshot.fields`; the world visualises them from the snapshot and exposes build animations. New silos live in `ExpansionSnapshot.silos` and accept harvest deliveries through `applyHarvest`.
- Expansion state is persisted with schema version 1 under its own key and restored on boot without duplicating objects.
- UI reads `ExpansionSnapshot` via `updateExpansion(snapshot)` and shows goal progress, stage and live completion notices.

## Performance budget

- 60 FPS target on a mid-range discrete GPU at 1080p.
- Instanced vegetation/props; no one-mesh-per-plant strategy.
- Simulation update fixed-step 20 Hz; render update requestAnimationFrame.
- Save snapshots must be JSON serializable and schema-versioned.

