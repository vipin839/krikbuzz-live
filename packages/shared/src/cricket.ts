/**
 * Pure cricket arithmetic shared by the API and the web client.
 * Everything here is deterministic and unit tested; nothing reads a clock or a database.
 */

export const BALLS_PER_OVER = 6;

/** Overs in cricket notation from legal deliveries: 15 legal balls -> "2.3". */
export function formatOvers(legalBalls: number): string {
  if (!Number.isInteger(legalBalls) || legalBalls < 0) throw new RangeError(`invalid legalBalls: ${legalBalls}`);
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

/** Runs per over, rounded to 2 dp. Uses legal balls only (wides/no-balls do not advance the over). */
export function runRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return round2((runs * BALLS_PER_OVER) / legalBalls);
}

/** Required run rate for a chase. Returns null when there is no target or no balls left. */
export function requiredRunRate(target: number | null, runs: number, ballsRemaining: number): number | null {
  if (target === null || ballsRemaining <= 0) return null;
  const needed = target - runs;
  if (needed <= 0) return 0;
  return round2((needed * BALLS_PER_OVER) / ballsRemaining);
}

export function strikeRate(runs: number, balls: number): number {
  return balls <= 0 ? 0 : round2((runs * 100) / balls);
}

export function economy(runsConceded: number, legalBalls: number): number {
  return runRate(runsConceded, legalBalls);
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
