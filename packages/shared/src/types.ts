/**
 * Wire types shared by the API (producer) and the web client (consumer).
 * These describe the JSON on REST responses and WebSocket messages.
 */
import type { Bucket } from './predictions.js';

export type Role = 'fan' | 'admin';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export type ExtraType = 'wide' | 'no_ball' | 'bye' | 'leg_bye';
export type DismissalType = 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped';
export type CommentaryStatus = 'pending' | 'ready';
/** Where a commentary line came from. "template" is the deterministic fallback, never labelled as AI. */
export type CommentarySource = 'ai' | 'template';

export interface Wicket {
  kind: DismissalType;
  playerOut: string;
  fielder: string | null;
}

export interface ScoreSnapshot {
  runs: number;
  wickets: number;
  legalBalls: number;
  /** Cricket notation, legal balls only: "12.3" */
  overs: string;
  runRate: number;
  /** Runs needed to win in the 2nd innings (first-innings total + 1), otherwise null. */
  target: number | null;
}

/**
 * One delivery. `seq` is allocated by the server inside the same DB transaction that stores
 * the ball; it is unique per match and strictly increasing (1, 2, 3, ...).
 */
export interface Ball {
  seq: number;
  matchId: string;
  cycle: number;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  /** 1-based over number this delivery belongs to (deliveries 0.1-0.6 are over 1). */
  over: number;
  /** Legal balls bowled in this over after this delivery (0-6). */
  ballInOver: number;
  /** 1-based index of this delivery inside the over, counting wides and no-balls. */
  deliveryInOver: number;
  batter: string;
  nonStriker: string;
  bowler: string;
  /** Runs credited to the batter off the bat. */
  batterRuns: number;
  /** Extra runs on this delivery (wide/no-ball penalty plus any runs taken as byes etc). */
  extras: number;
  extraType: ExtraType | null;
  /** Total team runs from this delivery = batterRuns + extras. */
  runs: number;
  isLegal: boolean;
  wicket: Wicket | null;
  /** Team score after this delivery. */
  score: ScoreSnapshot;
  commentary: string | null;
  commentaryStatus: CommentaryStatus;
  commentarySource: CommentarySource | null;
  timestamp: string;
}

export interface BallMessage extends Ball {
  type: 'ball';
}

export interface CommentaryMessage {
  type: 'commentary';
  matchId: string;
  seq: number;
  commentary: string;
  commentarySource: CommentarySource;
}

/** Where the match stood when a chat message was sent. */
export interface MatchMoment {
  cycle: number;
  innings: number;
  battingTeam: string;
  overs: string;
  runs: number;
  wickets: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  user: { id: string; name: string };
  text: string;
  createdAt: string;
  /** null for messages sent before this was stored */
  moment: MatchMoment | null;
}

export interface ChatEventMessage {
  type: 'chat';
  message: ChatMessage;
}

export interface OverResult {
  cycle: number;
  innings: number;
  over: number;
  runs: number;
  bucket: Bucket;
  /** true when the innings ended before 6 legal balls were bowled in this over */
  truncated: boolean;
}

export interface PredictionsScoredMessage {
  type: 'predictions_scored';
  matchId: string;
  result: OverResult;
  scoredCount: number;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  correct: number;
  predictions: number;
}

export interface LeaderboardUpdatedMessage {
  type: 'leaderboard_updated';
  matchId: string;
}

export interface InningsSummary {
  matchId: string;
  cycle: number;
  innings: number;
  battingTeam: string;
  summary: string;
  highlights: string[];
  source: CommentarySource;
  createdAt: string;
}

export interface InningsCompletedMessage {
  type: 'innings_completed';
  matchId: string;
  cycle: number;
  innings: number;
  battingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  result: string | null;
}

export interface InningsSummaryMessage {
  type: 'innings_summary';
  summary: InningsSummary;
}

/** First message on every socket: tells the client where the server is. */
export interface HelloMessage {
  type: 'hello';
  matchId: string;
  serverSeq: number;
  replayFrom: number | null;
  instanceId: string;
}

/** Sent once replay is done; every later ball is live. */
export interface ReplayCompleteMessage {
  type: 'replay_complete';
  matchId: string;
  lastSeq: number;
  replayed: number;
}

/** Sent when the requested gap is larger than the replay cap; the client should reload a snapshot. */
export interface ReplayTruncatedMessage {
  type: 'replay_truncated';
  matchId: string;
  requestedSince: number;
  resumedFrom: number;
}

export type ServerMessage =
  | BallMessage
  | CommentaryMessage
  | ChatEventMessage
  | PredictionsScoredMessage
  | LeaderboardUpdatedMessage
  | InningsCompletedMessage
  | InningsSummaryMessage
  | HelloMessage
  | ReplayCompleteMessage
  | ReplayTruncatedMessage
  | { type: 'pong'; t: number }
  | { type: 'error'; error: string };

export type PredictionStatus = 'pending' | 'scored' | 'void';

export interface Prediction {
  id: string;
  matchId: string;
  cycle: number;
  innings: number;
  over: number;
  bucket: Bucket;
  status: PredictionStatus;
  actualRuns: number | null;
  actualBucket: Bucket | null;
  points: number | null;
  createdAt: string;
}

/** Which over fans may currently predict. */
export interface PredictionWindow {
  cycle: number;
  innings: number;
  over: number;
  status: 'open';
}

export interface MatchSummary {
  id: string;
  name: string;
  status: 'live' | 'paused';
  teams: { home: string; away: string };
  cycle: number;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  score: ScoreSnapshot;
  lastSeq: number;
  predictionWindow: PredictionWindow | null;
  /** overs per innings (20 for the demo) */
  matchOvers: number;
  ballIntervalMs: number;
  lastResult: string | null;
}

export interface BatterLine {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  dismissal: string | null;
  onStrike: boolean;
  atCrease: boolean;
}

export interface BowlerLine {
  name: string;
  overs: string;
  legalBalls: number;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
  current: boolean;
}

export interface InningsScorecard {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  status: 'in_progress' | 'completed';
  score: ScoreSnapshot;
  extras: { total: number; wides: number; noBalls: number; byes: number; legByes: number };
  batting: BatterLine[];
  bowling: BowlerLine[];
  fallOfWickets: { wicket: number; runs: number; overs: string; player: string }[];
  yetToBat: string[];
}

export interface Scorecard {
  matchId: string;
  cycle: number;
  innings: InningsScorecard[];
  result: string | null;
}

export interface ApiError {
  error: { code: string; message: string; details?: unknown };
}
