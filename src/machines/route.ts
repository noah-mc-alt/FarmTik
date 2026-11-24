import type { Vec3 } from '../types';
import type { MachineState } from './types';

export function distance(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Deterministic Manhattan route: first match X along the current Z, then
 * finish at the target. With equal X the route is a single waypoint.
 */
export function planRoute(from: Vec3, to: Vec3): Vec3[] {
  const route: Vec3[] = [];
  if (Math.abs(from.x - to.x) > 1e-9) {
    route.push({ x: to.x, y: from.y, z: from.z });
  }
  route.push({ x: to.x, y: to.y, z: to.z });
  return route;
}

export function setRouteTo(m: MachineState, target: Vec3): void {
  m.route = planRoute(m.position, target);
  m.routeIndex = 0;
}

/** Move up to `distanceBudget` along the route. True once the final waypoint is reached. */
export function advanceRoute(m: MachineState, distanceBudget: number, arrivalRadius: number): boolean {
  let budget = Math.max(0, distanceBudget);
  while (m.routeIndex < m.route.length) {
    const waypoint = m.route[m.routeIndex];
    const remaining = distance(m.position, waypoint);
    if (remaining <= arrivalRadius) {
      m.routeIndex += 1;
      continue;
    }
    const step = Math.min(remaining, budget);
    const t = step / remaining;
    m.position = {
      x: m.position.x + (waypoint.x - m.position.x) * t,
      y: m.position.y + (waypoint.y - m.position.y) * t,
      z: m.position.z + (waypoint.z - m.position.z) * t,
    };
    budget -= step;
    if (budget <= 1e-9) break;
  }
  if (m.routeIndex >= m.route.length) {
    m.route = [];
    m.routeIndex = 0;
    return true;
  }
  return false;
}

export function isAt(m: MachineState, target: Vec3, radius: number): boolean {
  return distance(m.position, target) <= radius;
}
