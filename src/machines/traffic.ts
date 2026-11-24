import type { MachinePeer } from './types';

/**
 * Deterministic right-of-way on the shared yard/roads. A moving machine
 * yields to working or blocked machines and to lower-id machines inside the
 * traffic radius. Working and blocked machines do not move, so the rule
 * cannot deadlock: the lowest-id moving machine always proceeds.
 */
export function isYielding(self: MachinePeer, all: readonly MachinePeer[], radius: number): boolean {
  if (self.status !== 'routing') return false;
  for (const other of all) {
    // Parked and stranded machines are not active traffic participants.
    if (other.id === self.id || other.status === 'idle' || other.status === 'offline') continue;
    const dx = self.position.x - other.position.x;
    const dz = self.position.z - other.position.z;
    if (dx * dx + dz * dz > radius * radius) continue;
    // Yield to machines that cannot move aside, and to lower ids. Yielding
    // to blocked machines as well would let two machines block each other.
    if (other.status === 'working' || other.id < self.id) {
      return true;
    }
  }
  return false;
}
