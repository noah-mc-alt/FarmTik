/** Field, machine and statistics panels. Renders snapshots; emits GameCommands via callbacks. */
import type {
  FieldSnapshot,
  FieldStage,
  GameSnapshot,
  MachineSnapshot,
  SiloState,
} from '../../types';
import { button, clear, el, icon } from '../dom';
import {
  CROP_LABEL,
  FIELD_STAGE_LABEL,
  JOB_LABEL,
  MACHINE_KIND_LABEL,
  MACHINE_STATUS_LABEL,
  clamp01,
  fmtCredits,
  fmtPercent,
  fmtValue,
  stageTone,
  statusTone,
} from '../format';
import type { Job } from '../model';

const JOBS: Job[] = ['cultivate', 'seed', 'harvest'];

function card(title: string, iconName: 'field' | 'machine' | 'chart', id: string): {
  root: HTMLElement;
  head: HTMLElement;
  summary: HTMLElement;
  body: HTMLElement;
} {
  const summary = el('span', { class: 'ft-card__summary', text: '—' });
  const root = el('section', { class: 'ft-card', attrs: { 'aria-labelledby': id } }, [
    el('div', { class: 'ft-card__head' }, [
      el('div', { class: 'ft-card__heading' }, [
        el('span', { class: 'ft-card__icon' }, [icon(iconName)]),
        el('h2', { class: 'ft-card__title', text: title, attrs: { id } }),
      ]),
      summary,
    ]),
  ]);
  const body = el('div', { class: 'ft-card__body' }, []);
  root.append(body);
  return { root, head: root.firstElementChild as HTMLElement, summary, body };
}

/* ---------------------------------- Fields --------------------------------- */

interface FieldRow {
  root: HTMLElement;
  name: HTMLElement;
  badge: HTMLElement;
  meta: HTMLElement;
  fill: HTMLElement;
  percent: HTMLElement;
  select: HTMLSelectElement;
  buttons: HTMLButtonElement[];
  stage: FieldStage;
  machineSig: string;
}

function machineSignature(snapshot: GameSnapshot): string {
  return snapshot.machines
    .map((machine) => `${machine.id}:${machine.kind}:${machine.status}`)
    .sort()
    .join('|');
}

function refreshMachineOptions(select: HTMLSelectElement, snapshot: GameSnapshot, previous: string): void {
  clear(select);
  const priority: Record<string, number> = { idle: 0, routing: 1, working: 2, refueling: 3, blocked: 4, offline: 5 };
  const machines = [...snapshot.machines].sort(
    (a, b) => (priority[a.status] ?? 9) - (priority[b.status] ?? 9) || a.id.localeCompare(b.id),
  );
  if (machines.length === 0) {
    const option = el('option', { text: 'Keine Maschine verfügbar', attrs: { value: '' } });
    select.append(option);
    return;
  }
  for (const machine of machines) {
    const label = `${MACHINE_KIND_LABEL[machine.kind]} · ${MACHINE_STATUS_LABEL[machine.status]} · ${machine.id}`;
    select.append(el('option', { text: label, attrs: { value: machine.id } }));
  }
  if (machines.some((machine) => machine.id === previous)) select.value = previous;
}

function createFieldRow(fieldId: string): FieldRow {
  const name = el('strong', { class: 'ft-field__name', text: fieldId });
  const badge = el('span', { class: 'ft-badge', text: '—' });
  const meta = el('span', { class: 'ft-field__meta', text: '' });
  const fill = el('span', { class: 'ft-bar__fill' });
  const percent = el('span', { class: 'ft-field__percent', text: '0 %' });
  const select = el('select', {
    class: 'ft-select',
    title: 'Maschine für diesen Auftrag wählen',
    attrs: { 'aria-label': 'Maschine wählen' },
  });

  const buttons = JOBS.map((job) => {
    const btn = button(JOB_LABEL[job], 'ft-btn ft-btn--job', `${JOB_LABEL[job]} auf diesem Feld`);
    btn.dataset.job = job;
    return btn;
  });

  const root = el('article', { class: 'ft-field', attrs: { 'data-field-id': fieldId } }, [
    el('div', { class: 'ft-field__top' }, [
      name,
      badge,
    ]),
    meta,
    el('div', { class: 'ft-bar ft-bar--field' }, [fill]),
    el('div', { class: 'ft-field__foot' }, [
      el('div', { class: 'ft-field__assign' }, [select]),
      el('div', { class: 'ft-field__jobs' }, buttons),
      percent,
    ]),
  ]);
  return { root, name, badge, meta, fill, percent, select, buttons, stage: 'idle' as FieldStage, machineSig: '' };
}

