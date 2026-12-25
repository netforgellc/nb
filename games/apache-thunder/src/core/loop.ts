/**
 * Fixed-timestep simulation with render interpolation (IMPLEMENTATION_PLAN §0).
 *
 * The Pixi ticker drives frames; an accumulator drives simulation steps, so
 * physics is deterministic and frame-rate independent. Render receives an
 * `alpha` in [0,1) for interpolating between the last two sim states.
 */

export const SIM_HZ = 60;
export const SIM_DT = 1 / SIM_HZ;

/** Cap on sim steps per frame; prevents a death spiral after a long stall. */
const MAX_STEPS_PER_FRAME = 5;

export interface LoopStats {
  /** Sim steps executed on the last frame. */
  steps: number;
  /** Smoothed frames per second. */
  fps: number;
  /** True when the accumulator had to be truncated (frame took too long). */
  clamped: boolean;
}

export class GameLoop {
  private accumulator = 0;
  private fpsSmoothed = 60;

  readonly stats: LoopStats = { steps: 0, fps: 60, clamped: false };

  constructor(
    private readonly update: (dt: number) => void,
    private readonly render: (alpha: number, frameDt: number) => void,
  ) {}

  /**
   * Advance by a real elapsed time in seconds.
   * Call once per rendered frame from the Pixi ticker.
   */
  frame(elapsedSeconds: number): void {
    // Guard against tab-switch spikes and bogus first frames.
    const dt = Math.min(Math.max(elapsedSeconds, 0), 0.25);

    if (dt > 0) {
      this.fpsSmoothed += (1 / dt - this.fpsSmoothed) * 0.1;
    }

    this.accumulator += dt;

    let steps = 0;
    while (this.accumulator >= SIM_DT && steps < MAX_STEPS_PER_FRAME) {
      this.update(SIM_DT);
      this.accumulator -= SIM_DT;
      steps++;
    }

    const clamped = this.accumulator >= SIM_DT;
    if (clamped) {
      // Drop the backlog rather than accumulating unpayable debt.
      this.accumulator = 0;
    }

    this.stats.steps = steps;
    this.stats.fps = this.fpsSmoothed;
    this.stats.clamped = clamped;

    this.render(this.accumulator / SIM_DT, dt);
  }
}
