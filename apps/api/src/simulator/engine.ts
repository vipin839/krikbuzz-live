/**
 * Pure cricket simulation engine. No I/O, no clock: given a state and a random source it returns
 * the next delivery and the next state. That makes every cricket rule unit-testable with a seeded RNG.
 *
 * Rules implemented:
 *  - wides and no-balls add a 1-run penalty and do NOT count as legal balls
 *  - byes / leg-byes are legal balls whose runs go to extras, not to the batter
 *  - odd runs actually run swap the strike; the strike also swaps at the end of every over
 *  - a batter can only be dismissed on a legal delivery here (no run-outs off wides/no-balls)
 *  - innings ends at 10 wickets, at the over limit, or when the chasing side passes the target
 *  - a bowler never bowls two overs in a row and is capped at ceil(overs / 5) overs
 */
import type { DismissalType, ExtraType } from '@krikbuzz/shared';
import { BALLS_PER_OVER } from '@krikbuzz/shared';
import { TEAMS } from './teams.js';

export type Rng = () => number;

export type ForcedOutcome = 'dot' | '1' | '2' | '3' | '4' | '6' | 'wicket' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';

export interface SimState {
  version: 1;
  matchOvers: number;
  cycleNumber: number;
  inningsNumber: 1 | 2;
  /** index into TEAMS of the side that batted first this cycle */
  firstBatting: 0 | 1;
  phase: 'in_play' | 'innings_complete' | 'match_complete';
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: number;
  target: number | null;
  striker: number;
  nonStriker: number;
  nextBatter: number;
  /** 1-based number of the over currently being bowled (or about to be). */
  overNumber: number;
  ballInOver: number;
  deliveryInOver: number;
  overRuns: number;
  currentBowler: number | null;
  lastOverBowler: number | null;
  /** legal balls bowled per bowler (player index) this innings */
  bowlerBalls: Record<string, number>;
  /** first-innings total, kept for the result line */
  firstInningsRuns: number | null;
  result: string | null;
}

export interface Delivery {
  inningsNumber: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  overNumber: number;
  ballInOver: number;
  deliveryInOver: number;
  batter: string;
  nonStriker: string;
  bowler: string;
  batterRuns: number;
  extraRuns: number;
  extraType: ExtraType | null;
  totalRuns: number;
  isLegal: boolean;
  wicket: { kind: DismissalType; playerOut: string; fielder: string | null } | null;
  scoreRuns: number;
  scoreWickets: number;
  scoreLegalBalls: number;
  target: number | null;
}

export interface BowlResult {
  delivery: Delivery;
  state: SimState;
  overStarted: boolean;
  overCompleted: { overNumber: number; runs: number; truncated: boolean } | null;
  inningsCompleted: { inningsNumber: 1 | 2; runs: number; wickets: number; legalBalls: number } | null;
  matchCompleted: { result: string } | null;
}

export function battingTeamIndex(s: SimState): 0 | 1 {
  return (s.inningsNumber === 1 ? s.firstBatting : 1 - s.firstBatting) as 0 | 1;
}

export function teamsFor(s: SimState) {
  const bat = TEAMS[battingTeamIndex(s)]!;
  const bowl = TEAMS[1 - battingTeamIndex(s)]!;
  return { bat, bowl };
}

export function maxBallsPerBowler(matchOvers: number): number {
  return Math.ceil(matchOvers / 5) * BALLS_PER_OVER;
}

/** State at the very start of a cycle. Teams alternate batting first. */
export function newCycleState(cycleNumber: number, matchOvers: number): SimState {
  return {
    version: 1,
    matchOvers,
    cycleNumber,
    inningsNumber: 1,
    firstBatting: (cycleNumber % 2 === 1 ? 0 : 1) as 0 | 1,
    phase: 'in_play',
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    target: null,
    striker: 0,
    nonStriker: 1,
    nextBatter: 2,
    overNumber: 1,
    ballInOver: 0,
    deliveryInOver: 0,
    overRuns: 0,
    currentBowler: null,
    lastOverBowler: null,
    bowlerBalls: {},
    firstInningsRuns: null,
    result: null,
  };
}

/** Move from a completed first innings to the start of the chase. */
export function startSecondInnings(prev: SimState): SimState {
  if (prev.inningsNumber !== 1 || prev.phase !== 'innings_complete') throw new Error('not at innings break');
  return {
    ...newCycleState(prev.cycleNumber, prev.matchOvers),
    firstBatting: prev.firstBatting,
    inningsNumber: 2,
    target: prev.runs + 1,
    firstInningsRuns: prev.runs,
  };
}

