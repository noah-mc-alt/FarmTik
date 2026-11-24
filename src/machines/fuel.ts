import type { MachineConfig, MachineState } from './types';

export function consumeFuel(m: MachineState, ratePerMs: number, dtMs: number): void {
  m.fuel = Math.max(0, m.fuel - ratePerMs * dtMs);
}

export function refuelStep(m: MachineState, cfg: MachineConfig, dtMs: number): void {
  m.fuel = Math.min(100, m.fuel + cfg.refuelRatePerMs * dtMs);
}

export function needsRefuel(m: MachineState, cfg: MachineConfig): boolean {
  return m.fuel < cfg.lowFuelThreshold;
}

export function isFull(m: MachineState): boolean {
  return m.fuel >= 100 - 1e-6;
}
