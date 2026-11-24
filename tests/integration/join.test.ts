/** Chat-join building blocks: message parsing and on-demand machine spawning. */
import { describe, expect, it } from 'vitest';
import { createSimulation } from '../../src/gameplay';
import { parseInboundEvent } from '../../src/net/tiktokBridge';

describe('chat join', () => {
  it('parses the chat text from either message or text field', () => {
    const parsed = parseInboundEvent(
      JSON.stringify({ kind: 'chat', viewerId: 'v1', displayName: 'Anna', message: 'join' })
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.event.message).toBe('join');

    const alias = parseInboundEvent(
      JSON.stringify({ kind: 'chat', viewerId: 'v2', displayName: 'Bert', text: 'JOIN bitte' })
    );
    expect(alias.ok).toBe(true);
    if (alias.ok) expect(alias.event.message).toBe('JOIN bitte');
  });

  it('starts with no machines and spawns a named tractor only on demand', () => {
    const simulation = createSimulation({
      machines: [],
      autoPlan: false,
      fields: [{
        id: 'field-a',
        name: 'Nord-Weizen',
        crop: 'wheat',
        bounds: { x: 6, z: 14, width: 40, depth: 30 },
        stage: 'idle',
      }],
    });
    expect(simulation.getSnapshot().machines).toHaveLength(0);

    simulation.addMachine({ id: 'viewer-anna', kind: 'tractor', position: { x: 20, y: 0, z: -8 } });
    expect(simulation.getSnapshot().machines).toHaveLength(1);
    // Duplicate viewer joins must not overwrite the existing machine.
    simulation.addMachine({ id: 'viewer-anna', kind: 'tractor', position: { x: 0, y: 0, z: 0 } });
    expect(simulation.getSnapshot().machines).toHaveLength(1);
    expect(simulation.getSnapshot().machines[0].position).toEqual({ x: 20, y: 0, z: -8 });

    simulation.dispatch({
      type: 'machine.assign',
      machineId: 'viewer-anna',
      fieldId: 'field-a',
      job: 'cultivate',
    });
    const machine = simulation.getSnapshot().machines[0];
    expect(machine.assignedFieldId).toBe('field-a');
    expect(machine.status).toBe('routing');
  });
});
