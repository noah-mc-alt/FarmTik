/** Stream-style overlay and world labels, modelled on the reference video. */
import * as THREE from 'three';
import type { GameSnapshot } from '../types';
import type { MaisEvent } from './maisEvent';
import type { WorldMarker } from './videoLook';

export interface StreamOverlay {
  update(snapshot: GameSnapshot, markers: WorldMarker[], camera: THREE.Camera, viewport: HTMLElement): void;
  pushMaisEvent(event: MaisEvent): void;
  dispose(): void;
}

function node(tag: string, className: string, text?: string): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function createStreamOverlay(root: HTMLElement): StreamOverlay {
  const shell = node('div', 'ftv');
  const top = node('div', 'ftv-top');
  top.append(
    node('span', 'ftv-brand', 'HFD Für Farming'),
    node('span', 'ftv-goal', 'Tagesziel 4/10')
  );
  const viewers = node('div', 'ftv-viewers');
  const viewersTitle = node('span', 'ftv-viewers__title', 'LANDWIRTE HEUTE');
  const viewersCount = node('strong', 'ftv-viewers__count', '0');
  viewers.append(viewersTitle, viewersCount);

  const prompt = node('div', 'ftv-prompt', 'Schreib „join" in den Chat – dein Traktor erscheint und fährt los');
  const maisBanner = node('div', 'ftv-mais');
  const maisTitle = node('strong', 'ftv-mais__title', '🌽 MAIS-EVENT');
  const maisDetail = node('span', 'ftv-mais__detail', '');
  maisBanner.append(maisTitle, maisDetail);
  const event = node('div', 'ftv-event');
  const labels = node('div', 'ftv-labels');
  shell.append(top, viewers, prompt, maisBanner, event, labels);
  root.appendChild(shell);

  const labelNodes = new Map<string, HTMLElement>();
  const projected = new THREE.Vector3();
  let maisUntil = 0;

  return {
    update(snapshot, markers, camera, viewport) {
      const viewerCount = root.querySelectorAll('.ft-viewer').length;
      viewersCount.textContent = String(viewerCount);
      const ready = snapshot.fields.filter((field) => field.stage === 'ready').length;
      const active = snapshot.machines.filter((machine) => machine.status !== 'idle').length;
      const bonus = maisUntil > performance.now() ? ' · MAIS-EVENT aktiv' : '';
      event.textContent = `Ernte läuft · ${ready} Felder bereit · ${active} Maschinen aktiv · ${Math.round(snapshot.credits)} Cr${bonus}`;

      const visible = maisUntil > performance.now();
      maisBanner.classList.toggle('is-visible', visible);
      if (!visible) maisDetail.textContent = '';

      const seen = new Set<string>();
      const width = viewport.clientWidth;
      const height = viewport.clientHeight;
      for (const marker of markers) {
        seen.add(marker.id);
        let element = labelNodes.get(marker.id);
        if (!element) {
          element = node('span', 'ftv-label', marker.label);
          labels.appendChild(element);
          labelNodes.set(marker.id, element);
        } else if (element.textContent !== marker.label) {
          element.textContent = marker.label;
        }
        projected.set(marker.position.x, marker.position.y, marker.position.z).project(camera);
        const x = (projected.x * 0.5 + 0.5) * width;
        const y = (-projected.y * 0.5 + 0.5) * height;
        const inView = projected.z < 1 && x > 0 && x < width && y > 0 && y < height;
        element.style.display = inView ? 'block' : 'none';
        if (inView) {
          element.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        }
      }
      for (const [id, element] of labelNodes) {
        if (seen.has(id)) continue;
        element.remove();
        labelNodes.delete(id);
      }
    },
    pushMaisEvent(event) {
      maisDetail.textContent = event.source === 'chat'
        ? `${event.fieldName} · Mais ist erntereif!`
        : `${event.fieldName} · +${event.bonusCredits} Cr Bonus`;
      maisUntil = performance.now() + 6500;
      maisBanner.classList.add('is-visible');
    },
    dispose() {
      shell.remove();
      labelNodes.clear();
    },
  };
}
