export type TransportState = 'disconnected' | 'connecting' | 'connected' | 'degraded';

export interface Transport {
  readonly state: TransportState;
  connect(url: string): Promise<void>;
  send(payload: string): void;
  close(): void;
  onStateChange(listener: (state: TransportState, reason?: string) => void): () => void;
  onMessage(listener: (raw: string) => void): () => void;
  dispose(): void;
}

/**
 * Real WebSocket adapter. No reconnect loop and no simulated frames: a clean
 * close is "disconnected", an error or dirty close is "degraded".
 */
export class WebSocketTransport implements Transport {
  private socket: WebSocket | null = null;
  private expectedClose = false;
  private _state: TransportState = 'disconnected';
  private readonly stateListeners = new Set<(state: TransportState, reason?: string) => void>();
  private readonly messageListeners = new Set<(raw: string) => void>();

  constructor(
    private readonly socketFactory: (url: string) => WebSocket = (url) => new WebSocket(url)
  ) {}

  get state(): TransportState { return this._state; }

  async connect(url: string): Promise<void> {
    if (this._state === 'connected' || this._state === 'connecting') return;
    this.expectedClose = false;
    let host = 'socket';
    try {
      host = new URL(url).host || host;
    } catch {
      throw new Error('invalid websocket URL');
    }

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let socket: WebSocket;
      try {
        socket = this.socketFactory(url);
      } catch (error) {
        reject(new Error(`websocket creation failed: ${String(error)}`));
        return;
      }
      this.socket = socket;

      const settleError = (reason: string): void => {
        if (settled) return;
        settled = true;
        reject(new Error(reason));
      };

      socket.addEventListener('open', () => {
        settled = true;
        this.setState('connected');
        resolve();
      });
      socket.addEventListener('message', (event) => {
        const data = (event as MessageEvent).data;
        const raw = typeof data === 'string' ? data : String(data ?? '');
        for (const listener of [...this.messageListeners]) {
          try {
            listener(raw);
          } catch (error) {
            console.error('[FarmTik] transport message listener failed', error);
          }
        }
      });
      socket.addEventListener('error', () => {
        this.setState('degraded', 'websocket error');
        settleError('websocket error');
      });
      socket.addEventListener('close', (event) => {
        const close = event as CloseEvent;
        const clean = close.code === 1000 && close.wasClean;
        const reason = this.expectedClose || clean
          ? 'closed'
          : `unexpected close (code ${close.code})`;
        this.setState(this.expectedClose || clean ? 'disconnected' : 'degraded', reason);
        settleError(reason);
      });

      this.setState('connecting', `connecting to ${host}`);
    });
  }

  send(payload: string): void {
    if (this._state !== 'connected' || !this.socket) {
      throw new Error('cannot send while transport is not connected');
    }
    this.socket.send(payload);
  }

  close(): void {
    this.expectedClose = true;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      try {
        socket.close(1000, 'client close');
      } catch {
        // The state transition below is authoritative even if close() throws.
      }
    }
    this.setState('disconnected', 'closed by client');
  }

  onStateChange(listener: (state: TransportState, reason?: string) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  onMessage(listener: (raw: string) => void): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  dispose(): void {
    this.close();
    this.stateListeners.clear();
    this.messageListeners.clear();
  }

  private setState(state: TransportState, reason?: string): void {
    if (this._state === state && this.lastReason === reason) return;
    this._state = state;
    this.lastReason = reason;
    for (const listener of [...this.stateListeners]) {
      try {
        listener(state, reason);
      } catch (error) {
        console.error('[FarmTik] transport state listener failed', error);
      }
    }
  }

  private lastReason: string | undefined;
}
