import type { Logger } from '../utils/logger.js';
import type { CommentaryService } from '../modules/ai/commentary.js';
import type { SummaryService } from '../modules/ai/summary.js';
import type { PushService } from '../modules/push/push.service.js';
import type { PredictionService } from '../modules/predictions/prediction.service.js';
import type { ForcedOutcome } from './engine.js';
import type { BowlOutcome, SimulatorService } from './service.js';

/**
 * What happens around one ball. The commit is the only synchronous step; everything after it
 * (publish, commentary, prediction scoring, innings summary) runs off the live path.
 */
export class BallPipeline {
  constructor(
    private sim: SimulatorService,
    private deps: {
      kickRelay: () => void;
      predictions: PredictionService;
      commentary: CommentaryService;
      summaries: SummaryService;
      push: PushService;
      log: Logger;
    },
  ) {}

  async bowl(matchId: string, forced?: ForcedOutcome): Promise<BowlOutcome> {
    const out = await this.sim.bowlNext(matchId, forced);
    this.deps.kickRelay(); // publish the ball now
    this.deps.commentary.enqueue(out.ball); // AI line follows later as its own message
    if (out.ball.wicket) {
      void this.deps.push.notifyWicket(out.ball).catch((err) => this.deps.log.warn({ err }, 'wicket alerts failed'));
    }
    if (out.completedOverId !== null) {
      void this.deps.predictions
        .scoreOver(out.completedOverId)
        .then(() => this.deps.kickRelay())
        .catch((err) => this.deps.log.error({ err }, 'prediction scoring failed (will be retried at startup)'));
    }
    void this.deps.summaries.onBall(out.ball).catch((err) => this.deps.log.warn({ err }, 'innings summaries could not be rewritten'));
    if (out.completedInningsId !== null) {
      void this.deps.summaries
        .generate(out.completedInningsId)
        .catch((err) => this.deps.log.error({ err }, 'innings summary failed'));
    }
    return out;
  }
}

/** Bowls on a fixed cadence (drift-free: schedules from the planned time, not from "now"). */
export class SimulatorRunner {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private planned = 0;
  lastBallAt: Date | null = null;
  errors = 0;

  constructor(
    private pipeline: BallPipeline,
    private matchId: string,
    private intervalMs: number,
    private log: Logger,
  ) {}

  get active() {
    return this.running;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.planned = Date.now() + this.intervalMs;
    this.schedule();
    this.log.info({ intervalMs: this.intervalMs }, 'simulator started');
  }

  private schedule() {
    if (!this.running) return;
    const delay = Math.max(0, this.planned - Date.now());
    this.timer = setTimeout(() => void this.tick(), delay);
  }

  private async tick() {
    try {
      await this.pipeline.bowl(this.matchId);
      this.lastBallAt = new Date();
    } catch (err) {
      this.errors += 1;
      this.log.error({ err }, 'simulator tick failed');
    }
    // If a tick overran (slow DB), do not try to "catch up" with a burst of balls.
    this.planned = Math.max(this.planned + this.intervalMs, Date.now() + 50);
    this.schedule();
  }

  stop() {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
