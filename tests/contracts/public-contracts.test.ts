import { describe, expect, it } from 'vitest';
import type { FieldStage, GameCommand, GameSnapshot, MachineStatus } from '../../src/types';
import {
  FIELD_STAGES,
  MACHINE_STATUSES,
  isFieldStage,
  isGameCommand,
  isGameSnapshot,
  isMachineStatus,
  makeFieldSnapshot,
  makeGameSnapshot,
  makeMachineSnapshot,
} from '../helpers/contracts';

// Kompilierzeit-Garantie: die Wertelisten decken die Union-Typen exakt ab.
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Assert<T extends true> = T;
type _StagesInSync = Assert<Equal<FieldStage, (typeof FIELD_STAGES)[number]>>;
type _StatusesInSync = Assert<Equal<MachineStatus, (typeof MACHINE_STATUSES)[number]>>;

void (0 as unknown as _StagesInSync);
void (0 as unknown as _StatusesInSync);

describe('FieldStage – öffentlicher Vertrag', () => {
  it('enthält genau die sechs dokumentierten Stadien', () => {
    expect([...FIELD_STAGES]).toEqual([
      'idle',
      'cultivated',
      'seeded',
      'growing',
      'ready',
      'harvested',
    ]);
  });

  it('akzeptiert jedes deklarierte Stadium und weist unbekannte Werte zurück', () => {
    for (const stage of FIELD_STAGES) expect(isFieldStage(stage)).toBe(true);
    for (const invalid of ['planted', '', null, undefined, 1, {}]) {
      expect(isFieldStage(invalid)).toBe(false);
    }
  });
});

describe('MachineStatus – öffentlicher Vertrag', () => {
  it('enthält genau die sechs dokumentierten Zustände', () => {
    expect([...MACHINE_STATUSES]).toEqual([
      'idle',
      'routing',
      'working',
      'blocked',
      'refueling',
      'offline',
    ]);
  });

  it('akzeptiert jeden deklarierten Zustand und weist unbekannte Werte zurück', () => {
    for (const status of MACHINE_STATUSES) expect(isMachineStatus(status)).toBe(true);
    for (const invalid of ['driving', 'broken', null, 0]) {
      expect(isMachineStatus(invalid)).toBe(false);
    }
  });
});

describe('GameSnapshot – öffentlicher Vertrag', () => {
  it('akzeptiert ein vollständiges, versioniertes Snapshot', () => {
    const snapshot: GameSnapshot = makeGameSnapshot();
    expect(isGameSnapshot(snapshot)).toBe(true);
    expect(snapshot.version).toBe(1);
    expect(snapshot.fields.every((field) => isFieldStage(field.stage))).toBe(true);
    expect(snapshot.machines.every((machine) => isMachineStatus(machine.status))).toBe(true);
  });

  it('übersteht eine JSON-Runde unverändert (serialisierbarer Sparzustand)', () => {
    const snapshot = makeGameSnapshot({
      fields: [
        makeFieldSnapshot({ id: 'f-1', stage: 'growing', progress: 0.4 }),
        makeFieldSnapshot({ id: 'f-2', stage: 'ready', crop: 'corn' }),
      ],
      machines: [
        makeMachineSnapshot({ id: 'm-1', status: 'working', assignedFieldId: 'f-1' }),
        makeMachineSnapshot({ id: 'm-2', kind: 'yardRobot', status: 'refueling' }),
      ],
    });
    const parsed: unknown = JSON.parse(JSON.stringify(snapshot));
    expect(isGameSnapshot(parsed)).toBe(true);
    expect(parsed).toEqual(snapshot);
  });

  it.each([
    ['falsche Version', { version: 2 }],
    ['fehlende Simulationszeit', { simulatedAtMs: undefined }],
    ['keine Felder', { fields: undefined }],
    ['keine Maschinen', { machines: undefined }],
    ['ungültiges Feldstadium', { fields: [makeFieldSnapshot({ stage: 'broken' as never })] }],
    ['ungültiger Maschinenzustand', { machines: [makeMachineSnapshot({ status: 'x' as never })] }],
  ])('weist %s zurück', (_label, patch) => {
    expect(isGameSnapshot({ ...makeGameSnapshot(), ...patch })).toBe(false);
  });

  it('weist Nicht-Objekte und Arrays zurück', () => {
    for (const invalid of [null, undefined, 42, 'snapshot', []]) {
      expect(isGameSnapshot(invalid)).toBe(false);
    }
  });
});

describe('GameCommand – öffentlicher Vertrag', () => {
  const commands: GameCommand[] = [
    { type: 'machine.assign', machineId: 'm-1', fieldId: 'f-1', job: 'cultivate' },
    { type: 'machine.assign', machineId: 'm-1', fieldId: 'f-1', job: 'seed' },
    { type: 'machine.assign', machineId: 'm-1', fieldId: 'f-1', job: 'harvest' },
    { type: 'viewer.effect', viewerId: 'viewer-7', effect: 'boost' },
    { type: 'viewer.effect', viewerId: 'viewer-7', effect: 'delivery' },
    { type: 'viewer.effect', viewerId: 'viewer-7', effect: 'confetti' },
    { type: 'game.pause', paused: true },
    { type: 'game.pause', paused: false },
  ];

  it.each(commands)('akzeptiert %o', (command) => {
    expect(isGameCommand(command)).toBe(true);
  });

  it.each([
    ['unbekannter Typ', { type: 'game.reset' }],
    ['fehlende machineId', { type: 'machine.assign', fieldId: 'f-1', job: 'seed' }],
    ['unbekannter Job', { type: 'machine.assign', machineId: 'm-1', fieldId: 'f-1', job: 'plow' }],
    ['unbekannter Effekt', { type: 'viewer.effect', viewerId: 'v-1', effect: 'rain' }],
    ['paused ist kein Boolean', { type: 'game.pause', paused: 'yes' }],
  ])('weist %s zurück', (_label, command) => {
    expect(isGameCommand(command)).toBe(false);
  });
});

describe('Erweiterbarkeit der Suite', () => {
  it.todo('Welt: world.ready und szenenrelevante Snapshot-Felder prüfen');
  it.todo('Gameplay: field.stageChanged / machine.statusChanged und Job-FSM prüfen');
  it.todo('Netz: TikTok-Event-Übersetzung in GameCommand ohne echte Verbindung prüfen');
  it.todo('UI: HUD rendert Snapshot und dispatcht ausschließlich GameCommand');
});
