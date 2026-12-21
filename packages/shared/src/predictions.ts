/**
 * Prediction buckets and scoring (M4).
 * Buckets are ordered; "adjacent" means distance 1 in this order.
 */
export const BUCKETS = ['0-5', '6-10', '11+'] as const;
export type Bucket = (typeof BUCKETS)[number];

export const POINTS_EXACT = 10;
export const POINTS_ADJACENT = 3;

export function isBucket(value: unknown): value is Bucket {
  return typeof value === 'string' && (BUCKETS as readonly string[]).includes(value);
}

/** Map an over's total team runs (including extras) to its bucket. */
export function bucketForRuns(runs: number): Bucket {
  if (!Number.isInteger(runs) || runs < 0) throw new RangeError(`invalid runs: ${runs}`);
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function bucketDistance(a: Bucket, b: Bucket): number {
  return Math.abs(BUCKETS.indexOf(a) - BUCKETS.indexOf(b));
}

/** 10 for the right bucket, 3 for the next one, otherwise 0. */
export function pointsFor(predicted: Bucket, actual: Bucket): number {
  const d = bucketDistance(predicted, actual);
  if (d === 0) return POINTS_EXACT;
  if (d === 1) return POINTS_ADJACENT;
  return 0;
}
