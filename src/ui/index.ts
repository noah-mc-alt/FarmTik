/**
 * FarmTik UI entry point.
 *
 * Mount with `createUI(root, store)`. The returned handle exposes `update(snapshot)`,
 * `updateExpansion(snapshot)`, `pushGoalEvent(event)` and `dispose()`, plus hooks
 * for bridge status, viewer events and loading/error states. The UI imports only
 * `src/types` and the DOM.
 */
import '../styles/ui.css';
import type {
  ExpansionKind,
  ExpansionSnapshot,
  GameCommand,
  GameSnapshot,
  GameStateStore,
  TikTokInboundEvent,
} from '../types';
import { el, icon } from './dom';
import type { ConnectionStatus, Job, ViewerEffect } from './model';
import { createHud } from './components/hud';
import { createLiveBoard } from './components/live';
import {
  createFieldsPanel,
  createMachinesPanel,
  createSilosPanel,
  createStatsPanel,
} from './components/panels';
import { createSettings } from './components/settings';
import { createOverlays } from './components/overlays';
import { createExpansionPanel } from './components/expansion';

export type { ConnectionStatus, ViewerEffect, ViewerProfile } from './model';

export interface GameUI {
  /** Apply a full snapshot to every panel. */
  update(snapshot: GameSnapshot): void;
  /** Render stage, goals, expansion fields and silos from the expansion system. */
  updateExpansion(snapshot: ExpansionSnapshot): void;
  /** Show a live notification when a goal has been completed. */
  pushGoalEvent(event: { label: string; expansion: ExpansionKind }): void;
  /** Show a short live notice with a title and detail line. */
  pushNotice(title: string, detail: string): void;
  /** Attach a viewer name to a machine in the machines panel. */
  setMachineName(machineId: string, name: string): void;
  /** Remove DOM nodes, listeners and the store subscription. */
  dispose(): void;
  /** Honest TikTok bridge state; defaults to 'disconnected'. */
  setConnectionStatus(status: ConnectionStatus): void;
  /** Feed one inbound TikTok event into the LIVE board. */
  pushViewerEvent(event: TikTokInboundEvent): void;
  /** Show or hide the loading overlay. */
  setLoading(loading: boolean): void;
  /** Show or clear the error overlay. */
  setError(message: string | null): void;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Static webcam placeholder — deliberately not a simulated video feed. */
function createWebcam(): HTMLElement {
  return el('section', {
    class: 'ft-card ft-webcam',
    attrs: { 'aria-labelledby': 'ft-webcam-title' },
  }, [
    el('div', { class: 'ft-card__head' }, [
      el('div', { class: 'ft-card__heading' }, [
        el('span', { class: 'ft-card__icon' }, [icon('camera')]),
        el('h2', {
          class: 'ft-card__title',
          text: 'Kamera',
          attrs: { id: 'ft-webcam-title' },
        }),
      ]),
      el('span', { class: 'ft-card__hint', text: 'Platzhalter' }),
    ]),
    el('div', { class: 'ft-webcam__frame' }, [
      el('div', { class: 'ft-webcam__grid' }),
      el('div', { class: 'ft-webcam__inner' }, [
        el('span', { class: 'ft-webcam__icon' }, [icon('camera')]),
        el('strong', { class: 'ft-webcam__title', text: 'Keine Kameraquelle verbunden' }),
        el('span', {
          class: 'ft-webcam__hint',
          text: 'Hier erscheint später das LIVE-Bild der Farm.',
        }),
      ]),
      el('span', { class: 'ft-webcam__standby' }, [
        el('span', { class: 'ft-webcam__dot' }),
        'STANDBY',
      ]),
    ]),
  ]);
}

export function createUI(root: HTMLElement, store: GameStateStore): GameUI {
  let disposed = false;
  let paused = false;
  let connection: ConnectionStatus = 'disconnected';

  const shell = el('div', { class: 'ft-ui ft-ui--compact' });
  root.appendChild(shell);

  let overlays: ReturnType<typeof createOverlays>;
  const machineNames = new Map<string, string>();
  let panelsVisible = false;

  function dispatch(command: GameCommand): void {
    try {
      store.dispatch(command);
    } catch (error) {
      overlays.setError(`Befehl konnte nicht gesendet werden: ${describe(error)}`);
    }
  }

  function setPaused(next: boolean): void {
    paused = next;
    hud.setPaused(paused);
    dispatch({ type: 'game.pause', paused });
    settings.update(live.getViewers(), paused, connection);
  }

  function togglePause(): void {
    setPaused(!paused);
  }

  function sendEffect(viewerId: string, effect: ViewerEffect): void {
    dispatch({ type: 'viewer.effect', viewerId, effect });
  }

  function assign(machineId: string, fieldId: string, job: Job): void {
    dispatch({ type: 'machine.assign', machineId, fieldId, job });
  }

  function togglePanels(): void {
    panelsVisible = !panelsVisible;
    shell.classList.toggle('ft-ui--compact', !panelsVisible);
    hud.setPanelsVisible(panelsVisible);
  }

  const hud = createHud(togglePause, () => settings.open(), togglePanels);
  const live = createLiveBoard(sendEffect);
  const fields = createFieldsPanel(assign);
  const machines = createMachinesPanel();
  const silos = createSilosPanel();
  const stats = createStatsPanel();
  const expansion = createExpansionPanel();
  const settings = createSettings(shell, setPaused, sendEffect);
  overlays = createOverlays();

  const layout = el('main', { class: 'ft-layout' }, [
    el('div', { class: 'ft-col ft-col--main' }, [createWebcam(), live.el]),
    el('div', { class: 'ft-col ft-col--side' }, [expansion.el, fields.el, silos.el, machines.el, stats.el]),
  ]);
  shell.append(hud.el, layout, settings.backdrop, settings.panel, overlays.el);

  function update(snapshot: GameSnapshot): void {
    if (disposed) return;
    hud.update(snapshot);
    fields.update(snapshot);
    machines.update(snapshot, machineNames);
    stats.update(snapshot);
    live.update(snapshot);
    settings.update(live.getViewers(), paused, connection);
    overlays.setLoading(false);
  }

  function updateExpansion(snapshot: ExpansionSnapshot): void {
    if (disposed) return;
    expansion.update(snapshot);
    fields.updateExpansion(snapshot.fields);
    silos.update(snapshot.silos);
  }

  function pushGoalEvent(event: { label: string; expansion: ExpansionKind }): void {
    if (disposed) return;
    expansion.notify(event.label, event.expansion);
  }

  function pushNotice(title: string, detail: string): void {
    if (disposed) return;
    expansion.showNotice(title, detail);
  }

  function setMachineName(machineId: string, name: string): void {
    if (disposed) return;
    machineNames.set(machineId, name);
    machines.update(store.getSnapshot(), machineNames);
  }

  function setConnectionStatus(status: ConnectionStatus): void {
    if (disposed) return;
    connection = status;
    hud.setConnection(status);
    live.setConnection(status);
    settings.update(live.getViewers(), paused, connection);
  }

  function pushViewerEvent(event: TikTokInboundEvent): void {
    if (disposed) return;
    if (connection === 'disconnected') setConnectionStatus('degraded');
    live.push(event);
    settings.update(live.getViewers(), paused, connection);
  }

  hud.setConnection(connection);
  live.setConnection(connection);
  settings.update(live.getViewers(), paused, connection);
  overlays.setLoading(true);

  let unsubscribe: (() => void) | undefined;
  try {
    unsubscribe = store.subscribe(update);
  } catch (error) {
    overlays.setLoading(false);
    overlays.setError(`Store-Abonnement fehlgeschlagen: ${describe(error)}`);
  }
  try {
    update(store.getSnapshot());
  } catch (error) {
    overlays.setLoading(false);
    overlays.setError(`Kein gültiger Spiel-Snapshot verfügbar: ${describe(error)}`);
  }

  return {
    update,
    updateExpansion,
    pushGoalEvent,
    pushNotice,
    setMachineName,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      machineNames.clear();
      try {
        unsubscribe?.();
      } catch {
        // A failing unsubscribe must not block teardown.
      }
      settings.dispose();
      expansion.dispose();
      shell.remove();
    },
    setConnectionStatus,
    pushViewerEvent,
    setLoading(loading: boolean): void {
      if (!disposed) overlays.setLoading(loading);
    },
    setError(message: string | null): void {
      if (!disposed) overlays.setError(message);
    },
  };
}
