/** Top HUD: brand, live metrics, honest connection pill and game controls. */
import type { GameSnapshot } from '../../types';
import { button, clear, el, icon } from '../dom';
import { fmtCredits, fmtSimTime } from '../format';
import type { ConnectionStatus } from '../model';

export interface Hud {
  el: HTMLElement;
  update(snapshot: GameSnapshot): void;
  setPaused(paused: boolean): void;
  setConnection(status: ConnectionStatus): void;
  setPanelsVisible(visible: boolean): void;
}

function metric(label: string, value: HTMLElement): HTMLElement {
  return el('div', { class: 'ft-metric' }, [
    el('span', { class: 'ft-metric__label', text: label }),
    value,
  ]);
}

export function createHud(
  onTogglePause: () => void,
  onOpenSettings: () => void,
  onTogglePanels: () => void,
): Hud {
  const creditsValue = el('strong', { class: 'ft-metric__value', text: '0 Cr' });
  const readyValue = el('strong', { class: 'ft-metric__value', text: '0' });
  const machineValue = el('strong', { class: 'ft-metric__value', text: '0/0' });
  const timeValue = el('strong', { class: 'ft-metric__value', text: '--:--' });

  const connDot = el('span', { class: 'ft-conn__dot' });
  const connLabel = el('span', { class: 'ft-conn__label', text: 'Nicht verbunden' });
  const connHint = el('span', { class: 'ft-conn__hint', text: 'Bridge nicht konfiguriert' });
  const conn = el(
    'span',
    { class: 'ft-conn ft-conn--disconnected', attrs: { role: 'status', 'aria-live': 'polite' } },
    [connDot, el('span', { class: 'ft-conn__text' }, [connLabel, connHint])],
  );

  const pauseBtn = button('', 'ft-btn ft-btn--icon', 'Simulation pausieren');
  pauseBtn.append(icon('pause'));
  pauseBtn.setAttribute('aria-label', 'Simulation pausieren');
  pauseBtn.addEventListener('click', onTogglePause);

  const settingsBtn = button('', 'ft-btn ft-btn--icon', 'Einstellungen');
  settingsBtn.append(icon('settings'));
  settingsBtn.setAttribute('aria-label', 'Einstellungen öffnen');
  settingsBtn.addEventListener('click', onOpenSettings);

  const panelsBtn = button('', 'ft-btn ft-btn--icon', 'Seitenleisten ein-/ausblenden');
  panelsBtn.append(icon('users'));
  panelsBtn.setAttribute('aria-label', 'Seitenleisten ausblenden');
  panelsBtn.title = 'Seitenleisten ein-/ausblenden';
  panelsBtn.addEventListener('click', onTogglePanels);

  const root = el('header', { class: 'ft-hud' }, [
    el('div', { class: 'ft-hud__brand' }, [
      el('span', { class: 'ft-hud__logo' }, [icon('leaf')]),
      el('span', { class: 'ft-hud__brandtext' }, [
        el('strong', { class: 'ft-hud__title', text: 'FarmTik' }),
        el('span', { class: 'ft-hud__subtitle', text: 'Autonomous Farm' }),
      ]),
    ]),
    el('div', { class: 'ft-hud__metrics' }, [
      metric('Guthaben', creditsValue),
      metric('Erntereif', readyValue),
      metric('Maschinen aktiv', machineValue),
      metric('Sim-Zeit', timeValue),
    ]),
    el('div', { class: 'ft-hud__actions' }, [conn, panelsBtn, pauseBtn, settingsBtn]),
  ]);

  function setConnection(status: ConnectionStatus): void {
    conn.className = `ft-conn ft-conn--${status}`;
    const labels: Record<ConnectionStatus, string> = {
      connected: 'Live verbunden',
      degraded: 'Degradiert',
      disconnected: 'Nicht verbunden',
    };
    const hints: Record<ConnectionStatus, string> = {
      connected: 'Bridge aktiv',
      degraded: 'Bridge eingeschränkt',
      disconnected: 'Bridge nicht konfiguriert',
    };
    connLabel.textContent = labels[status];
    connHint.textContent = hints[status];
    conn.title = `TikTok-Bridge: ${labels[status]} – ${hints[status]}`;
  }

  function setPaused(paused: boolean): void {
    clear(pauseBtn);
    pauseBtn.append(icon(paused ? 'play' : 'pause'));
    pauseBtn.classList.toggle('is-paused', paused);
    const label = paused ? 'Simulation fortsetzen' : 'Simulation pausieren';
    pauseBtn.setAttribute('aria-label', label);
    pauseBtn.title = label;
  }

  function setPanelsVisible(visible: boolean): void {
    panelsBtn.classList.toggle('is-active', visible);
    panelsBtn.setAttribute('aria-label', visible ? 'Seitenleisten ausblenden' : 'Seitenleisten einblenden');
    panelsBtn.title = visible ? 'Seitenleisten ausblenden' : 'Seitenleisten einblenden';
  }
  setPanelsVisible(false);

  function update(snapshot: GameSnapshot): void {
    creditsValue.textContent = fmtCredits(snapshot.credits);
    readyValue.textContent = String(snapshot.fields.filter((field) => field.stage === 'ready').length);
    const active = snapshot.machines.filter(
      (machine) => machine.status === 'working' || machine.status === 'routing',
    ).length;
    machineValue.textContent = `${active}/${snapshot.machines.length}`;
    timeValue.textContent = fmtSimTime(snapshot.simulatedAtMs);
  }

  return { el: root, update, setPaused, setConnection, setPanelsVisible };
}
