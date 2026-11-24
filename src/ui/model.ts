/** UI-local view models. No runtime imports from game modules. */
import type { TikTokInboundEvent } from '../types';

export type ConnectionStatus = 'connected' | 'degraded' | 'disconnected';

export type ViewerEffect = 'boost' | 'delivery' | 'confetti';

export type Job = 'cultivate' | 'seed' | 'harvest';

export interface ViewerProfile {
  id: string;
  name: string;
  lastKind: TikTokInboundEvent['kind'];
  interactions: number;
  totalValue: number;
  lastSeenMs: number;
}
