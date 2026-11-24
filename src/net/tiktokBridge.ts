import type { GameEventBus } from '../core/events';
import type { TikTokInboundEvent } from '../types';
import type { Transport, TransportState } from './transport';
import { WebSocketTransport } from './transport';

export type TikTokConnectionState = TransportState;

export interface TikTokBridgeStatus {
  state: TikTokConnectionState;
  configured: boolean;
  reason?: string;
  connectedAtMs?: number;
  lastEventAtMs?: number;
  rejectedEvents: number;
}

export interface TikTokBridgeConfig {
  /** Leave unset to stay truthfully disconnected. No default demo feed exists. */
  url?: string;
  transport?: Transport;
  connectOnStart?: boolean;
  maxRejectedEvents?: number;
}

export interface TikTokBridgeApi {
  readonly status: TikTokBridgeStatus;
  connect(): Promise<void>;
  disconnect(): void;
  onStatusChange(listener: (status: TikTokBridgeStatus) => void): () => void;
  dispose(): void;
}

const KINDS = new Set(['chat', 'gift', 'follow', 'like']);

export function parseInboundEvent(
  raw: string
): { ok: true; event: TikTokInboundEvent } | { ok: false; reason: string } {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'invalid JSON' };
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, reason: 'expected an object' };
  }
  const record = value as Record<string, unknown>;
  const kind = record.kind;
  const viewerId = record.viewerId;
  const displayName = record.displayName;
  if (typeof kind !== 'string' || !KINDS.has(kind)) return { ok: false, reason: 'unknown event kind' };
  if (typeof viewerId !== 'string' || viewerId.trim() === '') return { ok: false, reason: 'missing viewerId' };
  if (typeof displayName !== 'string' || displayName.trim() === '') {
    return { ok: false, reason: 'missing displayName' };
  }
  if (record.value !== undefined && (typeof record.value !== 'number' || !Number.isFinite(record.value))) {
    return { ok: false, reason: 'invalid value' };
  }
  const rawMessage = record.message ?? record.text;
  if (rawMessage !== undefined && typeof rawMessage !== 'string') {
    return { ok: false, reason: 'invalid message' };
  }
  return {
    ok: true,
    event: {
      kind: kind as TikTokInboundEvent['kind'],
      viewerId,
      displayName,
      ...(typeof rawMessage === 'string' && rawMessage.trim() ? { message: rawMessage.trim() } : {}),
      ...(typeof record.value === 'number' ? { value: record.value } : {})
    }
  };
}

/** Translates validated socket frames into typed events. Never fakes a live feed. */
export class TikTokBridge implements TikTokBridgeApi {
  private transport: Transport | null;
  private current: TikTokBridgeStatus;
  private readonly statusListeners = new Set<(status: TikTokBridgeStatus) => void>();
  private readonly maxRejectedEvents: number;

  constructor(
    private readonly bus: GameEventBus,
    private readonly config: TikTokBridgeConfig = {},
    private readonly now: () => number = () => Date.now()
  ) {
    this.transport = config.transport ?? null;
    this.maxRejectedEvents = config.maxRejectedEvents ?? 5;
    this.current = {
      state: 'disconnected',
      configured: Boolean(config.url?.trim()),
      ...(config.url?.trim() ? { reason: 'not connected' } : { reason: 'not configured' }),
      rejectedEvents: 0
    };
    if (config.connectOnStart && this.current.configured) {
      void this.connect().catch(() => {
        // Status already carries the failure; connect() is safe to call again.
      });
    }
  }

  get status(): TikTokBridgeStatus { return { ...this.current }; }

  async connect(): Promise<void> {
    const url = this.config.url?.trim();
    if (!url) {
      this.setStatus('disconnected', 'not configured');
      throw new Error('TikTok bridge URL is not configured');
    }
    if (this.current.state === 'connected' || this.current.state === 'connecting') return;

    const transport = this.config.transport ?? new WebSocketTransport();
    this.transport = transport;
    transport.onStateChange((state, reason) => {
      if (state === 'connected') {
        this.setStatus('connected', undefined, this.now());
      } else if (state === 'connecting') {
        this.setStatus('connecting', reason);
      } else if (state === 'degraded') {
        this.setStatus('degraded', reason ?? 'transport degraded');
      } else {
        this.setStatus('disconnected', reason ?? 'disconnected');
      }
    });
    transport.onMessage((raw) => this.handleMessage(raw));

    this.setStatus('connecting', 'connecting');
    try {
      await transport.connect(url);
      this.setStatus('connected', undefined, this.now());
    } catch (error) {
      this.setStatus('degraded', `connection failed: ${String(error)}`);
      throw error;
    }
  }

  disconnect(): void {
    this.transport?.close();
    this.setStatus('disconnected', 'disconnected by user');
  }

  onStatusChange(listener: (status: TikTokBridgeStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  dispose(): void {
    this.disconnect();
    this.statusListeners.clear();
  }

  private handleMessage(raw: string): void {
    const parsed = parseInboundEvent(raw);
    if (parsed.ok) {
      this.current = {
        ...this.current,
        lastEventAtMs: this.now()
      };
      this.bus.emit('viewer.eventReceived', parsed.event);
      return;
    }

    const rejectedEvents = this.current.rejectedEvents + 1;
    this.current = { ...this.current, rejectedEvents };
    this.bus.emit('viewer.eventRejected', { reason: parsed.reason });
    if (rejectedEvents >= this.maxRejectedEvents) {
      this.setStatus('degraded', `${rejectedEvents} invalid inbound frames`);
    }
  }

  private setStatus(
    state: TikTokConnectionState,
    reason?: string,
    connectedAtMs?: number
  ): void {
    const next: TikTokBridgeStatus = {
      ...this.current,
      state,
      configured: this.current.configured,
      ...(reason === undefined ? {} : { reason }),
      ...(connectedAtMs === undefined ? {} : { connectedAtMs }),
      ...(state !== 'connected' ? { connectedAtMs: undefined } : {})
    };
    this.current = next;
    for (const listener of [...this.statusListeners]) {
      try {
        listener({ ...next });
      } catch (error) {
        console.error('[FarmTik] bridge status listener failed', error);
      }
    }
  }
}
