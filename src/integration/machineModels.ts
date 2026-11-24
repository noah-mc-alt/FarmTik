/** Which Blender vehicle a freshly joined viewer drives. */
import type { CropKind } from '../types';
import type { FarmModelName } from './blenderModels';

export type JoinJob = 'cultivate' | 'seed' | 'harvest';

export function modelForJoin(crop: CropKind, job: JoinJob): FarmModelName {
  return crop === 'corn' && job === 'harvest' ? 'Chopper' : 'Tractor';
}
