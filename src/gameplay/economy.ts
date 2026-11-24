import type { CropKind } from '../types';
import type { EconomyConfig, JobKind } from './types';

export const DEFAULT_ECONOMY: EconomyConfig = {
  jobRewards: { cultivate: 5, seed: 5, harvest: 0 },
  cropYield: { wheat: 40, corn: 60, grass: 25 },
  refuelCost: 2,
};

export function harvestValue(crop: CropKind, economy: EconomyConfig): number {
  return economy.cropYield[crop];
}

export function jobReward(kind: JobKind, economy: EconomyConfig): number {
  return economy.jobRewards[kind];
}
