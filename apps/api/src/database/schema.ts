/**
 * Relational schema (Drizzle). Invariants live in the database, not just in application code:
 * unique (match_id, seq), one prediction per fan per over, check constraints on runs and buckets.
 */
import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import type { MatchMoment } from '@krikbuzz/shared';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
};

export const roleEnum = pgEnum('user_role', ['fan', 'admin']);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 60 }).notNull(),
  /** stored lower-cased; unique */
  email: varchar('email', { length: 254 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: roleEnum('role').notNull().default('fan'),
  ...timestamps,
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const matches = pgTable('matches', {
  id: varchar('id', { length: 64 }).primaryKey(),
  name: text('name').notNull(),
  homeTeam: text('home_team').notNull(),
  awayTeam: text('away_team').notNull(),
  status: varchar('status', { length: 16 }).notNull().default('live'),
  /** Highest seq committed for this match. Bumped in the same transaction that inserts the ball. */
  lastSeq: integer('last_seq').notNull().default(0),
  currentCycleId: integer('current_cycle_id'),
  /** Simulator state (striker, bowler rotation...) saved with every ball so a restart resumes exactly. */
  simState: jsonb('sim_state'),
  lastResult: text('last_result'),
  ...timestamps,
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** A demo match loops forever; each full two-innings game is one cycle. History is kept. */
export const matchCycles = pgTable(
  'match_cycles',
  {
    id: serial('id').primaryKey(),
    matchId: varchar('match_id', { length: 64 })
      .notNull()
      .references(() => matches.id),
    cycleNumber: integer('cycle_number').notNull(),
    status: varchar('status', { length: 16 }).notNull().default('in_progress'),
    result: text('result'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('match_cycles_match_cycle_uq').on(t.matchId, t.cycleNumber)],
);

export const innings = pgTable(
  'innings',
  {
    id: serial('id').primaryKey(),
    matchId: varchar('match_id', { length: 64 })
      .notNull()
      .references(() => matches.id),
    cycleId: integer('cycle_id')
      .notNull()
      .references(() => matchCycles.id),
    inningsNumber: smallint('innings_number').notNull(),
    battingTeam: text('batting_team').notNull(),
    bowlingTeam: text('bowling_team').notNull(),
    runs: integer('runs').notNull().default(0),
    wickets: integer('wickets').notNull().default(0),
    legalBalls: integer('legal_balls').notNull().default(0),
    extras: integer('extras').notNull().default(0),
    target: integer('target'),
    status: varchar('status', { length: 16 }).notNull().default('in_progress'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('innings_cycle_number_uq').on(t.cycleId, t.inningsNumber),
    check('innings_number_ck', sql`${t.inningsNumber} in (1, 2)`),
    check('innings_wickets_ck', sql`${t.wickets} between 0 and 10`),
  ],
);

/** One row per over: drives the prediction lock (over started) and scoring (over completed). */
export const overs = pgTable(
  'overs',
  {
    id: serial('id').primaryKey(),
    matchId: varchar('match_id', { length: 64 }).notNull(),
    cycleId: integer('cycle_id')
      .notNull()
      .references(() => matchCycles.id),
    inningsId: integer('innings_id')
      .notNull()
      .references(() => innings.id),
    inningsNumber: smallint('innings_number').notNull(),
    overNumber: integer('over_number').notNull(),
    bowler: text('bowler').notNull(),
    runs: integer('runs').notNull().default(0),
    legalBalls: integer('legal_balls').notNull().default(0),
    status: varchar('status', { length: 16 }).notNull().default('in_progress'),
    bucket: varchar('bucket', { length: 8 }),
    truncated: boolean('truncated').notNull().default(false),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    /** Set exactly once by the scoring transaction; guards against double scoring. */
    scoredAt: timestamp('scored_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('overs_innings_over_uq').on(t.inningsId, t.overNumber),
    index('overs_unscored_idx').on(t.status, t.scoredAt),
  ],
);

export const balls = pgTable(
  'balls',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    matchId: varchar('match_id', { length: 64 })
      .notNull()
      .references(() => matches.id),
    seq: integer('seq').notNull(),
    cycleId: integer('cycle_id')
      .notNull()
      .references(() => matchCycles.id),
    cycleNumber: integer('cycle_number').notNull(),
    inningsId: integer('innings_id')
      .notNull()
      .references(() => innings.id),
    inningsNumber: smallint('innings_number').notNull(),
    battingTeam: text('batting_team').notNull(),
    bowlingTeam: text('bowling_team').notNull(),
    overNumber: integer('over_number').notNull(),
    ballInOver: smallint('ball_in_over').notNull(),
    deliveryInOver: smallint('delivery_in_over').notNull(),
    batter: text('batter').notNull(),
    nonStriker: text('non_striker').notNull(),
    bowler: text('bowler').notNull(),
    batterRuns: smallint('batter_runs').notNull(),
    extraRuns: smallint('extra_runs').notNull(),
    extraType: varchar('extra_type', { length: 8 }),
    totalRuns: smallint('total_runs').notNull(),
    isLegal: boolean('is_legal').notNull(),
    wicketKind: varchar('wicket_kind', { length: 16 }),
    playerOut: text('player_out'),
    fielder: text('fielder'),
    scoreRuns: integer('score_runs').notNull(),
    scoreWickets: smallint('score_wickets').notNull(),
    scoreLegalBalls: integer('score_legal_balls').notNull(),
    target: integer('target'),
    commentary: text('commentary'),
    commentaryStatus: varchar('commentary_status', { length: 8 }).notNull().default('pending'),
    commentarySource: varchar('commentary_source', { length: 8 }),
    commentaryAttempts: smallint('commentary_attempts').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('balls_match_seq_uq').on(t.matchId, t.seq),
    index('balls_innings_idx').on(t.inningsId, t.seq),
    index('balls_cycle_idx').on(t.cycleId),
    // "Ask the match" reads the latest balls of the current innings
    index('balls_match_cycle_innings_seq_idx').on(t.matchId, t.cycleNumber, t.inningsNumber, t.seq),
    check('balls_runs_ck', sql`${t.totalRuns} = ${t.batterRuns} + ${t.extraRuns} and ${t.batterRuns} >= 0 and ${t.extraRuns} >= 0`),
    check('balls_ball_in_over_ck', sql`${t.ballInOver} between 0 and 6`),
    check('balls_extra_type_ck', sql`${t.extraType} is null or ${t.extraType} in ('wide','no_ball','bye','leg_bye')`),
    check('balls_seq_ck', sql`${t.seq} > 0`),
  ],
);

export const predictions = pgTable(
  'predictions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    matchId: varchar('match_id', { length: 64 })
      .notNull()
      .references(() => matches.id),
    cycleId: integer('cycle_id')
      .notNull()
      .references(() => matchCycles.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    inningsNumber: smallint('innings_number').notNull(),
    overNumber: integer('over_number').notNull(),
    bucket: varchar('bucket', { length: 8 }).notNull(),
    status: varchar('status', { length: 8 }).notNull().default('pending'),
    actualRuns: integer('actual_runs'),
    actualBucket: varchar('actual_bucket', { length: 8 }),
    points: integer('points'),
    ...timestamps,
    scoredAt: timestamp('scored_at', { withTimezone: true }),
  },
  (t) => [
    // The database, not just the API, guarantees one prediction per fan per over.
    uniqueIndex('predictions_one_per_over_uq').on(t.matchId, t.cycleId, t.userId, t.inningsNumber, t.overNumber),
    index('predictions_over_idx').on(t.cycleId, t.inningsNumber, t.overNumber, t.status),
    index('predictions_leaderboard_idx').on(t.matchId, t.userId),
    check('predictions_bucket_ck', sql`${t.bucket} in ('0-5','6-10','11+')`),
  ],
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    matchId: varchar('match_id', { length: 64 })
      .notNull()
      .references(() => matches.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    text: text('text').notNull(),
    /** "ai" = passed rules + AI classifier, "rules" = AI unavailable so only deterministic rules ran */
    moderation: varchar('moderation', { length: 8 }).notNull(),
    /** game, over and score when it was sent; null for older messages */
    moment: jsonb('moment').$type<MatchMoment>(),
    ...timestamps,
  },
  (t) => [index('chat_match_created_idx').on(t.matchId, t.createdAt)],
);

export const inningsSummaries = pgTable('innings_summaries', {
  id: serial('id').primaryKey(),
  inningsId: integer('innings_id')
    .notNull()
    .unique()
    .references(() => innings.id),
  matchId: varchar('match_id', { length: 64 }).notNull(),
  cycleNumber: integer('cycle_number').notNull(),
  inningsNumber: smallint('innings_number').notNull(),
  battingTeam: text('batting_team').notNull(),
  summary: text('summary').notNull(),
  highlights: jsonb('highlights').$type<string[]>().notNull(),
  source: varchar('source', { length: 8 }).notNull(),
  ...timestamps,
});

/**
 * Transactional outbox: an event row is written in the same transaction as the state change,
 * then a single relay publishes rows in id order. A crash between commit and publish only delays
 * the event; it is never lost.
 */
export const outbox = pgTable(
  'outbox',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    matchId: varchar('match_id', { length: 64 }).notNull(),
    type: varchar('type', { length: 32 }).notNull(),
    payload: jsonb('payload').notNull(),
    ...timestamps,
    publishedAt: timestamp('published_at', { withTimezone: true }),
  },
  (t) => [index('outbox_unpublished_idx').on(t.id).where(sql`${t.publishedAt} is null`)],
);

/** Requests sent to the AI provider, per quota day (Pacific time), purpose and game: see modules/ai/budget.ts. */
export const aiUsage = pgTable(
  'ai_usage',
  {
    day: date('day').notNull(),
    kind: varchar('kind', { length: 12 }).notNull(),
    matchId: varchar('match_id', { length: 64 }).notNull(),
    cycleNumber: integer('cycle_number').notNull(),
    requests: integer('requests').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.kind, t.matchId, t.cycleNumber] })],
);

/** The server's Web Push identity (VAPID), created once on first start: see modules/push/push.service.ts. */
export const pushKeys = pgTable('push_keys', {
  id: smallint('id').primaryKey(),
  publicKey: text('public_key').notNull(),
  privateKey: text('private_key').notNull(),
});

/** One browser that asked for wicket alerts. Expires by itself: the demo match never ends, alerts should. */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    endpoint: text('endpoint').primaryKey(),
    matchId: varchar('match_id', { length: 64 })
      .notNull()
      .references(() => matches.id),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index('push_match_expiry_idx').on(t.matchId, t.expiresAt)],
);
