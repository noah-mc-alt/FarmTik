/**
 * Boss-owned composition glue. Atlas owns the engine contracts, Panko/Miso/Clover
 * own their pure factory modules; this file is the only place where they meet.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type {
  FieldStageChangedPayload,
  GameCommand,
  MachineStatusChangedPayload,
  Vec3,
} from '../types';
import type { FarmTikApp, FarmTikContext } from '../core/app';
import { createSimulation, type FieldSeed } from '../gameplay';
import { createUI } from '../ui';
import { createWorld, type WorldEffectKind, type WorldHandle } from '../world';
import { createMachineView } from './machineView';
import { createVideoLook } from './videoLook';
import { createStreamOverlay } from './streamOverlay';

/** Field grid aligned with the pale gravel lanes of the reference video. */
const VIDEO_FIELDS: FieldSeed[] = [
  { id: 'field-a', name: 'Nord-Weizen', crop: 'wheat', bounds: { x: 8, z: 12, width: 18, depth: 14 }, stage: 'ready', progress: 0.9 },
  { id: 'field-b', name: 'Ost-Mais', crop: 'corn', bounds: { x: 30, z: 12, width: 18, depth: 14 }, stage: 'idle' },
  { id: 'field-c', name: 'Süd-Weizen', crop: 'wheat', bounds: { x: 8, z: 30, width: 18, depth: 14 }, stage: 'growing', progress: 0.5 },
  { id: 'field-d', name: 'Süd-Gras', crop: 'grass', bounds: { x: 30, z: 30, width: 18, depth: 14 }, stage: 'idle' },
  { id: 'field-e', name: 'West-Weizen', crop: 'wheat', bounds: { x: 8, z: 50, width: 18, depth: 14 }, stage: 'ready', progress: 0.8 },
  { id: 'field-f', name: 'West-Mais', crop: 'corn', bounds: { x: 30, z: 50, width: 18, depth: 14 }, stage: 'idle' },
];

function toConnectionStatus(state: string): 'disconnected' | 'degraded' | 'connected' {
  if (state === 'connected') return 'connected';
  if (state === 'disconnected') return 'disconnected';
  return 'degraded';
}

/** Register every delivered work package with the engine before app.start(). */
export function registerModules(app: FarmTikApp): void {
  let world: WorldHandle | null = null;

  app.registerWorld({
    id: 'farmtik-world',
    init(ctx: FarmTikContext) {
      const viewport = ctx.viewport;
      const width = Math.max(1, viewport.clientWidth);
      const height = Math.max(1, viewport.clientHeight);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x9ec4d8);
      const viewHeight = 100;
      const camera = new THREE.OrthographicCamera(
        (-viewHeight * width) / height / 2,
        (viewHeight * width) / height / 2,
        viewHeight / 2,
        -viewHeight / 2,
        0.5,
        900
      );
      camera.position.set(44, 112, 70);
      camera.lookAt(12, 0, 14);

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
      controls.target.set(12, 0, 14);
      controls.minZoom = 0.5;
      controls.maxZoom = 3.2;
      controls.maxPolarAngle = Math.PI * 0.42;
      controls.update();

      world = createWorld(scene, {
        dayCycleSeconds: 240,
        initialTimeOfDay: 10,
        shadows: true,
        shadowMapSize: 2048,
        onReady: () => ctx.bus.emit('world.ready', { sceneReady: true }),
      });
      const machines = createMachineView(scene);
      const videoLook = createVideoLook(scene, world.root, (x, z) => world?.getGroundHeight(x, z) ?? 0);
      const streamOverlay = createStreamOverlay(ctx.uiRoot);

      const offEffects = ctx.bus.on('world.effectRequested', (payload) => {
        const request = payload as { kind: WorldEffectKind; at?: Vec3 };
        world?.spawnEffect(request.kind, request.at);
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
        streamOverlay.update(snapshot, videoLook.markers(snapshot), camera, viewport);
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
        offEffects();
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
      const simulation = createSimulation({
        tickMs: ctx.loop.stepMs,
        credits: persisted.credits,
        ...(persisted.fields.length > 0 ? { fields: persisted.fields } : { fields: VIDEO_FIELDS }),
        ...(persisted.machines.length > 0 ? { machines: persisted.machines } : {}),
      });

      const unregisterCommands = ctx.store.registerCommandHandler((command: GameCommand) => {
        simulation.dispatch(command);
        if (command.type === 'viewer.effect') {
          ctx.bus.emit('world.effectRequested', { kind: command.effect });
        }
        return true;
      });

      this.step = (dtMs: number) => {
        const result = simulation.tick(dtMs);
        ctx.store.replace(result.snapshot);
        for (const event of result.events) {
          if (event.type === 'field.stageChanged') {
            ctx.bus.emit('field.stageChanged', event.payload as FieldStageChangedPayload);
          } else if (event.type === 'machine.statusChanged') {
            ctx.bus.emit('machine.statusChanged', event.payload as MachineStatusChangedPayload);
          }
        }
      };
      this.dispose = () => {
        unregisterCommands();
      };
    },
  });

  app.registerUI({
    id: 'farmtik-ui',
    init(ctx: FarmTikContext) {
      const ui = createUI(ctx.uiRoot, ctx.store);
      const offViewer = ctx.bus.on('viewer.eventReceived', (event) => ui.pushViewerEvent(event));
      const offStatus = ctx.bridge.onStatusChange((status) => {
        ui.setConnectionStatus(toConnectionStatus(status.state));
      });
      ui.setConnectionStatus(toConnectionStatus(ctx.bridge.status.state));
      this.dispose = () => {
        offViewer();
        offStatus();
        ui.dispose();
      };
    },
  });
}
