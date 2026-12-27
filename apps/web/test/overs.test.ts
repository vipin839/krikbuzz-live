import { describe, expect, it } from 'vitest';
import type { Ball } from '@krikbuzz/shared';
import { groupByOver } from '../src/lib/overs';

const ball = (seq: number, over: number, deliveryInOver: number, ballInOver: number, runs: number) =>
  ({ seq, cycle: 1, innings: 1, over, deliveryInOver, ballInOver, runs, battingTeam: 'A', score: { runs, wickets: 0, target: null } }) as Ball;

describe('groupByOver', () => {
  it('adds up each over, newest first, and marks an unfinished one', () => {
    // Over 1 has seven deliveries: the third is a wide, so it does not count as a ball.
    const first = [1, 4, 1, 0, 0, 2, 1].map((runs, i) => ball(i + 1, 1, i + 1, i < 2 ? i + 1 : i, runs));
    const overs = groupByOver([...first, ball(8, 2, 1, 1, 6)]);
    expect(overs.map((o) => [o.over, o.runs, o.balls.length, o.complete])).toEqual([[2, 6, 1, false], [1, 9, 7, true]]);
  });

  it('finishes the over in which a chase is won', () => {
    const won = { ...ball(2, 1, 2, 2, 4), score: { runs: 8, wickets: 0, target: 8 } } as Ball;
    expect(groupByOver([ball(1, 1, 1, 1, 4), won])[0]!.complete).toBe(true);
  });

  it('marks the oldest over when its first balls are not loaded', () => {
    expect(groupByOver([ball(5, 1, 5, 5, 1), ball(6, 1, 6, 6, 0), ball(7, 2, 1, 1, 0)]).map((o) => Boolean(o.partial))).toEqual([false, true]);
  });
});
