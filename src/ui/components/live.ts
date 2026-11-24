/** TikTok LIVE board with truthful connection state and viewer profiles. */
import type { GameSnapshot, TikTokInboundEvent } from '../../types';
import { button, clear, el, icon } from '../dom';
import { EFFECT_LABEL, fmtValue, VIEWER_KIND_LABEL } from '../format';
import type { ConnectionStatus, ViewerEffect, ViewerProfile } from '../model';

export interface LiveBoard {
  el: HTMLElement;
  update(snapshot: GameSnapshot): void;
  setConnection(status: ConnectionStatus): void;
  push(event: TikTokInboundEvent): void;
  getViewers(): ViewerProfile[];
}

const MAX_VIEWERS = 24;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1] ?? '') : '';
  const value = `${first.slice(0, 1)}${last ? last.slice(0, 1) : first.slice(1, 2)}`.toUpperCase();
  return value || '?';
}

export function createLiveBoard(
  onEffect: (viewerId: string, effect: ViewerEffect) => void,
): LiveBoard {
  const viewers = new Map<string, ViewerProfile>();

  const notice = el('p', {
    class: 'ft-live__notice',
    text: 'TikTok-Bridge nicht konfiguriert. Viewer-Ereignisse erscheinen hier, sobald eine Verbindung aktiv ist.',
  });
  const connText = el('span', { class: 'ft-live__conn', text: 'Nicht verbunden' });
  const list = el('div', { class: 'ft-viewers' }, []);
  const count = el('span', { class: 'ft-live__count', text: '0 Viewer' });

  const root = el('section', { class: 'ft-card ft-live', attrs: { 'aria-labelledby': 'ft-live-title' } }, [
    el('div', { class: 'ft-card__head' }, [
      el('div', { class: 'ft-live__heading' }, [
        el('span', { class: 'ft-live-badge' }, [el('span', { class: 'ft-live-badge__dot' }), 'LIVE']),
        el('h2', { class: 'ft-card__title', text: 'TikTok LIVE', attrs: { id: 'ft-live-title' } }),
      ]),
      connText,
    ]),
    notice,
    list,
    el('div', { class: 'ft-card__foot' }, [
      count,
      el('span', {
        class: 'ft-card__hint',
        text: 'Effekte werden als echte GameCommands an den Store gesendet.',
      }),
    ]),
  ]);

  function emptyState(): HTMLElement {
    return el('div', { class: 'ft-empty' }, [
      el('span', { class: 'ft-empty__icon' }, [icon('users')]),
      el('strong', { class: 'ft-empty__title', text: 'Noch keine Viewer' }),
      el('span', {
        class: 'ft-empty__hint',
        text: 'Sobald die Bridge Ereignisse liefert, erscheinen die Profile hier.',
      }),
    ]);
  }

  function viewerCard(profile: ViewerProfile): HTMLElement {
    const effectButton = (effect: ViewerEffect, iconName: 'bolt' | 'gift' | 'sparkle') => {
      const btn = button('', 'ft-btn ft-btn--mini', `Viewer ${profile.name}: ${EFFECT_LABEL[effect]}`);
      btn.append(icon(iconName));
      btn.dataset.viewerId = profile.id;
      btn.dataset.effect = effect;
      return btn;
    };
    return el('article', { class: 'ft-viewer', attrs: { 'data-viewer-id': profile.id } }, [
      el('span', { class: 'ft-avatar', text: initials(profile.name) }),
      el('div', { class: 'ft-viewer__info' }, [
        el('span', { class: 'ft-viewer__name', text: profile.name }),
        el('span', {
          class: 'ft-viewer__meta',
          text: `${VIEWER_KIND_LABEL[profile.lastKind]} · ${profile.interactions} Interaktionen · ${fmtValue(profile.totalValue)} Punkte`,
        }),
      ]),
      el('div', { class: 'ft-viewer__actions' }, [
        effectButton('boost', 'bolt'),
        effectButton('delivery', 'gift'),
        effectButton('confetti', 'sparkle'),
      ]),
    ]);
  }

  function render(): void {
    clear(list);
    const sorted = [...viewers.values()].sort((a, b) => b.lastSeenMs - a.lastSeenMs);
    count.textContent = `${sorted.length} ${sorted.length === 1 ? 'Viewer' : 'Viewer'}`;
    if (sorted.length === 0) {
      list.append(emptyState());
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const profile of sorted) fragment.append(viewerCard(profile));
    list.append(fragment);
  }

  list.addEventListener('click', (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    const btn = target?.closest<HTMLButtonElement>('button[data-effect]');
    if (!btn) return;
    const viewerId = btn.dataset.viewerId;
    const effect = btn.dataset.effect as ViewerEffect | undefined;
    if (viewerId && effect) onEffect(viewerId, effect);
  });

  function push(event: TikTokInboundEvent): void {
    const id = event.viewerId;
    const name = event.displayName || id;
    const existing = viewers.get(id);
    const value = typeof event.value === 'number' && Number.isFinite(event.value) ? event.value : 0;
    viewers.set(id, {
      id,
      name,
      lastKind: event.kind,
      interactions: (existing?.interactions ?? 0) + 1,
      totalValue: (existing?.totalValue ?? 0) + value,
      lastSeenMs: Date.now(),
    });
    while (viewers.size > MAX_VIEWERS) {
      const oldest = [...viewers.values()].sort((a, b) => a.lastSeenMs - b.lastSeenMs)[0];
      if (!oldest) break;
      viewers.delete(oldest.id);
    }
    render();
  }

  function setConnection(status: ConnectionStatus): void {
    const labels: Record<ConnectionStatus, string> = {
      connected: 'Verbunden',
      degraded: 'Degradiert',
      disconnected: 'Nicht verbunden',
    };
    connText.textContent = labels[status];
    connText.className = `ft-live__conn ft-live__conn--${status}`;
    root.dataset.connection = status;
    const messages: Record<ConnectionStatus, string> = {
      connected: 'Bridge verbunden. Viewer-Ereignisse werden live angezeigt.',
      degraded: 'Bridge eingeschränkt – Ereignisse können verzögert oder unvollständig sein.',
      disconnected:
        'TikTok-Bridge nicht konfiguriert. Viewer-Ereignisse erscheinen hier, sobald eine Verbindung aktiv ist.',
    };
    notice.textContent = messages[status];
  }

  render();
  setConnection('disconnected');

  return {
    el: root,
    update(_snapshot: GameSnapshot): void {
      // The store snapshot carries no viewer data; pushed events own this board.
    },
    setConnection,
    push,
    getViewers: () => [...viewers.values()],
  };
}
