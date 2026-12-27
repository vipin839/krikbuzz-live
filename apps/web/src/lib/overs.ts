import type { Ball } from '@krikbuzz/shared';

export interface OverGroup {
  key: string;
  cycle: number;
  innings: number;
  over: number;
  battingTeam: string;
  balls: Ball[]; // newest first
  complete: boolean;
  runs: number;
  partial?: boolean;
}

/** Newest over first, newest ball first inside it. */
export function groupByOver(balls: Ball[]): OverGroup[] {
  const groups: OverGroup[] = [];
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i]!;
    const key = `${b.cycle}-${b.innings}-${b.over}`;
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      g = { key, cycle: b.cycle, innings: b.innings, over: b.over, battingTeam: b.battingTeam, balls: [], complete: false, runs: 0 };
      groups.push(g);
    }
    g.balls.push(b);
    g.runs += b.runs;
  }
  groups.forEach((g, i) => {
    const { ballInOver, score } = g.balls[0]!;
    // An over with a later one above it is finished, even if a chase ended it early.
    g.complete = i > 0 || ballInOver === 6 || score.wickets >= 10 || (score.target !== null && score.runs >= score.target);
  });
  // The oldest group may be cut by the page limit: if it does not start at its first delivery, its total is partial.
  const oldest = groups.at(-1);
  if (oldest && oldest.balls.at(-1)!.deliveryInOver !== 1) oldest.partial = true;
  return groups;
}
