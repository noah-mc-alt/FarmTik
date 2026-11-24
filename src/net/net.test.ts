import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../core/events';
import type { TikTokInboundEvent } from '../types';
import {
  parseInboundEvent,
  TikTokBridge
} from './tiktokBridge';
import type { Transport, TransportState } from './transport';
import { WebSocketTransport } from './transport';

class FakeTransport implements Transport {
  state: TransportState = 'disconnected';
  private readonly stateListeners: Array<(state: TransportState, reason?: string) => void> = [];
  private readonly messageListeners: Array<(raw: string) => void> = [];

  async connect(): Promise<void> {
    this.state = 'connected';
    for (const listener of this.stateListeners) listener('connected');
  }
  send(): void { /* no-op in test */ }
  close(): void {
    this.state = 'disconnected';
    for (const listener of this.stateListeners) listener('disconnected');
  }
  onStateChange(listener: (state: TransportState, reason?: string) => void): () => void {
    this.stateListeners.push(listener);
    return () => { /* test lifetime is short */ };
  }
  onMessage(listener: (raw: string) => void): () => void {
    this.messageListeners.push(listener);
    return () => { /* test lifetime is short */ };
  }
  dispose(): void { this.close(); }
  emit(raw: string): void {
    for (const listener of this.messageListeners) listener(raw);
  }
}

class FakeSocket extends EventTarget {
  sent: string[] = [];
  send(data: string): void { this.sent.push(data); }
  close(): void { this.dispatchEvent(new Event('close')); }
  dirtyClose(): void { this.dispatchEvent(new Event('close')); }
  open(): void { this.dispatchEvent(new Event('open')); }
  message(raw: string): void {
    const event = new Event('message') as Event & { data: string };
    Object.assign(event, { data: raw });
    this.dispatchEvent(event);
  }
}

const validEvent: TikTokInboundEvent = {
  kind: 'gift',
  viewerId: 'viewer-1',
  displayName: 'Miso',
  value: 5
};

describe('parseInboundEvent', () => {
  it('accepts valid frames and rejects malformed ones', () => {
    expect(parseInboundEvent(JSON.stringify(validEvent))).toEqual({ ok: true, event: validEvent });
    expect(parseInboundEvent('not json').ok).toBe(false);
    expect(parseInboundEvent(JSON.stringify({ ...validEvent, kind: 'hack' })).ok).toBe(false);
    expect(parseInboundEvent(JSON.stringify({ ...validEvent, viewerId: '' })).ok).toBe(false);
    expect(parseInboundEvent(JSON.stringify({ ...validEvent, value: '5' })).ok).toBe(false);
  });
});

describe('TikTokBridge', () => {
  it('reports truthful disconnected state and requires configuration', async () => {
    const bus = new EventBus();
    const bridge = new TikTokBridge(bus, {});
    expect(bridge.status.state).toBe('disconnected');
    expect(bridge.status.configured).toBe(false);
    await expect(bridge.connect()).rejects.toThrow('not configured');
    expect(bridge.status.state).toBe('disconnected');
  });

  it('emits only validated events and degrades after repeated invalid frames', async () => {
    const bus = new EventBus();
    const transport = new FakeTransport();
    const received = vi.fn();
    const rejected = vi.fn();
    bus.on('viewer.eventReceived', received);
    bus.on('viewer.eventRejected', rejected);
    const bridge = new TikTokBridge(bus, {
      url: 'wss://example.invalid/feed',
      transport,
      maxRejectedEvents: 2
    });
    expect(bridge.status.state).toBe('disconnected');
    await bridge.connect();
    expect(bridge.status.state).toBe('connected');

    transport.emit(JSON.stringify(validEvent));
    expect(received).toHaveBeenCalledWith(validEvent, expect.anything());
    transport.emit('{"kind":"chat"}');
    expect(rejected).toHaveBeenCalledTimes(1);
    expect(bridge.status.state).toBe('connected');
    transport.emit('{broken');
    expect(bridge.status.state).toBe('degraded');

    bridge.disconnect();
    expect(bridge.status.state).toBe('disconnected');
    bridge.dispose();
  });
});

describe('WebSocketTransport', () => {
  it('maps real socket lifecycle to honest connection states', async () => {
    const socket = new FakeSocket();
    const transport = new WebSocketTransport(() => socket as unknown as WebSocket);
    const states: TransportState[] = [];
    transport.onStateChange((state) => states.push(state));
    const messages: string[] = [];
    transport.onMessage((raw) => messages.push(raw));
    expect(transport.state).toBe('disconnected');

    const connecting = transport.connect('wss://example.invalid/feed');
    expect(transport.state).toBe('connecting');
    socket.open();
    await connecting;
    expect(transport.state).toBe('connected');
    socket.message(JSON.stringify(validEvent));
    expect(messages).toEqual([JSON.stringify(validEvent)]);
    expect(() => transport.send('hello')).not.toThrow();
    expect(socket.sent).toEqual(['hello']);

    socket.dirtyClose();
    expect(transport.state).toBe('degraded');
    expect(states).toEqual(['connecting', 'connected', 'degraded']);
    transport.dispose();
  });
});
