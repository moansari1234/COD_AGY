export interface LoopConfig {
  fixedDelta?: number;       // Fixed timestep in seconds (default: 1/60 = 0.0166667)
  maxAccumulator?: number;   // Max accumulated time to prevent spiral of death (default: 0.2s)
  autoStart?: boolean;       // Start loop immediately on creation
}

export type FixedUpdateCallback = (fixedDelta: number, stepIndex: number) => void;
export type RenderUpdateCallback = (renderDelta: number, interpolationAlpha: number) => void;

/**
 * AAA High Precision Game Loop with Fixed-Step Physics Accumulator (1/60s)
 * and Render Frame Interpolation.
 * Guarantees deterministic physics ticks while providing silky-smooth render updates.
 */
export class Loop {
  public readonly fixedDelta: number;
  public readonly maxAccumulator: number;

  private onFixedUpdateCallback: FixedUpdateCallback | null = null;
  private onRenderUpdateCallback: RenderUpdateCallback | null = null;

  private isRunning = false;
  private isPaused = false;
  private animFrameId: number | null = null;

  private lastTime = 0;
  private accumulator = 0;
  private fixedStepCount = 0;

  // Performance & FPS Metrics
  public fps = 0;
  public frameTimeMs = 0;
  public averageFps = 60;
  private frameCounter = 0;
  private fpsTimer = 0;

  // Bound RAF function to prevent per-frame closure allocations
  private readonly boundTick: (now: number) => void;

  constructor(config: LoopConfig = {}) {
    this.fixedDelta = config.fixedDelta ?? 1.0 / 60.0;
    this.maxAccumulator = config.maxAccumulator ?? 0.2; // Max 12 physics substeps to recover from spikes
    this.boundTick = this.tick.bind(this);

    if (config.autoStart) {
      this.start();
    }
  }

  /**
   * Register the fixed-timestep physics callback (runs at exact 60Hz intervals).
   */
  public onFixedUpdate(callback: FixedUpdateCallback): this {
    this.onFixedUpdateCallback = callback;
    return this;
  }

  /**
   * Register the variable-timestep render update callback (runs every RAF frame with interpolation alpha).
   */
  public onRenderUpdate(callback: RenderUpdateCallback): this {
    this.onRenderUpdateCallback = callback;
    return this;
  }

  /**
   * Start or resume the game loop.
   */
  public start(): void {
    if (this.isRunning) return;

    this.isRunning = true;
    this.isPaused = false;
    this.lastTime = performance.now();
    this.accumulator = 0;
    this.fpsTimer = this.lastTime;
    this.frameCounter = 0;

    this.animFrameId = requestAnimationFrame(this.boundTick);
  }

  /**
   * Stop the game loop completely.
   */
  public stop(): void {
    if (!this.isRunning) return;

    this.isRunning = false;
    if (this.animFrameId !== null) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }

  /**
   * Pause execution of ticks without clearing state.
   */
  public pause(): void {
    this.isPaused = true;
  }

  /**
   * Resume paused execution.
   */
  public resume(): void {
    if (this.isPaused) {
      this.isPaused = false;
      this.lastTime = performance.now(); // Reset time to avoid large delta burst
    }
  }

  /**
   * Step a specific number of fixed physics ticks (useful for deterministic tests & replay).
   */
  public step(steps = 1): void {
    for (let i = 0; i < steps; i++) {
      if (this.onFixedUpdateCallback) {
        this.onFixedUpdateCallback(this.fixedDelta, this.fixedStepCount);
      }
      this.fixedStepCount++;
    }
  }

  /**
   * Hot path animation loop tick with zero object allocations.
   */
  private tick(now: number): void {
    if (!this.isRunning) return;

    this.animFrameId = requestAnimationFrame(this.boundTick);

    if (this.isPaused) {
      this.lastTime = now;
      return;
    }

    // Compute delta time in seconds
    let dt = (now - this.lastTime) * 0.001;
    this.lastTime = now;
    this.frameTimeMs = dt * 1000;

    // Guard against negative delta or extreme spikes (e.g. background tab)
    if (dt < 0) dt = 0;
    if (dt > this.maxAccumulator) dt = this.maxAccumulator;

    // Accumulate time for fixed timestep physics
    this.accumulator += dt;

    // Execute deterministic fixed-step updates
    while (this.accumulator >= this.fixedDelta) {
      if (this.onFixedUpdateCallback) {
        this.onFixedUpdateCallback(this.fixedDelta, this.fixedStepCount);
      }
      this.accumulator -= this.fixedDelta;
      this.fixedStepCount++;
    }

    // Compute render interpolation alpha [0.0, 1.0)
    const interpolationAlpha = this.accumulator / this.fixedDelta;

    // Execute render update with interpolation alpha
    if (this.onRenderUpdateCallback) {
      this.onRenderUpdateCallback(dt, interpolationAlpha);
    }

    // Track FPS metrics
    this.frameCounter++;
    if (now - this.fpsTimer >= 1000) {
      this.fps = this.frameCounter;
      this.averageFps = this.averageFps * 0.8 + this.fps * 0.2;
      this.frameCounter = 0;
      this.fpsTimer = now;
    }
  }

  /**
   * Check if loop is running.
   */
  public get active(): boolean {
    return this.isRunning && !this.isPaused;
  }
}
