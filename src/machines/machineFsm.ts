import type { MachineStatus } from '../types';
import { consumeFuel, isFull, needsRefuel, refuelStep } from './fuel';
import { advanceRoute, distance, isAt, setRouteTo } from './route';
import type { MachinePeer, MachineState, MachineStepContext, MachineStepResult } from './types';

function setStatus(m: MachineState, next: MachineStatus, result: MachineStepResult): void {
  if (m.status !== next) {
    m.status = next;
    result.statusChanged = next;
  }
}

function divertToRefuel(m: MachineState, ctx: MachineStepContext): void {
  m.resumeIntent = m.intent;
  m.intent = 'refuel';
  setRouteTo(m, ctx.config.station);
}

function moveBudget(m: MachineState, ctx: MachineStepContext): number {
  const boost = ctx.timeMs < m.boostUntilMs ? 1.5 : 1;
  return ctx.config.speedUnitsPerMs * ctx.dtMs * boost;
}

/** Tractor / seeder / harvester: route to the field, then perform the job. */
function stepPrimary(m: MachineState, ctx: MachineStepContext, result: MachineStepResult): void {
  if (m.status === 'idle') return;

  if (m.status === 'routing') {
    consumeFuel(m, ctx.config.routeFuelPerMs, ctx.dtMs);
    if (m.fuel <= 0) {
      setStatus(m, 'offline', result);
      return;
    }
    if (m.intent !== 'refuel' && needsRefuel(m, ctx.config)) {
      divertToRefuel(m, ctx);
      return;
    }
    if (advanceRoute(m, moveBudget(m, ctx), ctx.config.arrivalRadius)) {
      if (m.intent === 'refuel') setStatus(m, 'refueling', result);
      else if (m.intent === 'job' && m.jobId) setStatus(m, 'working', result);
      else setStatus(m, 'idle', result);
    }
    return;
  }

  if (m.status === 'working') {
    const jobId = m.jobId;
    if (!jobId) {
      setStatus(m, 'idle', result);
      return;
    }
    if (needsRefuel(m, ctx.config)) {
      divertToRefuel(m, ctx);
      setStatus(m, 'routing', result);
      return;
    }
    consumeFuel(m, ctx.config.workFuelPerMs, ctx.dtMs);
    if (m.fuel <= 0) {
      setStatus(m, 'offline', result);
      return;
    }
    const target = ctx.targetForJob(jobId);
    if (target) {
      setRouteTo(m, target);
      advanceRoute(m, moveBudget(m, ctx), ctx.config.arrivalRadius);
    }
    const duration = Math.max(1, ctx.durationForJob(jobId));
    const previous = ctx.progressForJob(jobId) ?? 0;
    const next = Math.min(1, previous + ctx.dtMs / duration);
    ctx.onJobProgress(jobId, next);
    if (next >= 1) {
      result.completedJobId = jobId;
      m.jobId = undefined;
      m.intent = 'standby';
      setStatus(m, 'idle', result);
    }
  }
}

/** Mobile tanker: refuels the lowest-fuel machine in place, self-refuels at the station. */
function stepYardRobot(m: MachineState, ctx: MachineStepContext, result: MachineStepResult): void {
  const cfg = ctx.config;

  if (m.status === 'refueling') {
    refuelStep(m, cfg, ctx.dtMs);
    if (isFull(m)) {
      m.intent = 'standby';
      m.supportTargetId = undefined;
      setStatus(m, 'idle', result);
    }
    return;
  }

  if (needsRefuel(m, cfg)) {
    if (isAt(m, cfg.station, cfg.arrivalRadius)) {
      m.intent = 'refuel';
      m.supportTargetId = undefined;
      setStatus(m, 'refueling', result);
      refuelStep(m, cfg, ctx.dtMs);
      if (isFull(m)) {
        m.intent = 'standby';
        setStatus(m, 'idle', result);
      }
      return;
    }
    m.intent = 'refuel';
    m.supportTargetId = undefined;
    setRouteTo(m, cfg.station);
    setStatus(m, 'routing', result);
    advanceRoute(m, moveBudget(m, ctx), cfg.arrivalRadius);
    consumeFuel(m, cfg.routeFuelPerMs, ctx.dtMs);
    return;
  }

  let target: MachinePeer | undefined;
  for (const peer of ctx.machines) {
    if (peer.id === m.id || peer.fuel >= cfg.lowFuelThreshold) continue;
    if (
      !target ||
      peer.fuel < target.fuel ||
      (peer.fuel === target.fuel && peer.id < target.id)
    ) {
      target = peer;
    }
  }

  if (!target) {
    if (m.status !== 'idle') {
      m.supportTargetId = undefined;
      m.intent = 'standby';
      setStatus(m, 'idle', result);
    }
    return;
  }

  if (m.supportTargetId !== target.id) {
    m.supportTargetId = target.id;
    m.intent = 'job';
    setRouteTo(m, target.position);
    setStatus(m, 'routing', result);
  }

  if (isAt(m, target.position, cfg.arrivalRadius + 0.8)) {
    setStatus(m, 'working', result);
    ctx.refuelPeer(target.id, cfg.refuelRatePerMs * ctx.dtMs);
    consumeFuel(m, cfg.workFuelPerMs * 0.5, ctx.dtMs);
  } else {
    setRouteTo(m, target.position);
    advanceRoute(m, moveBudget(m, ctx), cfg.arrivalRadius);
    consumeFuel(m, cfg.routeFuelPerMs, ctx.dtMs);
    setStatus(m, 'routing', result);
  }
}

