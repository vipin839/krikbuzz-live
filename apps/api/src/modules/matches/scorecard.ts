/**
 * Builds a scorecard from stored ball rows. Pure function: the same input rows always give the same
 * card, and it is the single source for the scorecard endpoint, "Ask the match" facts and the
 * innings summary — so the three can never disagree.
 */
import { economy, formatOvers, runRate, strikeRate, type BatterLine, type BowlerLine, type InningsScorecard } from '@krikbuzz/shared';
import type { balls } from '../../database/schema.js';
import { TEAMS } from '../../simulator/teams.js';

type BallRow = typeof balls.$inferSelect;

export interface InningsMeta {
  inningsNumber: number;
  battingTeam: string;
  bowlingTeam: string;
  status: string;
  target: number | null;
  runs: number;
  wickets: number;
  legalBalls: number;
}

export interface LiveCrease {
  striker: string | null;
  nonStriker: string | null;
  bowler: string | null;
}

function dismissalText(b: BallRow): string {
  switch (b.wicketKind) {
    case 'bowled':
      return `b ${b.bowler}`;
    case 'caught':
      return b.fielder === b.bowler ? `c & b ${b.bowler}` : `c ${b.fielder} b ${b.bowler}`;
    case 'lbw':
      return `lbw b ${b.bowler}`;
    case 'stumped':
      return `st ${b.fielder} b ${b.bowler}`;
    case 'run_out':
      return `run out (${b.fielder})`;
    default:
      return 'out';
  }
}

export function buildInningsScorecard(meta: InningsMeta, rows: BallRow[], crease: LiveCrease | null): InningsScorecard {
  const order = TEAMS.find((t) => t.name === meta.battingTeam)?.players ?? [];
  const bowlOrder = TEAMS.find((t) => t.name === meta.bowlingTeam)?.players ?? [];
  const bat = new Map<string, BatterLine>();
  const bowl = new Map<string, BowlerLine & { firstSeen: number }>();
  const extras = { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 };
  const fow: InningsScorecard['fallOfWickets'] = [];

  const batter = (name: string) => {
    let l = bat.get(name);
    if (!l) {
      l = { name, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0, out: false, dismissal: null, onStrike: false, atCrease: false };
      bat.set(name, l);
    }
    return l;
  };

  for (const b of rows) {
    const striker = batter(b.batter);
    batter(b.nonStriker);
    striker.runs += b.batterRuns;
    if (b.extraType !== 'wide') striker.balls += 1; // a wide is not a ball faced; a no-ball is
    if (b.batterRuns === 4) striker.fours += 1;
    if (b.batterRuns === 6) striker.sixes += 1;

    let bl = bowl.get(b.bowler);
    if (!bl) {
      bl = { name: b.bowler, overs: '0.0', legalBalls: 0, runs: 0, wickets: 0, economy: 0, wides: 0, noBalls: 0, current: false, firstSeen: b.seq };
      bowl.set(b.bowler, bl);
    }
    if (b.isLegal) bl.legalBalls += 1;
    // Byes and leg-byes are not charged to the bowler.
    bl.runs += b.extraType === 'bye' || b.extraType === 'leg_bye' ? b.batterRuns : b.totalRuns;
    if (b.extraType === 'wide') bl.wides += 1;
    if (b.extraType === 'no_ball') bl.noBalls += 1;
    if (b.wicketKind && b.wicketKind !== 'run_out') bl.wickets += 1;

    extras.total += b.extraRuns;
    if (b.extraType === 'wide') extras.wides += b.extraRuns;
    if (b.extraType === 'no_ball') extras.noBalls += b.extraRuns;
    if (b.extraType === 'bye') extras.byes += b.extraRuns;
    if (b.extraType === 'leg_bye') extras.legByes += b.extraRuns;

    if (b.wicketKind && b.playerOut) {
      const out = batter(b.playerOut);
      out.out = true;
      out.dismissal = dismissalText(b);
      fow.push({ wicket: b.scoreWickets, runs: b.scoreRuns, overs: formatOvers(b.scoreLegalBalls), player: b.playerOut });
    }
  }

  const live = meta.status !== 'completed' ? crease : null;
  for (const l of bat.values()) {
    l.strikeRate = strikeRate(l.runs, l.balls);
    l.atCrease = !l.out && live !== null && (l.name === live.striker || l.name === live.nonStriker);
    l.onStrike = l.atCrease && l.name === live?.striker;
  }
  const idx = (name: string, list: readonly string[]) => {
    const i = list.indexOf(name);
    return i === -1 ? 99 : i;
  };
  const batting = [...bat.values()].sort((a, b) => idx(a.name, order) - idx(b.name, order));
  const bowling = [...bowl.values()]
    .sort((a, b) => a.firstSeen - b.firstSeen || idx(a.name, bowlOrder) - idx(b.name, bowlOrder))
    .map(({ firstSeen: _f, ...l }) => ({
      ...l,
      overs: formatOvers(l.legalBalls),
      economy: economy(l.runs, l.legalBalls),
      current: live !== null && l.name === live.bowler,
    }));

  return {
    innings: meta.inningsNumber,
    battingTeam: meta.battingTeam,
    bowlingTeam: meta.bowlingTeam,
    status: meta.status === 'completed' ? 'completed' : 'in_progress',
    score: {
      runs: meta.runs,
      wickets: meta.wickets,
      legalBalls: meta.legalBalls,
      overs: formatOvers(meta.legalBalls),
      runRate: runRate(meta.runs, meta.legalBalls),
      target: meta.target,
    },
    extras,
    batting,
    bowling,
    fallOfWickets: fow,
    yetToBat: order.filter((p) => !bat.has(p)),
  };
}
