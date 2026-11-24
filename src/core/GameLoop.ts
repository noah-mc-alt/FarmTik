export interface GameLoopOptions {
  /** Fixed simulation step in milliseconds. Default: 50 ms (20 Hz). */
  stepMs?: number;
  /** Called once per fixed simulation step. */
  onFixedStep: (dtMs: number, simulatedAtMs: number) => void;
  /** Called once per rendered frame. alpha is the interpolation fraction. */
  onRender: (alpha: number, frameMs: number) => void;
  /** Injectable clock and scheduler keep the loop deterministic in tests. */
  now?: () => number;
  raf?: (callback: (nowMs: number) => void) => number;
  caf?: (handle: number) => void;
  /** Longest frame delta processed, to avoid spiral-of-death catch-up. */
  maxFrameMs?: number;
  maxStepsPerFrame?: number;
  onLag?: (skippedSteps: number) => void;
}

/**
 * Fixed-step simulation at 20 Hz with requestAnimationFrame rendering.
 * The loop owns the simulated clock; persistence seeds it via setSimulatedAtMs.
 */
export class GameLoop {
  readonly stepMs: number;
  private readonly maxFrameMs: number;
  private readonly maxStepsPerFrame: number;
  private readonly now: () => number;
  private readonly raf: (callback: (nowMs: number) => void) => number;
  private readonly caf: (handle: number) => void;
  private readonly onFixedStep: (dtMs: number, simulatedAtMs: number) => void;
  private readonly onRender: (alpha: number, frameMs: number) => void;
  private readonly onLag?: (skippedSteps: number) => void;

  private running = false;
  private _paused = false;
  private _simulatedAtMs = 0;
  private lastRealMs = 0;
  private accumulatedMs = 0;
  private frameHandle: number | null = null;
  private totalSteps = 0;
  private totalFrames = 0;

  constructor(options: GameLoopOptions) {
    this.stepMs = options.stepMs ?? 50;
    if (!Number.isFinite(this.stepMs) || this.stepMs <= 0) {
      throw new Error('stepMs must be a positive finite number');
    }
    this.maxFrameMs = options.maxFrameMs ?? this.stepMs * 5;
    this.maxStepsPerFrame = options.maxStepsPerFrame ?? 5;
    this.now = options.now ?? (() => performance.now());
    this.raf = options.raf ?? ((callback) =>
      typeof globalThis.requestAnimationFrame === 'function'
        ? globalThis.requestAnimationFrame(callback)
        : 0
    );
    this.caf = options.caf ?? ((handle) => {
      if (typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(handle);
      }
    });
    this.onFixedStep = options.onFixedStep;
    this.onRender = options.onRender;
    this.onLag = options.onLag;
  }

  get isRunning(): boolean { return this.running; }
  get paused(): boolean { return this._paused; }
  get simulatedAtMs(): number { return this._simulatedAtMs; }
  get stats(): Readonly<{ steps: number; frames: number; accumulatedMs: number }> {
    return { steps: this.totalSteps, frames: this.totalFrames, accumulatedMs: this.accumulatedMs };
  }

  setSimulatedAtMs(simulatedAtMs: number): void {
    if (!Number.isFinite(simulatedAtMs)) throw new Error('simulatedAtMs must be finite');
    this._simulatedAtMs = simulatedAtMs;
    this.accumulatedMs = 0;
  }

  setPaused(paused: boolean): void {
    if (this._paused === paused) return;
    this._paused = paused;
    if (!paused) this.lastRealMs = this.now();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastRealMs = this.now();
    this.accumulatedMs = 0;
    this.schedule();
  }

  stop(): void {
    this.running = false;
    if (this.frameHandle !== null) {
      this.caf(this.frameHandle);
      this.frameHandle = null;
    }
  }

  /** Advance the simulation/render by a frame ending at nowMs. Public for tests. */
  tick(nowMs: number): void {
    if (!this.running) return;
    const deltaMs = Math.min(Math.max(nowMs - this.lastRealMs, 0), this.maxFrameMs);
    this.lastRealMs = nowMs;
    this.totalFrames += 1;

    if (!this._paused) {
      this.accumulatedMs += deltaMs;
      let steps = 0;
      while (this.accumulatedMs >= this.stepMs && steps < this.maxStepsPerFrame) {
        this._simulatedAtMs += this.stepMs;
        this.accumulatedMs -= this.stepMs;
        steps += 1;
        this.totalSteps += 1;
        this.onFixedStep(this.stepMs, this._simulatedAtMs);
      }
      const pendingSteps = Math.floor(this.accumulatedMs / this.stepMs);
      if (pendingSteps > 0) {
        this.accumulatedMs -= pendingSteps * this.stepMs;
        this.onLag?.(pendingSteps);
      }
    }

    this.onRender(this.accumulatedMs / this.stepMs, deltaMs);
  }

  private schedule(): void {
    this.frameHandle = this.raf((nowMs) => {
      if (!this.running) return;
      this.frameHandle = null;
      this.tick(nowMs);
      this.schedule();
    });
  }
}