export interface FieldsPanel {
  el: HTMLElement;
  update(snapshot: GameSnapshot): void;
  /** Merge fields created by the expansion system into the overview. */
  updateExpansion(fields: FieldSnapshot[]): void;
}

export function createFieldsPanel(
  onAssign: (machineId: string, fieldId: string, job: Job) => void,
): FieldsPanel {
  const shell = card('Felder', 'field', 'ft-fields-title');
  const list = el('div', { class: 'ft-list ft-fields__list' }, []);
  const empty = el('p', {
    class: 'ft-empty-inline',
    text: 'Keine Felder im aktuellen Snapshot.',
    attrs: { hidden: '' },
  });
  shell.body.append(list, empty);
  const rows = new Map<string, FieldRow>();

  list.addEventListener('click', (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    const btn = target?.closest<HTMLButtonElement>('button[data-job]');
    if (!btn || btn.disabled) return;
    const fieldCard = btn.closest<HTMLElement>('[data-field-id]');
    const fieldId = fieldCard?.dataset.fieldId;
    const machineId = fieldCard?.querySelector<HTMLSelectElement>('select')?.value;
    const job = btn.dataset.job as Job | undefined;
    if (fieldId && machineId && job) onAssign(machineId, fieldId, job);
  });

  let expansionFields: FieldSnapshot[] = [];
  let lastSnapshot: GameSnapshot | undefined;

  function render(snapshot: GameSnapshot): void {
    const baseIds = new Set(snapshot.fields.map((field) => field.id));
    const fields = [
      ...snapshot.fields,
      ...expansionFields.filter((field) => !baseIds.has(field.id)),
    ];
    const sig = machineSignature(snapshot);
    const seen = new Set<string>();
    let ready = 0;

    for (const field of fields) {
      seen.add(field.id);
      if (field.stage === 'ready') ready += 1;
      let row = rows.get(field.id);
      if (!row) {
        row = createFieldRow(field.id);
        rows.set(field.id, row);
        list.append(row.root);
      }
      if (row.stage !== field.stage || !row.badge.textContent || row.badge.textContent === '—') {
        row.stage = field.stage;
        row.badge.textContent = FIELD_STAGE_LABEL[field.stage];
        row.badge.className = `ft-badge ft-badge--${stageTone(field.stage)}`;
      }
      row.root.dataset.stage = field.stage;
      const isNew = !baseIds.has(field.id);
      row.root.dataset.origin = isNew ? 'expansion' : 'game';
      row.root.classList.toggle('ft-field--new', isNew);
      row.name.textContent = field.name || field.id;
      row.meta.textContent = `${CROP_LABEL[field.crop]} · ${fmtValue(field.bounds.width)} × ${fmtValue(field.bounds.depth)} m · ${field.id}`;
      row.fill.style.width = `${(clamp01(field.progress) * 100).toFixed(1)}%`;
      row.percent.textContent = fmtPercent(field.progress);
      if (row.machineSig !== sig) {
        const previous = row.select.value;
        refreshMachineOptions(row.select, snapshot, previous);
        row.machineSig = sig;
      }
      const hasMachine = row.select.value !== '';
      for (const btn of row.buttons) btn.disabled = !hasMachine;
    }

    for (const [id, row] of rows) {
      if (!seen.has(id)) {
        row.root.remove();
        rows.delete(id);
      }
    }
    shell.summary.textContent = `${ready}/${fields.length} bereit`;
    empty.hidden = fields.length > 0;
  }

  function update(snapshot: GameSnapshot): void {
    lastSnapshot = snapshot;
    render(snapshot);
  }

  function updateExpansion(fields: FieldSnapshot[]): void {
    expansionFields = fields;
    if (lastSnapshot) render(lastSnapshot);
  }

  return { el: shell.root, update, updateExpansion };
}

/* --------------------------------- Machines -------------------------------- */

interface MachineRow {
  root: HTMLElement;
  name: HTMLElement;
  badge: HTMLElement;
  meta: HTMLElement;
  fill: HTMLElement;
  fuelText: HTMLElement;
}

function createMachineRow(machine: MachineSnapshot): MachineRow {
  const badge = el('span', { class: 'ft-badge', text: '—' });
  const meta = el('span', { class: 'ft-machine__meta', text: '' });
  const fill = el('span', { class: 'ft-bar__fill' });
  const fuelText = el('span', { class: 'ft-machine__fuel-text', text: '' });
  const name = el('strong', {
    class: 'ft-machine__name',
    text: `${MACHINE_KIND_LABEL[machine.kind]} · ${machine.id}`,
  });
  const root = el('article', { class: 'ft-machine' }, [
    el('span', { class: 'ft-machine__icon' }, [icon('machine')]),
    el('div', { class: 'ft-machine__info' }, [
      name,
      meta,
      el('div', { class: 'ft-bar ft-bar--fuel' }, [fill]),
      fuelText,
    ]),
    badge,
  ]);
  return { root, name, badge, meta, fill, fuelText };
}

