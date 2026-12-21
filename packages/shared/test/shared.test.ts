import { describe, expect, it } from 'vitest';
import { bucketForRuns, formatOvers, pointsFor, requiredRunRate, runRate } from '../src/index.js';

describe('formatOvers', () => {
  it('counts legal balls only', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(15)).toBe('2.3');
    expect(formatOvers(120)).toBe('20.0');
  });
  it('rejects invalid input', () => {
    expect(() => formatOvers(-1)).toThrow();
    expect(() => formatOvers(1.5)).toThrow();
  });
});

describe('runRate', () => {
  it('is runs per 6 legal balls', () => {
    expect(runRate(0, 0)).toBe(0);
    expect(runRate(10, 6)).toBe(10);
    expect(runRate(47, 39)).toBe(7.23);
  });
  it('required run rate', () => {
    expect(requiredRunRate(null, 10, 30)).toBeNull();
    expect(requiredRunRate(150, 100, 30)).toBe(10);
    expect(requiredRunRate(150, 160, 30)).toBe(0);
    expect(requiredRunRate(150, 100, 0)).toBeNull();
  });
});

describe('prediction buckets and scoring', () => {
  it('maps runs to buckets at the boundaries', () => {
    expect(bucketForRuns(0)).toBe('0-5');
    expect(bucketForRuns(5)).toBe('0-5');
    expect(bucketForRuns(6)).toBe('6-10');
    expect(bucketForRuns(10)).toBe('6-10');
    expect(bucketForRuns(11)).toBe('11+');
    expect(bucketForRuns(36)).toBe('11+');
  });
  it('scores 10 exact, 3 adjacent, 0 otherwise', () => {
    expect(pointsFor('6-10', '6-10')).toBe(10);
    expect(pointsFor('0-5', '6-10')).toBe(3);
    expect(pointsFor('11+', '6-10')).toBe(3);
    expect(pointsFor('0-5', '11+')).toBe(0);
    expect(pointsFor('11+', '0-5')).toBe(0);
  });
});
