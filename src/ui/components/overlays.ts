/** Loading and error overlays. No fake data, no fake connectivity. */
import { button, el, icon } from '../dom';

export interface Overlays {
  el: HTMLElement;
  setLoading(loading: boolean): void;
  setError(message: string | null): void;
}

export function createOverlays(): Overlays {
  const loading = el('div', { class: 'ft-overlay ft-overlay--loading' }, [
    el('div', { class: 'ft-loader' }, [
      el('span', { class: 'ft-loader__spinner' }),
      el('strong', { class: 'ft-loader__title', text: 'FarmTik wird geladen …' }),
      el('span', { class: 'ft-loader__hint', text: 'Simulation und Oberfläche werden vorbereitet.' }),
    ]),
  ]);

  const errorMessage = el('p', { class: 'ft-error__message', text: '' });
  const dismiss = button('Schließen', 'ft-btn ft-btn--soft', 'Fehlermeldung schließen');
  const error = el('div', { class: 'ft-overlay ft-overlay--error', attrs: { hidden: '' } }, [
    el('div', { class: 'ft-error' }, [
      el('span', { class: 'ft-error__icon' }, [icon('alert')]),
      el('h2', { class: 'ft-error__title', text: 'Etwas ist schiefgelaufen' }),
      errorMessage,
      dismiss,
    ]),
  ]);
  dismiss.addEventListener('click', () => {
    error.hidden = true;
  });

  const root = el('div', { class: 'ft-overlays' }, [loading, error]);

  return {
    el: root,
    setLoading(active: boolean): void {
      loading.hidden = !active;
    },
    setError(message: string | null): void {
      if (message === null) {
        error.hidden = true;
        return;
      }
      errorMessage.textContent = message;
      error.hidden = false;
    },
  };
}
