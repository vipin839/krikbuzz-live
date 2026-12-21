import type { Ball, MatchSummary, PredictionWindow } from '@krikbuzz/shared';

export type Tone = 'neutral' | 'accent' | 'info' | 'warning' | 'danger';

/** Compact symbol for a delivery, as on a scorecard: 0 · 1 · 4 · 6 · W · 1wd · 5nb · 2lb */
export function ballSymbol(b: Ball): string {
  if (b.wicket) return 'W';
  if (b.extraType === 'wide') return `${b.extras > 1 ? b.extras : ''}wd`;
  if (b.extraType === 'no_ball') return `${b.batterRuns > 0 ? b.batterRuns : ''}nb`;
  if (b.extraType === 'bye') return `${b.extras}b`;
  if (b.extraType === 'leg_bye') return `${b.extras}lb`;
  return String(b.batterRuns);
}

/** Spoken/long form used for screen readers and labels. */
export function ballOutcome(b: Ball): string {
  if (b.wicket) return `Wicket, ${b.wicket.playerOut} ${b.wicket.kind.replace('_', ' ')}`;
  if (b.extraType === 'wide') return `Wide, ${b.extras} run${b.extras === 1 ? '' : 's'}`;
  if (b.extraType === 'no_ball') return `No-ball${b.batterRuns ? `, ${b.batterRuns} off the bat` : ''}`;
  if (b.extraType === 'bye') return `${b.extras} bye${b.extras === 1 ? '' : 's'}`;
  if (b.extraType === 'leg_bye') return `${b.extras} leg bye${b.extras === 1 ? '' : 's'}`;
  if (b.batterRuns === 4) return 'Four';
  if (b.batterRuns === 6) return 'Six';
  if (b.batterRuns === 0) return 'Dot ball';
  return `${b.batterRuns} run${b.batterRuns === 1 ? '' : 's'}`;
}

export function ballTone(b: Ball): Tone {
  if (b.wicket) return 'danger';
  if (b.extraType) return 'warning';
  if (b.batterRuns === 6) return 'accent';
  if (b.batterRuns === 4) return 'info';
  return 'neutral';
}

/** "12.3": legal balls completed in the innings after this delivery, in cricket notation. */
export function ballLabel(b: Ball): string {
  return `${b.over - 1}.${b.ballInOver}`;
}

export function surname(name: string): string {
  return name.split(' ').slice(-1)[0] ?? name;
}

/**
 * The over fans can predict now. Mirrors the server rule (the server still decides on submit):
 * while over N is being bowled, or right after it ends, the open over is N + 1.
 */
export function predictionWindowFor(latest: Ball | null, match: MatchSummary | undefined): PredictionWindow | null {
  if (!match) return null;
  if (!latest || match.lastSeq >= latest.seq) return match.predictionWindow;
  const s = latest.score;
  const inningsOver = s.wickets >= 10 || s.legalBalls >= match.matchOvers * 6 || (s.target !== null && s.runs >= s.target);
  // After the chase ends the server opens the next game straight away: its first over is predictable.
  if (inningsOver) return latest.innings === 1 ? { cycle: latest.cycle, innings: 2, over: 1, status: 'open' } : { cycle: latest.cycle + 1, innings: 1, over: 1, status: 'open' };
  const next = latest.over + 1;
  if (next > match.matchOvers) return latest.innings === 1 ? { cycle: latest.cycle, innings: 2, over: 1, status: 'open' } : { cycle: latest.cycle + 1, innings: 1, over: 1, status: 'open' };
  return { cycle: latest.cycle, innings: latest.innings, over: next, status: 'open' };
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** Chat timestamps: time today, "Mon 21 Dec, 7:01 pm" for older messages. */
export function messageTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay ? clockTime(iso) : d.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}