function pick<T>(rng: Rng, weighted: readonly (readonly [T, number])[]): T {
  const total = weighted.reduce((a, [, w]) => a + w, 0);
  let r = rng() * total;
  for (const [v, w] of weighted) {
    r -= w;
    if (r < 0) return v;
  }
  return weighted[weighted.length - 1]![0];
}

function chooseBowler(s: SimState, rng: Rng): number {
  const { bowl } = teamsFor(s);
  const cap = maxBallsPerBowler(s.matchOvers);
  const used = (i: number) => s.bowlerBalls[String(i)] ?? 0;
  let eligible = bowl.bowlers.filter((i) => i !== s.lastOverBowler && used(i) + BALLS_PER_OVER <= cap);
  if (eligible.length === 0) eligible = bowl.bowlers.filter((i) => i !== s.lastOverBowler);
  // Prefer bowlers with the most quota left so the attack never runs dry late in the innings.
  const maxLeft = Math.max(...eligible.map((i) => cap - used(i)));
  const best = eligible.filter((i) => cap - used(i) >= maxLeft - BALLS_PER_OVER);
  return best[Math.floor(rng() * best.length)]!;
}

interface Outcome {
  batterRuns: number;
  extraRuns: number;
  extraType: ExtraType | null;
  isLegal: boolean;
  /** runs physically run between the wickets (decides strike rotation) */
  ranRuns: number;
  wicket: DismissalType | null;
}

function outcomeFor(kind: ForcedOutcome, rng: Rng): Outcome {
  const legal = (batterRuns: number): Outcome => ({
    batterRuns,
    extraRuns: 0,
    extraType: null,
    isLegal: true,
    ranRuns: batterRuns === 4 || batterRuns === 6 ? 0 : batterRuns,
    wicket: null,
  });
  switch (kind) {
    case 'dot':
      return legal(0);
    case '1':
      return legal(1);
    case '2':
      return legal(2);
    case '3':
      return legal(3);
    case '4':
      return legal(4);
    case '6':
      return legal(6);
    case 'wide': {
      const boundary = rng() < 0.05;
      return { batterRuns: 0, extraRuns: boundary ? 5 : 1, extraType: 'wide', isLegal: false, ranRuns: 0, wicket: null };
    }
    case 'no_ball': {
      const bat = pick(rng, [[0, 50], [1, 30], [4, 15], [6, 5]] as const);
      return { batterRuns: bat, extraRuns: 1, extraType: 'no_ball', isLegal: false, ranRuns: bat === 1 ? 1 : 0, wicket: null };
    }
    case 'bye':
    case 'leg_bye': {
      const r = pick(rng, [[1, 75], [2, 10], [4, 15]] as const);
      return { batterRuns: 0, extraRuns: r, extraType: kind, isLegal: true, ranRuns: r === 4 ? 0 : r, wicket: null };
    }
    case 'wicket': {
      const w = pick<DismissalType>(rng, [['caught', 55], ['bowled', 22], ['lbw', 13], ['run_out', 6], ['stumped', 4]]);
      return { batterRuns: 0, extraRuns: 0, extraType: null, isLegal: true, ranRuns: 0, wicket: w };
    }
  }
}

export function randomOutcome(rng: Rng): ForcedOutcome {
  return pick<ForcedOutcome>(rng, [
    ['wide', 3.5],
    ['no_ball', 1.2],
    ['wicket', 4.4],
    ['bye', 1.2],
    ['leg_bye', 2],
    ['dot', 33],
    ['1', 31],
    ['2', 8.5],
    ['3', 1],
    ['4', 10.5],
    ['6', 4.2],
  ]);
}

/**
 * Bowl one delivery. Must be called with phase === 'in_play'.
 * Returns a new state object; the input is never mutated.
 */