/** Harvester support: follows the nearest active harvester, then unloads at the station. */
function stepTrailer(m: MachineState, ctx: MachineStepContext, result: MachineStepResult): void {
  const cfg = ctx.config;

  if (m.status === 'refueling') {
    refuelStep(m, cfg, ctx.dtMs);
    if (isFull(m)) {
      m.intent = 'standby';
      setStatus(m, 'idle', result);
    }
    return;
  }

  if (needsRefuel(m, cfg) && m.intent !== 'refuel' && m.intent !== 'unload') {
    m.intent = 'refuel';
    m.supportTargetId = undefined;
    setRouteTo(m, cfg.station);
    setStatus(m, 'routing', result);
  }

  if (m.intent === 'refuel') {
    advanceRoute(m, moveBudget(m, ctx), cfg.arrivalRadius);
    consumeFuel(m, cfg.routeFuelPerMs, ctx.dtMs);
    if (isAt(m, cfg.station, cfg.arrivalRadius)) {
      setStatus(m, 'refueling', result);
    } else {
      setStatus(m, 'routing', result);
    }
    return;
  }

  if (m.intent === 'unload') {
    if (isAt(m, cfg.station, cfg.arrivalRadius + 0.5)) {
      setStatus(m, 'working', result);
      const amount = Math.min(m.cargo, 0.02 * ctx.dtMs);
      if (amount > 0) {
        ctx.onCargoDelivered(amount);
        m.cargo -= amount;
      }
      m.fuel = Math.min(100, m.fuel + cfg.refuelRatePerMs * ctx.dtMs);
      if (m.cargo <= 1e-6) {
        m.cargo = 0;
        m.intent = 'standby';
        setStatus(m, 'idle', result);
      }
    } else {
      setRouteTo(m, cfg.station);
      advanceRoute(m, moveBudget(m, ctx), cfg.arrivalRadius);
      consumeFuel(m, cfg.routeFuelPerMs, ctx.dtMs);
      setStatus(m, 'routing', result);
    }
    return;
  }

  let harvester: MachinePeer | undefined;
  for (const peer of ctx.machines) {
    if (peer.kind !== 'harvester' || !peer.jobId) continue;
    if (!harvester || distance(m.position, peer.position) < distance(m.position, harvester.position)) {
      harvester = peer;
    }
  }

  if (!harvester) {
    if (m.cargo > 0) {
      m.intent = 'unload';
      setRouteTo(m, cfg.station);
      setStatus(m, 'routing', result);
    } else if (m.status !== 'idle') {
      m.supportTargetId = undefined;
      setStatus(m, 'idle', result);
    }
    return;
  }

  m.supportTargetId = harvester.id;
  m.intent = 'job';
  if (isAt(m, harvester.position, cfg.arrivalRadius + 1.2)) {
    setStatus(m, 'working', result);
    m.cargo = Math.min(20, m.cargo + 0.006 * ctx.dtMs);
    if (m.cargo >= 12) {
      m.intent = 'unload';
      setRouteTo(m, cfg.station);
      setStatus(m, 'routing', result);
    }
  } else {
    setRouteTo(m, harvester.position);
    advanceRoute(m, moveBudget(m, ctx), cfg.arrivalRadius);
    consumeFuel(m, cfg.routeFuelPerMs, ctx.dtMs);
    setStatus(m, 'routing', result);
  }
}

/** Advance one machine by one deterministic step. */
export function stepMachine(m: MachineState, ctx: MachineStepContext): MachineStepResult {
  const result: MachineStepResult = {};

  if (m.status === 'offline') {
    if (m.fuel >= ctx.config.lowFuelThreshold) {
      m.intent = 'standby';
      setStatus(m, 'idle', result);
    }
    return result;
  }

  // The simulation resolves right-of-way before stepping and clears it here.
  if (m.status === 'blocked') return result;

  if (m.status === 'refueling') {
    refuelStep(m, ctx.config, ctx.dtMs);
    if (isFull(m)) {
      if (m.resumeIntent === 'job' && m.jobId) {
        const target = ctx.targetForJob(m.jobId);
        if (target) {
          m.intent = 'job';
          setRouteTo(m, target);
          setStatus(m, 'routing', result);
        } else {
          m.intent = 'standby';
          setStatus(m, 'idle', result);
        }
      } else {
        m.intent = 'standby';
        setStatus(m, 'idle', result);
      }
    }
    return result;
  }

  if (m.kind === 'yardRobot') {
    stepYardRobot(m, ctx, result);
    return result;
  }
  if (m.kind === 'trailer') {
    stepTrailer(m, ctx, result);
    return result;
  }

  stepPrimary(m, ctx, result);
  return result;
}
