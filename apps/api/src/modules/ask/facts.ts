/**
 * Grounding facts for "Ask the match". Every value here is computed from stored rows
 * (via the same scorecard builder the UI uses). The LLM never sees anything else, and every
 * number in its answer must appear in this object.
 */
import { and, desc, eq } from 'drizzle-orm';
import type { InningsScorecard, MatchSummary, Scorecard } from '@krikbuzz/shared';
import { requiredRunRate } from '@krikbuzz/shared';
import type { Db } from '../../database/client.js';
import { balls } from '../../database/schema.js';

export interface OverFacts {
  innings: number;
  over: number;
  bowler: string;
  runs: number;
  wickets: number;
  deliveries: string[];
  complete: boolean;
}

export interface MatchFacts {
  match: { name: string; teams: [string, string]; game_number: number; previous_game_result: string | null; this_game_result: string | null };
  current: {
    innings: number;
    batting_team: string;
    bowling_team: string;
    score: string;
    runs: number;
    wickets: number;
    overs: string;
    run_rate: number;
    target: number | null;
    runs_needed: number | null;
    balls_remaining: number | null;
    required_run_rate: number | null;
    striker: { name: string; runs: number; balls: number } | null;
    non_striker: { name: string; runs: number; balls: number } | null;
    bowler: { name: string; overs: string; runs: number; wickets: number } | null;
  } | null;
  innings: {
    innings: number;
    batting_team: string;
    status: string;
    runs: number;
    wickets: number;
    overs: string;
    run_rate: number;
    extras: number;
    fours: number;
    sixes: number;
    top_batters: { name: string; runs: number; balls: number; fours: number; sixes: number; out: boolean }[];
    top_bowlers: { name: string; wickets: number; runs: number; overs: string; economy: number }[];
    wickets_fallen: { wicket: number; player: string; score: number; overs: string }[];
  }[];
  /** every batter and bowler of this game, for questions about a named player */
  players: { name: string; team: string; batting: string | null; bowling: string | null }[];
  game_top_scorers: { name: string; team: string; runs: number; balls: number }[];
  game_best_bowlers: { name: string; team: string; wickets: number; runs: number }[];
  last_completed_over: OverFacts | null;
  current_over: OverFacts | null;
}

function ballSymbol(b: typeof balls.$inferSelect): string {
  if (b.wicketKind) return 'W';
  if (b.extraType === 'wide') return `${b.extraRuns}wd`;
  if (b.extraType === 'no_ball') return `${b.totalRuns}nb`;
  if (b.extraType === 'bye') return `${b.extraRuns}b`;
  if (b.extraType === 'leg_bye') return `${b.extraRuns}lb`;
  return String(b.batterRuns);
}

function inningsFacts(c: InningsScorecard) {
  return {
    innings: c.innings,
    batting_team: c.battingTeam,
    status: c.status,
    runs: c.score.runs,
    wickets: c.score.wickets,
    overs: c.score.overs,
    run_rate: c.score.runRate,
    extras: c.extras.total,
    fours: c.batting.reduce((a, b) => a + b.fours, 0),
    sixes: c.batting.reduce((a, b) => a + b.sixes, 0),
    top_batters: [...c.batting]
      .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
      .slice(0, 3)
      .map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, out: b.out })),
    top_bowlers: [...c.bowling]
      .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
      .slice(0, 3)
      .map((b) => ({ name: b.name, wickets: b.wickets, runs: b.runs, overs: b.overs, economy: b.economy })),
    wickets_fallen: c.fallOfWickets.map((f) => ({ wicket: f.wicket, player: f.player, score: f.runs, overs: f.overs })),
  };
}

