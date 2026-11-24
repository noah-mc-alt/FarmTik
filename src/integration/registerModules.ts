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
import { createSimulation } from '../gameplay';
import { createUI } from '../ui';
import { createWorld, type WorldEffectKind, type WorldHandle } from '../world';
import { createMachineView } from './machineView';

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
      const camera = new THREE.PerspectiveCamera(50, width / height, 0.5, 700);
      camera.position.set(72, 54, 82);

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
      controls.target.set(8, 0, 10);
      controls.minDistance = 18;
      controls.maxDistance = 260;
      controls.maxPolarAngle = Math.PI * 0.49;
      controls.update();

      world = createWorld(scene, {
        dayCycleSeconds: 240,
        initialTimeOfDay: 10,
        shadows: true,
        shadowMapSize: 2048,
        onReady: () => ctx.bus.emit('world.ready', { sceneReady: true }),
      });
      const machines = createMachineView(scene);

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
        machines.update(snapshot, (x, z) => world?.getGroundHeight(x, z) ?? 0, dt);
        renderer.render(scene, camera);
      };
      this.resize = (w: number, h: number) => {
        const safeW = Math.max(1, w);
        const safeH = Math.max(1, h);
        camera.aspect = safeW / safeH;
        camera.updateProjectionMatrix();
        renderer.setSize(safeW, safeH);
      };
      this.dispose = () => {
        offEffects();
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
        ...(persisted.fields.length > 0 ? { fields: persisted.fields } : {}),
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