export function bowl(prev: SimState, rng: Rng, forced?: ForcedOutcome): BowlResult {
  if (prev.phase !== 'in_play') throw new Error(`cannot bowl in phase ${prev.phase}`);
  const s: SimState = { ...prev, bowlerBalls: { ...prev.bowlerBalls } };
  const { bat, bowl: bowlTeam } = teamsFor(s);

  const overStarted = s.deliveryInOver === 0;
  if (overStarted) {
    s.currentBowler = chooseBowler(s, rng);
    s.overRuns = 0;
  }
  const bowlerIdx = s.currentBowler!;
  const o = outcomeFor(forced ?? randomOutcome(rng), rng);

  const batterName = bat.players[s.striker]!;
  const nonStrikerName = bat.players[s.nonStriker]!;
  const totalRuns = o.batterRuns + o.extraRuns;

  s.deliveryInOver += 1;
  s.runs += totalRuns;
  s.extras += o.extraRuns;
  s.overRuns += totalRuns;
  if (o.isLegal) {
    s.legalBalls += 1;
    s.ballInOver += 1;
    s.bowlerBalls[String(bowlerIdx)] = (s.bowlerBalls[String(bowlerIdx)] ?? 0) + 1;
  }

  let wicket: Delivery['wicket'] = null;
  if (o.wicket) {
    s.wickets += 1;
    const fielderNeeded = o.wicket === 'caught' || o.wicket === 'run_out' || o.wicket === 'stumped';
    const fielderIdx = o.wicket === 'stumped' ? bowlTeam.keeper : Math.floor(rng() * bowlTeam.players.length);
    wicket = {
      kind: o.wicket,
      playerOut: batterName,
      fielder: fielderNeeded ? bowlTeam.players[fielderIdx]! : null,
    };
    if (s.wickets < 10) {
      // New batter takes the striker's end.
      s.striker = s.nextBatter;
      s.nextBatter += 1;
    }
  } else if (o.ranRuns % 2 === 1) {
    [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
  }

  const delivery: Delivery = {
    inningsNumber: s.inningsNumber,
    battingTeam: bat.name,
    bowlingTeam: bowlTeam.name,
    overNumber: s.overNumber,
    ballInOver: s.ballInOver,
    deliveryInOver: s.deliveryInOver,
    batter: batterName,
    nonStriker: nonStrikerName,
    bowler: bowlTeam.players[bowlerIdx]!,
    batterRuns: o.batterRuns,
    extraRuns: o.extraRuns,
    extraType: o.extraType,
    totalRuns,
    isLegal: o.isLegal,
    wicket,
    scoreRuns: s.runs,
    scoreWickets: s.wickets,
    scoreLegalBalls: s.legalBalls,
    target: s.target,
  };

  const allOut = s.wickets >= 10;
  const oversDone = s.legalBalls >= s.matchOvers * BALLS_PER_OVER;
  const chased = s.target !== null && s.runs >= s.target;
  const inningsOver = allOut || oversDone || chased;
  const overDone = s.ballInOver === BALLS_PER_OVER;

  let overCompleted: BowlResult['overCompleted'] = null;
  if (overDone || inningsOver) {
    overCompleted = { overNumber: s.overNumber, runs: s.overRuns, truncated: !overDone };
    if (overDone && !inningsOver) {
      [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
      s.lastOverBowler = bowlerIdx;
      s.currentBowler = null;
      s.overNumber += 1;
      s.ballInOver = 0;
      s.deliveryInOver = 0;
      s.overRuns = 0;
    }
  }

  let inningsCompleted: BowlResult['inningsCompleted'] = null;
  let matchCompleted: BowlResult['matchCompleted'] = null;
  if (inningsOver) {
    inningsCompleted = { inningsNumber: s.inningsNumber, runs: s.runs, wickets: s.wickets, legalBalls: s.legalBalls };
    if (s.inningsNumber === 1) {
      s.phase = 'innings_complete';
    } else {
      s.phase = 'match_complete';
      s.result = resultLine(s);
      matchCompleted = { result: s.result };
    }
  }

  return { delivery, state: s, overStarted, overCompleted, inningsCompleted, matchCompleted };
}

export function resultLine(s: SimState): string {
  const chasing = TEAMS[battingTeamIndex(s)]!.name;
  const defending = TEAMS[s.firstBatting]!.name;
  if (s.target === null) throw new Error('result needs a target');
  if (s.runs >= s.target) {
    const w = 10 - s.wickets;
    return `${chasing} won by ${w} wicket${w === 1 ? '' : 's'}`;
  }
  if (s.runs === s.target - 1) return 'Match tied';
  const margin = s.target - 1 - s.runs;
  return `${defending} won by ${margin} run${margin === 1 ? '' : 's'}`;
}

/** Small seeded PRNG (mulberry32) for reproducible tests. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
