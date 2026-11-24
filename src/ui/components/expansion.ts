/** Ausbau-Dashboard: stage, goals, silos and honest goal-completion notices. */
import type {
  ExpansionKind,
  ExpansionSnapshot,
  GoalProgress,
  SiloState,
} from '../../types';
import { button, el, icon } from '../dom';
import { CROP_LABEL, EXPANSION_LABEL, clamp01, fmtCredits, fmtPercent, fmtValue } from '../format';

export interface ExpansionPanel {
  el: HTMLElement;
  /** Render stage, goals and silos strictly from the expansion snapshot. */
  update(snapshot: ExpansionSnapshot): void;
  /** Show a live notification for a completed goal. */
  notify(label: string, expansion: ExpansionKind): void;
  /** Show an arbitrary short notice, e.g. a viewer joining. */
  showNotice(title: string, detail: string): void;
  dispose(): void;
}

interface GoalRow {
  root: HTMLElement;
  label: HTMLElement;
  badge: HTMLElement;
  fill: HTMLElement;
  meta: HTMLElement;
  status: GoalProgress['status'];
}

interface SiloRow {
  root: HTMLElement;
  name: HTMLElement;
  crop: HTMLElement;
  fill: HTMLElement;
  meta: HTMLElement;
}

function createGoalRow(goal: GoalProgress): GoalRow {
  const label = el('strong', { class: 'ft-goal__label', text: goal.label || goal.id });
  const badge = el('span', { class: 'ft-badge', text: 'Aktiv' });
  const fill = el('span', { class: 'ft-bar__fill' });
  const meta = el('span', { class: 'ft-goal__meta', text: '' });
  const root = el('article', { class: 'ft-goal', attrs: { 'data-goal-id': goal.id } }, [
    el('div', { class: 'ft-goal__top' }, [label, badge]),
    el('div', { class: 'ft-bar ft-bar--goal' }, [fill]),
    meta,
  ]);
  return { root, label, badge, fill, meta, status: 'active' };
}

function createSiloRow(silo: SiloState): SiloRow {
  const name = el('strong', { class: 'ft-silo__name', text: silo.name || silo.id });
  const crop = el('span', { class: 'ft-badge ft-badge--active', text: CROP_LABEL[silo.crop] });
  const fill = el('span', { class: 'ft-bar__fill' });
  const meta = el('span', { class: 'ft-silo__meta', text: '' });
  const root = el('article', { class: 'ft-silo', attrs: { 'data-silo-id': silo.id } }, [
    el('div', { class: 'ft-silo__top' }, [name, crop]),
    el('div', { class: 'ft-bar ft-bar--silo' }, [fill]),
    meta,
  ]);
  return { root, name, crop, fill, meta };
}

