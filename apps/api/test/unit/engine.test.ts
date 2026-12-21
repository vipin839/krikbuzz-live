import { describe, expect, it } from 'vitest';
import { BALLS_PER_OVER } from '@krikbuzz/shared';
import { bowl, maxBallsPerBowler, newCycleState, resultLine, seededRng, startSecondInnings, type SimState } from '../../src/simulator/engine.js';

const rng = seededRng(42);

describe('engine: single deliveries', () => {
  it('a wide adds a penalty run and is not a legal ball', () => {
    const r = bowl(newCycleState(1, 20), () => 0.5, 'wide');
    expect(r.delivery.isLegal).toBe(false);
    expect(r.delivery.extraType).toBe('wide');
    expect(r.delivery.batterRuns).toBe(0);
    expect(r.delivery.extraRuns).toBe(1);
    expect(r.state.legalBalls).toBe(0);
    expect(r.state.ballInOver).toBe(0);
    expect(r.state.deliveryInOver).toBe(1);
    expect(r.state.runs).toBe(1);
  });

  it('a no-ball adds 1 extra plus runs off the bat, and is not legal', () => {
    const r = bowl(newCycleState(1, 20), () => 0.99, 'no_ball'); // rng 0.99 -> 6 off the bat
    expect(r.delivery.isLegal).toBe(false);
    expect(r.delivery.batterRuns).toBe(6);
    expect(r.delivery.extraRuns).toBe(1);
    expect(r.delivery.totalRuns).toBe(7);
    expect(r.state.legalBalls).toBe(0);
  });

  it('byes and leg-byes are legal and go to extras, not the batter', () => {
    const r = bowl(newCycleState(1, 20), () => 0.1, 'leg_bye'); // 1 leg-bye
    expect(r.delivery.isLegal).toBe(true);
    expect(r.delivery.batterRuns).toBe(0);
    expect(r.delivery.extraRuns).toBe(1);
    expect(r.state.legalBalls).toBe(1);
    expect(r.state.extras).toBe(1);
    // odd runs ran -> strike changes
    expect(r.state.striker).toBe(1);
  });

  it('odd runs swap strike, even runs and boundaries do not', () => {
    const s0 = newCycleState(1, 20);
    expect(bowl(s0, rng, '1').state.striker).toBe(s0.nonStriker);
    expect(bowl(s0, rng, '3').state.striker).toBe(s0.nonStriker);
    expect(bowl(s0, rng, '2').state.striker).toBe(s0.striker);
    expect(bowl(s0, rng, '4').state.striker).toBe(s0.striker);
    expect(bowl(s0, rng, '6').state.striker).toBe(s0.striker);
  });

  it('a wicket brings the next batter in on strike', () => {
    const r = bowl(newCycleState(1, 20), rng, 'wicket');
    expect(r.delivery.wicket?.playerOut).toBe(r.delivery.batter);
    expect(r.state.wickets).toBe(1);
    expect(r.state.striker).toBe(2);
    expect(r.state.nextBatter).toBe(3);
    expect(r.delivery.isLegal).toBe(true);
  });

  it('does not mutate the input state', () => {
    const s0 = newCycleState(1, 20);
    const copy = JSON.stringify(s0);
    bowl(s0, rng, '4');
    expect(JSON.stringify(s0)).toBe(copy);
  });
});

