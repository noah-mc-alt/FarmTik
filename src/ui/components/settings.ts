/** Settings shell: simulation commands, viewer effects, display prefs, honest connection info. */
import { button, clear, el, icon } from '../dom';
import { EFFECT_LABEL } from '../format';
import type { ConnectionStatus, ViewerEffect, ViewerProfile } from '../model';

export interface Settings {
  backdrop: HTMLElement;
  panel: HTMLElement;
  open(): void;
  close(): void;
  update(viewers: ViewerProfile[], paused: boolean, connection: ConnectionStatus): void;
  dispose(): void;
}

export function createSettings(
  uiRoot: HTMLElement,
  onSetPaused: (paused: boolean) => void,
  onEffect: (viewerId: string, effect: ViewerEffect) => void,
): Settings {
  const viewerSelect = el('select', {
    class: 'ft-select',
    attrs: { 'aria-label': 'Viewer wählen' },
  });
  const effectButtons = (['boost', 'delivery', 'confetti'] as ViewerEffect[]).map((effect) => {
    const btn = button(EFFECT_LABEL[effect], 'ft-btn ft-btn--soft');
    btn.dataset.effect = effect;
    return btn;
  });
  const pauseState = el('strong', { class: 'ft-settings__state', text: 'Läuft' });
  const connState = el('strong', { class: 'ft-settings__state', text: 'Nicht verbunden' });

  const webcamToggle = el('input', {
    attrs: { type: 'checkbox', id: 'ft-opt-webcam' },
  }) as HTMLInputElement;
  webcamToggle.checked = true;
  const compactToggle = el('input', {
    attrs: { type: 'checkbox', id: 'ft-opt-compact' },
  }) as HTMLInputElement;

  const panel = el('aside', {
    class: 'ft-settings',
    attrs: { 'aria-label': 'Einstellungen', 'aria-hidden': 'true', role: 'dialog', 'aria-modal': 'true' },
  }, [
    el('div', { class: 'ft-settings__head' }, [
      el('h2', { class: 'ft-card__title', text: 'Einstellungen' }),
      (() => {
        const closeBtn = button('', 'ft-btn ft-btn--icon', 'Schließen');
        closeBtn.append(icon('close'));
        closeBtn.setAttribute('aria-label', 'Einstellungen schließen');
        return closeBtn;
      })(),
    ]),
    el('div', { class: 'ft-settings__body' }, [
      el('section', { class: 'ft-settings__section' }, [
        el('h3', { text: 'Simulation' }),
        el('p', { class: 'ft-note', text: 'Status: ' }, [pauseState]),
        el('div', { class: 'ft-btn-row' }, [
          (() => {
            const pause = button('Pause', 'ft-btn ft-btn--soft');
            pause.dataset.action = 'pause';
            return pause;
          })(),
          (() => {
            const resume = button('Fortsetzen', 'ft-btn ft-btn--soft');
            resume.dataset.action = 'resume';
            return resume;
          })(),
        ]),
      ]),
      el('section', { class: 'ft-settings__section' }, [
        el('h3', { text: 'Viewer-Effekte' }),
        el('p', {
          class: 'ft-note',
          text: 'Löst einen echten viewer.effect-Befehl für den gewählten Viewer aus.',
        }),
        viewerSelect,
        el('div', { class: 'ft-btn-row' }, effectButtons),
      ]),
      el('section', { class: 'ft-settings__section' }, [
        el('h3', { text: 'Anzeige' }),
        el('label', { class: 'ft-switch' }, [
          webcamToggle,
          el('span', { text: 'Webcam-Platzhalter anzeigen' }),
        ]),
        el('label', { class: 'ft-switch' }, [
          compactToggle,
          el('span', { text: 'Kompakte Ansicht' }),
        ]),
      ]),
      el('section', { class: 'ft-settings__section' }, [
        el('h3', { text: 'Verbindung' }),
        el('p', { class: 'ft-note', text: 'TikTok-Bridge: ' }, [connState]),
        el('p', {
          class: 'ft-note',
          text: 'Eine echte Bridge ist derzeit nicht konfiguriert. Die Verbindung wird nicht vorgetäuscht.',
        }),
      ]),
    ]),
  ]);

  const backdrop = el('div', {
    class: 'ft-backdrop',
    attrs: { hidden: '' },
  }) as HTMLElement;
  backdrop.addEventListener('click', () => close());

  function open(): void {
    panel.classList.add('is-open');
    panel.setAttribute('aria-hidden', 'false');
    backdrop.hidden = false;
  }

  function close(): void {
    panel.classList.remove('is-open');
    panel.setAttribute('aria-hidden', 'true');
    backdrop.hidden = true;
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && panel.classList.contains('is-open')) close();
  };
  document.addEventListener('keydown', onKeyDown);

  panel.addEventListener('click', (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('[data-action="pause"]')) {
      onSetPaused(true);
      return;
    }
    if (target.closest('[data-action="resume"]')) {
      onSetPaused(false);
      return;
    }
    const effectBtn = target.closest<HTMLButtonElement>('button[data-effect]');
    if (effectBtn) {
      const effect = effectBtn.dataset.effect as ViewerEffect | undefined;
      const viewerId = viewerSelect.value;
      if (effect && viewerId) onEffect(viewerId, effect);
      return;
    }
    if (target.closest('button[aria-label="Einstellungen schließen"]')) close();
  });

  webcamToggle.addEventListener('change', () => {
    uiRoot.classList.toggle('ft-hide-webcam', !webcamToggle.checked);
  });
  compactToggle.addEventListener('change', () => {
    uiRoot.classList.toggle('ft-compact', compactToggle.checked);
  });

  function update(viewers: ViewerProfile[], paused: boolean, connection: ConnectionStatus): void {
    const previous = viewerSelect.value;
    clear(viewerSelect);
    if (viewers.length === 0) {
      viewerSelect.append(el('option', { text: 'Keine Viewer verfügbar', attrs: { value: '' } }));
    } else {
      for (const viewer of viewers) {
        viewerSelect.append(el('option', { text: viewer.name, attrs: { value: viewer.id } }));
      }
      if (viewers.some((viewer) => viewer.id === previous)) viewerSelect.value = previous;
    }
    for (const btn of effectButtons) btn.disabled = viewerSelect.value === '';
    pauseState.textContent = paused ? 'Pausiert' : 'Läuft';
    const labels: Record<ConnectionStatus, string> = {
      connected: 'Verbunden',
      degraded: 'Degradiert',
      disconnected: 'Nicht verbunden',
    };
    connState.textContent = labels[connection];
  }

  return {
    backdrop,
    panel,
    open,
    close,
    update,
    dispose(): void {
      document.removeEventListener('keydown', onKeyDown);
    },
  };
}
