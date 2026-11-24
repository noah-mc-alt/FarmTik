/**
 * Boss-owned composition glue. Atlas owns the engine contracts, Panko/Miso/Clover
 * own their pure factory modules; this file is the only place where they meet.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type {
  ExpansionSnapshot,
  FieldStage,
  FieldStageChangedPayload,
  GameCommand,
  MachineStatusChangedPayload,
  TikTokInboundEvent,
  Vec3,
} from '../types';
import type { FarmTikApp, FarmTikContext } from '../core/app';
import { createExpansionSystem } from '../core/expansion';
import {
  createSimulation,
  DEFAULT_ECONOMY,
  type FieldSeed,
  type Simulation,
} from '../gameplay';
import { createUI, type GameUI } from '../ui';
import { createWorld, type WorldEffectKind, type WorldHandle } from '../world';
import { DEFAULT_YARD_PLAN } from '../world/types';
import { createMachineView } from './machineView';
import { loadFarmModels, type FarmModelName } from './blenderModels';
import { maisEventFromChat, maisEventOnReady } from './maisEvent';
import { modelForJoin } from './machineModels';
import { createVideoLook } from './videoLook';
import { createStreamOverlay } from './streamOverlay';

/** Field grid aligned with the pale gravel lanes of the reference video. */
const VIDEO_FIELDS: FieldSeed[] = [
  { id: 'field-a', name: 'Nord-Weizen', crop: 'wheat', bounds: { x: 6, z: 14, width: 40, depth: 30 }, stage: 'ready', progress: 0.9 },
  { id: 'field-b', name: 'Ost-Mais', crop: 'corn', bounds: { x: 56, z: 14, width: 40, depth: 30 }, stage: 'idle' },
  { id: 'field-c', name: 'Süd-Weizen', crop: 'wheat', bounds: { x: 6, z: 54, width: 40, depth: 30 }, stage: 'growing', progress: 0.5 },
  { id: 'field-d', name: 'Süd-Gras', crop: 'grass', bounds: { x: 56, z: 54, width: 40, depth: 30 }, stage: 'idle' },
];

const YARD_CENTER: Vec3 = {
  x: (DEFAULT_YARD_PLAN.bounds.minX + DEFAULT_YARD_PLAN.bounds.maxX) / 2,
  y: 0,
  z: (DEFAULT_YARD_PLAN.bounds.minZ + DEFAULT_YARD_PLAN.bounds.maxZ) / 2,
};

function jobForStage(stage: FieldStage): 'cultivate' | 'seed' | 'harvest' | null {
  if (stage === 'ready') return 'harvest';
  if (stage === 'idle' || stage === 'harvested') return 'cultivate';
  if (stage === 'cultivated') return 'seed';
  return null;
}



function toConnectionStatus(state: string): 'disconnected' | 'degraded' | 'connected' {
  if (state === 'connected') return 'connected';
  if (state === 'disconnected') return 'disconnected';
  return 'degraded';
}