export interface MachinesPanel {
  el: HTMLElement;
  update(snapshot: GameSnapshot, names?: ReadonlyMap<string, string>): void;
}

export function createMachinesPanel(): MachinesPanel {
  const shell = card('Maschinen', 'machine', 'ft-machines-title');
  const list = el('div', { class: 'ft-list ft-machines__list' }, []);
  const empty = el('p', {
    class: 'ft-empty-inline',
    text: 'Keine Maschinen im aktuellen Snapshot.',
    attrs: { hidden: '' },
  });
  shell.body.append(list, empty);
  const rows = new Map<string, MachineRow>();

  function update(snapshot: GameSnapshot, names?: ReadonlyMap<string, string>): void {
    const seen = new Set<string>();
    const active = snapshot.machines.filter(
      (machine) => machine.status === 'working' || machine.status === 'routing',
    ).length;

    for (const machine of snapshot.machines) {
      seen.add(machine.id);
      let row = rows.get(machine.id);
      if (!row) {
        row = createMachineRow(machine);
        rows.set(machine.id, row);
        list.append(row.root);
      }
      row.badge.textContent = MACHINE_STATUS_LABEL[machine.status];
      row.badge.className = `ft-badge ft-badge--${statusTone(machine.status)}`;
      row.root.dataset.status = machine.status;

      const field = machine.assignedFieldId
        ? snapshot.fields.find((candidate) => candidate.id === machine.assignedFieldId)
        : undefined;
      const destination = field ? field.name || field.id : machine.assignedFieldId || 'kein Feld';
      const job = machine.activeJobId ? ` · Auftrag ${machine.activeJobId}` : '';
      const viewerName = names?.get(machine.id);
      row.name.textContent = viewerName
        ? `${MACHINE_KIND_LABEL[machine.kind]} · @${viewerName}`
        : `${MACHINE_KIND_LABEL[machine.kind]} · ${machine.id}`;
      row.meta.textContent = `${MACHINE_STATUS_LABEL[machine.status]} → ${destination}${job}`;

      const fuel = clamp01(machine.fuel);
      row.fill.style.width = `${(fuel * 100).toFixed(1)}%`;
      row.fill.className = fuel < 0.2 ? 'ft-bar__fill ft-bar__fill--warn' : 'ft-bar__fill';
      row.fuelText.textContent = `Tank ${fmtPercent(machine.fuel)}`;
    }

    for (const [id, row] of rows) {
      if (!seen.has(id)) {
        row.root.remove();
        rows.delete(id);
      }
    }
    shell.summary.textContent = `${active}/${snapshot.machines.length} aktiv`;
    empty.hidden = snapshot.machines.length > 0;
  }

  return { el: shell.root, update };
}

/* --------------------------------- Statistics ------------------------------- */

interface StatTile {
  value: HTMLElement;
}

function statTile(label: string): { root: HTMLElement; value: HTMLElement } {
  const value = el('strong', { class: 'ft-stat__value', text: '—' });
  return {
    value,
    root: el('div', { class: 'ft-stat' }, [
      el('span', { class: 'ft-stat__label', text: label }),
      value,
    ]),
  };
}

export interface StatsPanel {
  el: HTMLElement;
  update(snapshot: GameSnapshot): void;
}