export function createExpansionPanel(): ExpansionPanel {
  const stageValue = el('strong', { class: 'ft-expansion__stage', text: 'Stufe —' });
  const summary = el('span', { class: 'ft-card__summary', text: '—' });
  const goalList = el('div', { class: 'ft-list ft-expansion__goals' }, []);
  const goalEmpty = el('p', {
    class: 'ft-empty-inline',
    text: 'Keine Ziele im Snapshot.',
    attrs: { hidden: '' },
  });
  const siloList = el('div', { class: 'ft-list ft-expansion__silos' }, []);
  const siloEmpty = el('p', {
    class: 'ft-empty-inline',
    text: 'Noch keine Silos gebaut.',
    attrs: { hidden: '' },
  });

  const toastTitle = el('strong', { class: 'ft-expansion__toast-title', text: '' });
  const toastDetail = el('span', { class: 'ft-expansion__toast-detail', text: '' });
  const toastClose = button('', 'ft-btn ft-btn--icon', 'Benachrichtigung schließen');
  toastClose.append(icon('close'));
  toastClose.setAttribute('aria-label', 'Benachrichtigung schließen');
  const toast = el('div', {
    class: 'ft-expansion__toast',
    attrs: { hidden: '', role: 'status', 'aria-live': 'polite' },
  }, [
    el('span', { class: 'ft-expansion__toast-icon' }, [icon('sparkle')]),
    el('div', { class: 'ft-expansion__toast-text' }, [toastTitle, toastDetail]),
    toastClose,
  ]);

  const root = el('section', {
    class: 'ft-card ft-expansion',
    attrs: { 'aria-labelledby': 'ft-expansion-title' },
  }, [
    el('div', { class: 'ft-card__head' }, [
      el('div', { class: 'ft-card__heading' }, [
        el('span', { class: 'ft-card__icon' }, [icon('field')]),
        el('h2', {
          class: 'ft-card__title',
          text: 'Ausbau',
          attrs: { id: 'ft-expansion-title' },
        }),
      ]),
      stageValue,
    ]),
    el('div', { class: 'ft-card__body' }, [
      el('div', { class: 'ft-expansion__section' }, [
        el('h3', { class: 'ft-expansion__subhead', text: 'Ziele' }),
        goalList,
        goalEmpty,
      ]),
      el('div', { class: 'ft-expansion__section' }, [
        el('h3', { class: 'ft-expansion__subhead', text: 'Silos' }),
        siloList,
        siloEmpty,
      ]),
    ]),
    el('div', { class: 'ft-card__foot' }, [summary]),
    toast,
  ]);

  const goalRows = new Map<string, GoalRow>();
  const siloRows = new Map<string, SiloRow>();
  let toastTimer: number | undefined;

  function hideToast(): void {
    if (toastTimer !== undefined) {
      window.clearTimeout(toastTimer);
      toastTimer = undefined;
    }
    toast.hidden = true;
  }

  toastClose.addEventListener('click', hideToast);

  function update(snapshot: ExpansionSnapshot): void {
    stageValue.textContent = `Stufe ${snapshot.stage}`;
    summary.textContent = `${snapshot.completedGoalIds.length}/${snapshot.goals.length} Ziele erreicht`;

    const seenGoals = new Set<string>();
    for (const goal of snapshot.goals) {
      seenGoals.add(goal.id);
      let row = goalRows.get(goal.id);
      if (!row) {
        row = createGoalRow(goal);
        goalRows.set(goal.id, row);
        goalList.append(row.root);
      }
      row.label.textContent = goal.label || goal.id;
      if (row.status !== goal.status) {
        row.status = goal.status;
        row.badge.textContent = goal.status === 'completed' ? 'Abgeschlossen' : 'Aktiv';
        row.badge.className = `ft-badge ft-badge--${goal.status === 'completed' ? 'ready' : 'active'}`;
        row.root.dataset.status = goal.status;
      }
      const done = goal.target > 0 ? clamp01(goal.progress / goal.target) : goal.status === 'completed' ? 1 : 0;
      row.fill.style.width = `${(done * 100).toFixed(1)}%`;
      const reward = Number.isFinite(goal.rewardCredits) && goal.rewardCredits !== undefined
        ? fmtCredits(goal.rewardCredits)
        : 'k. A.';
      row.meta.textContent = `${fmtValue(goal.progress)} / ${fmtValue(goal.target)} · Belohnung: ${reward}`;
      row.meta.title = goal.rewardCredits === undefined
        ? 'Für dieses Ziel ist keine Belohnung hinterlegt'
        : `Belohnung: ${fmtCredits(goal.rewardCredits)}`;
    }
    for (const [id, row] of goalRows) {
      if (!seenGoals.has(id)) {
        row.root.remove();
        goalRows.delete(id);
      }
    }
    goalEmpty.hidden = snapshot.goals.length > 0;

    const seenSilos = new Set<string>();
    for (const silo of snapshot.silos) {
      seenSilos.add(silo.id);
      let row = siloRows.get(silo.id);
      if (!row) {
        row = createSiloRow(silo);
        siloRows.set(silo.id, row);
        siloList.append(row.root);
      }
      row.name.textContent = silo.name || silo.id;
      row.crop.textContent = CROP_LABEL[silo.crop];
      const ratio = silo.capacity > 0 ? clamp01(silo.fill / silo.capacity) : 0;
      row.fill.style.width = `${(ratio * 100).toFixed(1)}%`;
      row.meta.textContent = `${fmtValue(silo.fill)} / ${fmtValue(silo.capacity)} · ${fmtPercent(ratio)}`;
    }
    for (const [id, row] of siloRows) {
      if (!seenSilos.has(id)) {
        row.root.remove();
        siloRows.delete(id);
      }
    }
    siloEmpty.hidden = snapshot.silos.length > 0;
  }

  function showNotice(title: string, detail: string): void {
    toastTitle.textContent = title;
    toastDetail.textContent = detail;
    toast.hidden = false;
    if (toastTimer !== undefined) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(hideToast, 6000);
  }

  function notify(label: string, expansion: ExpansionKind): void {
    showNotice(`Ziel erreicht: ${label}`, `${EXPANSION_LABEL[expansion]} freigeschaltet`);
  }

  return {
    el: root,
    update,
    notify,
    showNotice,
    dispose(): void {
      hideToast();
      toastClose.removeEventListener('click', hideToast);
    },
  };
}
