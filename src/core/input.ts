export type InputAction =
  | 'forward'
  | 'backward'
  | 'left'
  | 'right'
  | 'accelerate'
  | 'brake'
  | 'interact'
  | 'togglePause'
  | 'toggleDashboard'
  | 'toggleSettings'
  | 'quickSave'
  | 'quickLoad'
  | 'cameraUp'
  | 'cameraDown'
  | 'cameraReset';

export type InputBindings = Readonly<Record<InputAction, readonly string[]>>;

export const DEFAULT_BINDINGS: InputBindings = Object.freeze({
  forward: ['KeyW'],
  backward: ['KeyS'],
  left: ['KeyA'],
  right: ['KeyD'],
  accelerate: ['ShiftLeft', 'ShiftRight'],
  brake: ['Space'],
  interact: ['KeyE'],
  togglePause: ['KeyP'],
  toggleDashboard: ['Tab'],
  toggleSettings: ['KeyO'],
  quickSave: ['KeyK'],
  quickLoad: ['KeyL'],
  cameraUp: ['ArrowUp'],
  cameraDown: ['ArrowDown'],
  cameraReset: ['KeyC']
});

export interface InputActionMap {
  readonly attached: boolean;
  attach(): boolean;
  detach(): void;
  isDown(action: InputAction): boolean;
  /** Returns true once per key press; the edge is consumed. */
  wasPressed(action: InputAction): boolean;
  wasReleased(action: InputAction): boolean;
  onPress(action: InputAction, listener: () => void): () => void;
  onRelease(action: InputAction, listener: () => void): () => void;
  setBindings(bindings: Partial<InputBindings>): void;
  getBindings(): InputBindings;
  endFrame(): void;
  clear(): void;
  dispose(): void;
}

function defaultTarget(): EventTarget | null {
  try {
    return globalThis.window ?? globalThis.document ?? null;
  } catch {
    return null;
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

/** Keyboard action map using KeyboardEvent.code, so layout does not change bindings. */
export class KeyboardActionMap implements InputActionMap {
  private readonly target: EventTarget | null;
  private bindings: InputBindings;
  private reverse = new Map<string, Set<InputAction>>();
  private readonly down = new Set<InputAction>();
  private readonly pressed = new Set<InputAction>();
  private readonly released = new Set<InputAction>();
  private readonly pressListeners = new Map<InputAction, Set<() => void>>();
  private readonly releaseListeners = new Map<InputAction, Set<() => void>>();
  private _attached = false;

  constructor(options: { bindings?: Partial<InputBindings>; target?: EventTarget | null } = {}) {
    this.target = options.target === undefined ? defaultTarget() : options.target;
    this.bindings = { ...DEFAULT_BINDINGS, ...(options.bindings ?? {}) };
    this.rebuildReverse();
  }

  get attached(): boolean { return this._attached; }

  attach(): boolean {
    if (this._attached || !this.target) return false;
    this.target.addEventListener('keydown', this.handleKeyDown as EventListener);
    this.target.addEventListener('keyup', this.handleKeyUp as EventListener);
    this._attached = true;
    return true;
  }

  detach(): void {
    if (!this._attached || !this.target) return;
    this.target.removeEventListener('keydown', this.handleKeyDown as EventListener);
    this.target.removeEventListener('keyup', this.handleKeyUp as EventListener);
    this._attached = false;
    this.clear();
  }

  isDown(action: InputAction): boolean { return this.down.has(action); }

  wasPressed(action: InputAction): boolean {
    if (!this.pressed.has(action)) return false;
    this.pressed.delete(action);
    return true;
  }

  wasReleased(action: InputAction): boolean {
    if (!this.released.has(action)) return false;
    this.released.delete(action);
    return true;
  }

  onPress(action: InputAction, listener: () => void): () => void {
    return this.addListener(this.pressListeners, action, listener);
  }

  onRelease(action: InputAction, listener: () => void): () => void {
    return this.addListener(this.releaseListeners, action, listener);
  }

  setBindings(bindings: Partial<InputBindings>): void {
    this.bindings = { ...this.bindings, ...bindings };
    this.rebuildReverse();
    this.clear();
  }

  getBindings(): InputBindings { return { ...this.bindings }; }

  endFrame(): void {
    this.pressed.clear();
    this.released.clear();
  }

  clear(): void {
    this.down.clear();
    this.pressed.clear();
    this.released.clear();
  }

  dispose(): void {
    this.detach();
    this.pressListeners.clear();
    this.releaseListeners.clear();
  }

  private addListener(
    map: Map<InputAction, Set<() => void>>,
    action: InputAction,
    listener: () => void
  ): () => void {
    let bucket = map.get(action);
    if (!bucket) {
      bucket = new Set();
      map.set(action, bucket);
    }
    bucket.add(listener);
    return () => {
      bucket?.delete(listener);
      if (bucket?.size === 0) map.delete(action);
    };
  }

  private rebuildReverse(): void {
    this.reverse.clear();
    for (const [action, codes] of Object.entries(this.bindings) as [InputAction, readonly string[]][]) {
      for (const code of codes) {
        let actions = this.reverse.get(code);
        if (!actions) {
          actions = new Set<InputAction>();
          this.reverse.set(code, actions);
        }
        actions.add(action);
      }
    }
  }

  private readonly handleKeyDown = (event: Event): void => {
    const key = event as KeyboardEvent;
    if (isTypingTarget(key.target)) return;
    const actions = this.reverse.get(key.code);
    if (!actions) return;
    for (const action of actions) {
      const wasDown = this.down.has(action);
      this.down.add(action);
      if (!wasDown && !key.repeat) {
        this.pressed.add(action);
        this.notify(this.pressListeners, action);
      }
    }
  };

  private readonly handleKeyUp = (event: Event): void => {
    const key = event as KeyboardEvent;
    if (isTypingTarget(key.target)) return;
    const actions = this.reverse.get(key.code);
    if (!actions) return;
    for (const action of actions) {
      if (this.down.delete(action)) {
        this.released.add(action);
        this.notify(this.releaseListeners, action);
      }
    }
  };

  private notify(map: Map<InputAction, Set<() => void>>, action: InputAction): void {
    for (const listener of [...(map.get(action) ?? [])]) {
      try {
        listener();
      } catch (error) {
        console.error(`[FarmTik] input listener for "${action}" failed`, error);
      }
    }
  }
}