export function createStatsPanel(): StatsPanel {
  const shell = card('Statistik', 'chart', 'ft-stats-title');
  const tiles = [
    statTile('Felder gesamt'),
    statTile('Erntereif'),
    statTile('Maschinen aktiv'),
    statTile('Auslastung'),
    statTile('Guthaben'),
    statTile('Ø Fortschritt'),
  ];
  const grid = el('div', { class: 'ft-stats-grid' }, tiles.map((tile) => tile.root));

  const segmentStages: FieldStage[] = ['idle', 'cultivated', 'seeded', 'growing', 'ready', 'harvested'];
  const segments = segmentStages.map((stage) =>
    el('span', { class: `ft-dist__seg ft-dist__seg--${stageTone(stage)}`, title: FIELD_STAGE_LABEL[stage] }),
  );
  const legend = el(
    'div',
    { class: 'ft-dist__legend' },
    segmentStages.map((stage, index) =>
      el('span', { class: 'ft-dist__item' }, [
        el('i', { class: `ft-dist__dot ft-dist__dot--${stageTone(stage)}` }),
        `${FIELD_STAGE_LABEL[stage]} `,
        el('b', { text: '0', attrs: { 'data-stage': stage } }),
      ]),
    ),
  );
  const distribution = el('div', { class: 'ft-dist' }, [
    el('div', { class: 'ft-dist__bar' }, segments),
    legend,
  ]);
  shell.body.append(grid, distribution);

  function update(snapshot: GameSnapshot): void {
    const ready = snapshot.fields.filter((field) => field.stage === 'ready').length;
    const active = snapshot.machines.filter(
      (machine) => machine.status === 'working' || machine.status === 'routing',
    ).length;
    const avg = snapshot.fields.length
      ? snapshot.fields.reduce((sum, field) => sum + clamp01(field.progress), 0) / snapshot.fields.length
      : 0;
    const utilisation = snapshot.machines.length ? active / snapshot.machines.length : 0;
    const values = [
      String(snapshot.fields.length),
      String(ready),
      `${active}/${snapshot.machines.length}`,
      fmtPercent(utilisation),
      fmtCredits(snapshot.credits),
      fmtPercent(avg),
    ];
    tiles.forEach((tile, index) => {
      tile.value.textContent = values[index] ?? '—';
    });

    const counts = new Map<FieldStage, number>();
    for (const field of snapshot.fields) counts.set(field.stage, (counts.get(field.stage) ?? 0) + 1);
    const total = Math.max(1, snapshot.fields.length);
    segmentStages.forEach((stage, index) => {
      const count = counts.get(stage) ?? 0;
      const segment = segments[index];
      if (segment) {
        segment.style.width = `${(count / total) * 100}%`;
        segment.hidden = count === 0;
      }
      const badge = legend.querySelector<HTMLElement>(`[data-stage="${stage}"]`);
      if (badge) badge.textContent = String(count);
    });
    shell.summary.textContent = `${snapshot.fields.length} Felder`;
  }

  return { el: shell.root, update };
}

/* ---------------------------------- Silos ---------------------------------- */

export interface SilosPanel {
  el: HTMLElement;
  /** Render every silo from ExpansionSnapshot — no invented values. */
  update(silos: SiloState[]): void;
}

interface SiloRow {
  root: HTMLElement;
  name: HTMLElement;
  crop: HTMLElement;
  fill: HTMLElement;
  meta: HTMLElement;
}

function createSiloRow(): SiloRow {
  const name = el('strong', { class: 'ft-silo__name', text: '' });
  const crop = el('span', { class: 'ft-badge ft-badge--active', text: '' });
  const fill = el('span', { class: 'ft-bar__fill' });
  const meta = el('span', { class: 'ft-silo__meta', text: '' });
  const root = el('article', { class: 'ft-silo' }, [
    el('div', { class: 'ft-silo__top' }, [name, crop]),
    el('div', { class: 'ft-bar ft-bar--silo' }, [fill]),
    meta,
  ]);
  return { root, name, crop, fill, meta };
}

export function createSilosPanel(): SilosPanel {
  const shell = card('Silos', 'field', 'ft-silos-title');
  const list = el('div', { class: 'ft-list ft-silos__list' }, []);
  const empty = el('p', {
    class: 'ft-empty-inline',
    text: 'Keine Silos im Snapshot.',
    attrs: { hidden: '' },
  });
  shell.body.append(list, empty);
  const rows = new Map<string, SiloRow>();

  function update(silos: SiloState[]): void {
    const seen = new Set<string>();
    for (const silo of silos) {
      seen.add(silo.id);
      let row = rows.get(silo.id);
      if (!row) {
        row = createSiloRow();
        rows.set(silo.id, row);
        list.append(row.root);
      }
      row.root.dataset.siloId = silo.id;
      row.root.dataset.crop = silo.crop;
      row.name.textContent = silo.name || silo.id;
      row.crop.textContent = CROP_LABEL[silo.crop];
      const ratio = silo.capacity > 0 ? clamp01(silo.fill / silo.capacity) : 0;
      row.fill.style.width = `${(ratio * 100).toFixed(1)}%`;
      row.meta.textContent =
        `${fmtValue(silo.fill)} / ${fmtValue(silo.capacity)} · ${fmtPercent(ratio)}` +
        ` · (${fmtValue(silo.position.x)} / ${fmtValue(silo.position.z)})`;
    }
    for (const [id, row] of rows) {
      if (!seen.has(id)) {
        row.root.remove();
        rows.delete(id);
      }
    }
    shell.summary.textContent = `${silos.length} ${silos.length === 1 ? 'Silo' : 'Silos'}`;
    empty.hidden = silos.length > 0;
  }

  return { el: shell.root, update };
}