/** Register every delivered work package with the engine before app.start(). */
export function registerModules(app: FarmTikApp): void {
  const bus = app.context.bus;
  const expansion = createExpansionSystem(bus);
  const models = loadFarmModels(undefined, (reason) => {
    bus.emit('core.error', { source: 'blenderModels', message: reason });
  });
  let world: WorldHandle | null = null;
  let simulation: Simulation | null = null;
  let ui: GameUI | null = null;
  /** Viewer name currently driving each machine; shown as a projected world label. */
  const machineNames = new Map<string, string>();
  /** Per-machine visual override; corn harvest gets the Blender Häcksler. */
  const machineModels = new Map<string, FarmModelName>();

  function expansionFieldSeeds(): FieldSeed[] {
    return expansion.getSnapshot().fields.map((field) => ({
      id: field.id,
      name: field.name,
      crop: field.crop,
      bounds: { ...field.bounds },
    }));
  }

  function syncFieldsIntoSimulation(): void {
    const sim = simulation;
    if (!sim) return;
    const known = new Set(sim.getSnapshot().fields.map((field) => field.id));
    let changed = false;
    for (const seed of expansionFieldSeeds()) {
      if (known.has(seed.id)) continue;
      sim.addField(seed);
      known.add(seed.id);
      changed = true;
    }
    if (changed) app.context.store.replace(sim.getSnapshot());
  }

  app.registerWorld({
    id: 'farmtik-world',
    init(ctx: FarmTikContext) {
      const viewport = ctx.viewport;
      const width = Math.max(1, viewport.clientWidth);
      const height = Math.max(1, viewport.clientHeight);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x9ec4d8);
      const viewHeight = 112;
      const camera = new THREE.OrthographicCamera(
        (-viewHeight * width) / height / 2,
        (viewHeight * width) / height / 2,
        viewHeight / 2,
        -viewHeight / 2,
        0.5,
        900
      );
      camera.position.set(40, 120, 72);
      camera.lookAt(30, 0, 10);

      const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      viewport.appendChild(renderer.domElement);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.target.set(30, 0, 10);
      controls.minZoom = 0.5;
      controls.maxZoom = 3.2;
      controls.maxPolarAngle = Math.PI * 0.42;
      controls.update();

      world = createWorld(scene, {
        dayCycleSeconds: 0,
        initialTimeOfDay: 10,
        shadows: true,
        shadowMapSize: 2048,
        onReady: () => ctx.bus.emit('world.ready', { sceneReady: true }),
      });
      const machines = createMachineView(scene, models, (id) => machineModels.get(id));
      const videoLook = createVideoLook(scene, world.root, (x, z) => world?.getGroundHeight(x, z) ?? 0, models);
      const streamOverlay = createStreamOverlay(ctx.uiRoot);

      // Expansion objects are idempotent: every snapshot re-adds only what exists.
      const applyExpansion = (snapshot: ExpansionSnapshot) => {
        if (!world) return;
        for (const field of snapshot.fields) world.addExpansionField(field);
        for (const silo of snapshot.silos) world.addExpansionSilo(silo);
      };
      applyExpansion(expansion.getSnapshot());
      const offExpansionWorld = expansion.subscribe(applyExpansion);

      const focusOn = (position: Vec3) => {
        const dx = position.x - controls.target.x;
        const dz = position.z - controls.target.z;
        controls.target.set(position.x, 0, position.z);
        camera.position.x += dx;
        camera.position.z += dz;
        controls.update();
      };

      const offCreated = ctx.bus.on('expansion.created', (payload) => {
        const snapshot = expansion.getSnapshot();
        let at: Vec3 | undefined;
        if (payload.kind === 'field') {
          const field = snapshot.fields.find((entry) => entry.id === payload.id);
          if (field) {
            at = {
              x: field.bounds.x + field.bounds.width / 2,
              y: 0,
              z: field.bounds.z + field.bounds.depth / 2,
            };
          }
        } else if (payload.kind === 'silo') {
          const silo = snapshot.silos.find((entry) => entry.id === payload.id);
          if (silo) at = { ...silo.position, y: 0 };
        } else {
          at = { ...YARD_CENTER };
        }
        if (!at) return;
        world?.playConstruction(payload.kind, at);
        focusOn(at);
      });

      const offEffects = ctx.bus.on('world.effectRequested', (payload) => {
        const request = payload as { kind: WorldEffectKind; at?: Vec3 };
        world?.spawnEffect(request.kind, request.at);
      });

      const offMais = ctx.bus.on('mais.event', (payload) => {
        streamOverlay.pushMaisEvent(payload);
        const field = ctx.store.getSnapshot().fields.find((entry) => entry.id === payload.fieldId);
        if (field) {
          world?.spawnEffect('confetti', {
            x: field.bounds.x + field.bounds.width / 2,
            y: 1.5,
            z: field.bounds.z + field.bounds.depth / 2,
          });
        }
      });

      let lastFrameMs = 0;
      this.render = (_alpha: number, frameMs: number) => {
        const dt = lastFrameMs === 0 ? 1 / 60 : Math.min(frameMs, 100) / 1000;
        lastFrameMs = frameMs;
        controls.update();
        const snapshot = ctx.store.getSnapshot();
        world?.update(snapshot, dt);
        videoLook.update(snapshot, dt);
        machines.update(snapshot, (x, z) => world?.getGroundHeight(x, z) ?? 0, dt);
        streamOverlay.update(snapshot, videoLook.markers(snapshot, machineNames), camera, viewport);
        renderer.render(scene, camera);
      };
      this.resize = (w: number, h: number) => {
        const safeW = Math.max(1, w);
        const safeH = Math.max(1, h);
        camera.left = (-viewHeight * safeW) / safeH / 2;
        camera.right = (viewHeight * safeW) / safeH / 2;
        camera.top = viewHeight / 2;
        camera.bottom = -viewHeight / 2;
        camera.updateProjectionMatrix();
        renderer.setSize(safeW, safeH);
      };
      this.dispose = () => {
        offMais();
        offEffects();
        offCreated();
        offExpansionWorld();
        streamOverlay.dispose();
        videoLook.dispose();
        machines.dispose();
        world?.dispose();
        world = null;
        controls.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    },
  });

  app.registerGameplay({
    id: 'farmtik-gameplay',
    init(ctx: FarmTikContext) {
      const persisted = ctx.store.getSnapshot();
      const fields: FieldSeed[] = persisted.fields.length > 0
        ? persisted.fields.map((field) => ({ ...field, bounds: { ...field.bounds } }))
        : VIDEO_FIELDS.map((field) => ({ ...field, bounds: { ...field.bounds } }));
      for (const seed of expansionFieldSeeds()) {
        if (!fields.some((field) => field.id === seed.id)) fields.push(seed);
      }

      // Nothing drives on its own: tractors only appear when a viewer joins.
      const sim = createSimulation({
        tickMs: ctx.loop.stepMs,
        credits: persisted.credits,
        machine: { speedUnitsPerMs: 0.0075, lowFuelThreshold: 60 },
        fields,
        machines: [],
        autoPlan: false,
      });
      simulation = sim;

      const unregisterCommands = ctx.store.registerCommandHandler((command: GameCommand) => {
        sim.dispatch(command);
        if (command.type === 'viewer.effect') {
          ctx.bus.emit('world.effectRequested', { kind: command.effect });
        }
        return true;
      });

      // One GoalManager: every inbound event advances the real goals. A chat
      // "join" spawns a fresh, named tractor and sends it to work a field.
      const offViewerExpansion = ctx.bus.on('viewer.eventReceived', (event: TikTokInboundEvent) => {
        expansion.applyViewerEvent(event);
        if (event.kind !== 'chat' || !event.message) return;
        const mais = maisEventFromChat(event.message, sim.getSnapshot().fields);
        if (mais) ctx.bus.emit('mais.event', mais);
        if (!/(^|\W)join(\W|$)/i.test(event.message)) return;

        const snapshot = sim.getSnapshot();
        const busy = new Set(
          snapshot.machines.map((machine) => machine.assignedFieldId).filter((id): id is string => Boolean(id))
        );
        const field = snapshot.fields.find((entry) => jobForStage(entry.stage) && !busy.has(entry.id))
          ?? snapshot.fields.find((entry) => jobForStage(entry.stage));
        const job = field ? jobForStage(field.stage) : null;
        if (!field || !job) return;

        const slug = event.viewerId.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'gast';
        const base = `viewer-${slug}`;
        let id = base;
        let suffix = 2;
        while (snapshot.machines.some((machine) => machine.id === id)) id = `${base}-${suffix++}`;
        const name = event.displayName || event.viewerId;

        sim.addMachine({ id, kind: 'tractor', position: { ...YARD_CENTER } });
        machineNames.set(id, name);
        const joinModel = modelForJoin(field.crop, job);
        if (joinModel !== 'Tractor') machineModels.set(id, joinModel);
        else machineModels.delete(id);
        ui?.setMachineName(id, name);
        sim.dispatch({ type: 'machine.assign', machineId: id, fieldId: field.id, job });
        ctx.store.replace(sim.getSnapshot());
        ctx.bus.emit('viewer.joined', {
          viewerId: event.viewerId,
          displayName: name,
          machineId: id,
          fieldId: field.id,
          job,
        });
        ctx.bus.emit('world.effectRequested', {
          kind: 'confetti',
          at: {
            x: field.bounds.x + field.bounds.width / 2,
            y: 1,
            z: field.bounds.z + field.bounds.depth / 2,
          },
        });
        ui?.pushNotice(
          `${name} ist jetzt auf dem Hof`,
          `${field.name} · ${job === 'harvest' ? 'Ernte' : job === 'seed' ? 'Saat' : 'Bodenbearbeitung'}`
        );
      });

      // Restore + newly created fields go straight into the running simulation.
      syncFieldsIntoSimulation();
      const offExpansionGameplay = expansion.subscribe(() => syncFieldsIntoSimulation());

      // Goal rewards are real credits, paid exactly once per completed goal.
      const offGoalReward = ctx.bus.on('goal.completed', (payload) => {
        sim.addCredits(payload.rewardCredits);
        ctx.store.replace(sim.getSnapshot());
      });
      const maisAwarded = new Set<string>();

      this.step = (dtMs: number) => {
        const beforeFields = new Map(ctx.store.getSnapshot().fields.map((field) => [field.id, field]));
        const result = sim.tick(dtMs);
        ctx.store.replace(result.snapshot);
        for (const event of result.events) {
          if (event.type === 'field.stageChanged') {
            const payload = event.payload as FieldStageChangedPayload;
            ctx.bus.emit('field.stageChanged', payload);
            if (payload.to === 'ready') {
              const field = result.snapshot.fields.find((entry) => entry.id === payload.fieldId);
              const mais = field ? maisEventOnReady(beforeFields.get(payload.fieldId), field) : null;
              if (mais) {
                ctx.bus.emit('mais.event', mais);
                if (mais.bonusCredits > 0 && !maisAwarded.has(mais.fieldId)) {
                  maisAwarded.add(mais.fieldId);
                  sim.addCredits(mais.bonusCredits);
                  ctx.store.replace(sim.getSnapshot());
                }
              }
            } else {
              maisAwarded.delete(payload.fieldId);
            }
            if (payload.to === 'harvested') {
              const field = result.snapshot.fields.find((entry) => entry.id === payload.fieldId);
              if (field) {
                expansion.applyHarvest(field, DEFAULT_ECONOMY.cropYield[field.crop]);
              }
            }
          } else if (event.type === 'machine.statusChanged') {
            ctx.bus.emit('machine.statusChanged', event.payload as MachineStatusChangedPayload);
          }
        }
      };
      this.dispose = () => {
        offGoalReward();
        offExpansionGameplay();
        offViewerExpansion();
        machineModels.clear();
        unregisterCommands();
      };
    },
  });

  app.registerUI({
    id: 'farmtik-ui',
    init(ctx: FarmTikContext) {
      const view = createUI(ctx.uiRoot, ctx.store);
      ui = view;
      const applyExpansionUI = (snapshot: ExpansionSnapshot) => view.updateExpansion(snapshot);
      applyExpansionUI(expansion.getSnapshot());
      const offExpansionUI = expansion.subscribe(applyExpansionUI);
      const offGoalNotice = ctx.bus.on('goal.completed', (payload) => {
        view.pushGoalEvent({ label: payload.label, expansion: payload.expansion });
      });
      const offViewer = ctx.bus.on('viewer.eventReceived', (event) => view.pushViewerEvent(event));
      const offStatus = ctx.bridge.onStatusChange((status) => {
        view.setConnectionStatus(toConnectionStatus(status.state));
      });
      view.setConnectionStatus(toConnectionStatus(ctx.bridge.status.state));
      this.dispose = () => {
        offGoalNotice();
        offExpansionUI();
        offViewer();
        offStatus();
        view.dispose();
        if (ui === view) ui = null;
      };
    },
  });
}