describe('engine: overs', () => {
  it('an over needs 6 legal balls; extras extend it; strike swaps at the end', () => {
    let s = newCycleState(1, 20);
    const kinds = ['dot', 'wide', 'dot', 'no_ball', 'dot', 'dot', 'dot', 'dot'] as const;
    let last;
    for (const k of kinds) {
      last = bowl(s, () => 0.1, k);
      s = last.state;
    }
    expect(last!.overCompleted).toEqual({ overNumber: 1, runs: 2, truncated: false });
    expect(last!.delivery.ballInOver).toBe(6);
    expect(last!.delivery.deliveryInOver).toBe(8);
    expect(s.legalBalls).toBe(6);
    expect(s.overNumber).toBe(2);
    expect(s.deliveryInOver).toBe(0);
    expect(s.striker).toBe(1); // swapped at end of over (all dots)
  });

  it('a bowler never bowls consecutive overs and stays within the quota', () => {
    const r = seededRng(7);
    let s = newCycleState(1, 20);
    const overBowlers: string[] = [];
    const perBowler = new Map<string, number>();
    while (s.phase === 'in_play') {
      const res = bowl(s, r, 'dot'); // dots only: never all out, always 20 overs
      if (res.overStarted) overBowlers.push(res.delivery.bowler);
      if (res.delivery.isLegal) perBowler.set(res.delivery.bowler, (perBowler.get(res.delivery.bowler) ?? 0) + 1);
      s = res.state;
    }
    expect(overBowlers).toHaveLength(20);
    for (let i = 1; i < overBowlers.length; i++) expect(overBowlers[i]).not.toBe(overBowlers[i - 1]);
    for (const balls of perBowler.values()) expect(balls).toBeLessThanOrEqual(maxBallsPerBowler(20));
  });
});

describe('engine: innings and match', () => {
  function playInnings(s: SimState, r = seededRng(3)) {
    const deliveries = [];
    let res;
    do {
      res = bowl(s, r);
      deliveries.push(res);
      s = res.state;
    } while (s.phase === 'in_play');
    return { state: s, deliveries, last: res };
  }

  it('innings totals equal the sum of deliveries; overs come from legal balls only', () => {
    const { state, deliveries } = playInnings(newCycleState(1, 20));
    const runs = deliveries.reduce((a, d) => a + d.delivery.totalRuns, 0);
    const legal = deliveries.filter((d) => d.delivery.isLegal).length;
    const wickets = deliveries.filter((d) => d.delivery.wicket).length;
    expect(state.runs).toBe(runs);
    expect(state.legalBalls).toBe(legal);
    expect(state.wickets).toBe(wickets);
    expect(state.legalBalls <= 120).toBe(true);
    expect(state.wickets === 10 || state.legalBalls === 120).toBe(true);
    // every delivery's snapshot is the running total
    let acc = 0;
    for (const d of deliveries) {
      acc += d.delivery.totalRuns;
      expect(d.delivery.scoreRuns).toBe(acc);
    }
  });

  it('ten wickets end the innings even mid-over (truncated over)', () => {
    let s = newCycleState(1, 20);
    let res;
    for (let i = 0; i < 10; i++) {
      res = bowl(s, rng, 'wicket');
      s = res.state;
    }
    expect(s.phase).toBe('innings_complete');
    expect(res!.inningsCompleted).toMatchObject({ wickets: 10, legalBalls: 10 });
    expect(res!.overCompleted).toEqual({ overNumber: 2, runs: 0, truncated: true });
    expect(() => bowl(s, rng)).toThrow();
  });

  it('the chase stops as soon as the target is reached', () => {
    let s = newCycleState(1, 1);
    for (let i = 0; i < 6; i++) s = bowl(s, rng, '1').state; // 6 runs in 1 over
    expect(s.phase).toBe('innings_complete');
    s = startSecondInnings(s);
    expect(s.target).toBe(7);
    expect(s.inningsNumber).toBe(2);
    s = bowl(s, rng, '6').state;
    const res = bowl(s, rng, '1');
    expect(res.state.phase).toBe('match_complete');
    expect(res.inningsCompleted?.runs).toBe(7);
    expect(res.overCompleted?.truncated).toBe(true);
    expect(res.matchCompleted?.result).toMatch(/won by 10 wickets/);
  });

  it('result lines: defended, tied', () => {
    const base = { ...newCycleState(1, 1), inningsNumber: 2 as const, target: 50, wickets: 3 };
    expect(resultLine({ ...base, runs: 40 })).toMatch(/won by 9 runs/);
    expect(resultLine({ ...base, runs: 49 })).toBe('Match tied');
  });

  it('teams alternate batting first between cycles', () => {
    expect(newCycleState(1, 20).firstBatting).not.toBe(newCycleState(2, 20).firstBatting);
  });

  it('balls per over constant is 6', () => expect(BALLS_PER_OVER).toBe(6));
});