export async function buildFacts(db: Db, summary: MatchSummary, card: Scorecard, matchOvers: number): Promise<MatchFacts> {
  const cur = card.innings.find((i) => i.innings === summary.innings) ?? card.innings[card.innings.length - 1];
  let current: MatchFacts['current'] = null;
  if (cur) {
    const striker = cur.batting.find((b) => b.onStrike);
    const other = cur.batting.find((b) => b.atCrease && !b.onStrike);
    const bowler = cur.bowling.find((b) => b.current);
    const target = cur.score.target;
    const ballsRemaining = target !== null ? matchOvers * 6 - cur.score.legalBalls : null;
    current = {
      innings: cur.innings,
      batting_team: cur.battingTeam,
      bowling_team: cur.bowlingTeam,
      score: `${cur.score.runs}/${cur.score.wickets}`,
      runs: cur.score.runs,
      wickets: cur.score.wickets,
      overs: cur.score.overs,
      run_rate: cur.score.runRate,
      target,
      runs_needed: target !== null ? Math.max(0, target - cur.score.runs) : null,
      balls_remaining: ballsRemaining,
      required_run_rate: target !== null && ballsRemaining !== null ? requiredRunRate(target, cur.score.runs, ballsRemaining) : null,
      striker: striker ? { name: striker.name, runs: striker.runs, balls: striker.balls } : null,
      non_striker: other ? { name: other.name, runs: other.runs, balls: other.balls } : null,
      bowler: bowler ? { name: bowler.name, overs: bowler.overs, runs: bowler.runs, wickets: bowler.wickets } : null,
    };
  }

  const allBat = card.innings.flatMap((i) => i.batting.map((b) => ({ ...b, team: i.battingTeam })));
  const maxRuns = Math.max(0, ...allBat.map((b) => b.runs));
  const allBowl = card.innings.flatMap((i) => i.bowling.map((b) => ({ ...b, team: i.bowlingTeam })));
  const maxW = Math.max(0, ...allBowl.map((b) => b.wickets));

  // Last two overs of the current innings, from stored balls.
  let lastCompleted: OverFacts | null = null;
  let currentOver: OverFacts | null = null;
  if (cur && card.cycle > 0) {
    const recent = await db
      .select()
      .from(balls)
      .where(and(eq(balls.matchId, card.matchId), eq(balls.cycleNumber, card.cycle), eq(balls.inningsNumber, cur.innings)))
      .orderBy(desc(balls.seq))
      .limit(30);
    const byOver = new Map<number, typeof recent>();
    for (const b of recent.reverse()) byOver.set(b.overNumber, [...(byOver.get(b.overNumber) ?? []), b]);
    const toFacts = (rows: typeof recent): OverFacts => {
      const last = rows[rows.length - 1]!;
      return {
        innings: last.inningsNumber,
        over: last.overNumber,
        bowler: last.bowler,
        runs: rows.reduce((a, b) => a + b.totalRuns, 0),
        wickets: rows.filter((b) => b.wicketKind).length,
        deliveries: rows.map(ballSymbol),
        complete: last.ballInOver === 6,
      };
    };
    const oversDesc = [...byOver.keys()].sort((a, b) => b - a);
    for (const n of oversDesc) {
      const f = toFacts(byOver.get(n)!);
      if (f.complete && !lastCompleted) lastCompleted = f;
      if (!f.complete && !currentOver && n === oversDesc[0]) currentOver = f;
    }
  }

  const players = new Map<string, { name: string; team: string; batting: string | null; bowling: string | null }>();
  for (const i of card.innings) {
    for (const b of i.batting) {
      players.set(b.name, {
        name: b.name,
        team: i.battingTeam,
        batting: `${b.runs} off ${b.balls} balls (${b.fours} fours, ${b.sixes} sixes), ${b.out ? b.dismissal : 'not out'}`,
        bowling: players.get(b.name)?.bowling ?? null,
      });
    }
    for (const b of i.bowling) {
      const prev = players.get(b.name);
      players.set(b.name, { name: b.name, team: i.bowlingTeam, batting: prev?.batting ?? null, bowling: `${b.wickets} for ${b.runs} in ${b.overs} overs` });
    }
  }

  return {
    players: [...players.values()],
    match: {
      name: summary.name,
      teams: [summary.teams.home, summary.teams.away],
      game_number: card.cycle,
      previous_game_result: summary.lastResult && card.result !== summary.lastResult ? summary.lastResult : null,
      this_game_result: card.result,
    },
    current,
    innings: card.innings.map(inningsFacts),
    game_top_scorers: maxRuns > 0 ? allBat.filter((b) => b.runs === maxRuns).map((b) => ({ name: b.name, team: b.team, runs: b.runs, balls: b.balls })) : [],
    game_best_bowlers: maxW > 0 ? allBowl.filter((b) => b.wickets === maxW).map((b) => ({ name: b.name, team: b.team, wickets: b.wickets, runs: b.runs })) : [],
    last_completed_over: lastCompleted,
    current_over: currentOver,
  };
}

/** Every number that appears anywhere in the facts, as strings ("12.3", "145", "7.25"). */
export function factNumbers(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === 'number') {
    out.add(String(value));
    if (!Number.isInteger(value)) out.add(value.toFixed(2)).add(value.toFixed(1));
  } else if (typeof value === 'string') {
    for (const m of value.match(/\d+(?:\.\d+)?/g) ?? []) out.add(m);
  } else if (Array.isArray(value)) {
    value.forEach((v) => factNumbers(v, out));
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach((v) => factNumbers(v, out));
  }
  return out;
}

