# Architecture — Krikbuzz Live

A real-time cricket match centre. One simulated match (`demo`) bowls a ball every 3 s (2.9 exactly) forever; fans follow it
live over WebSockets, predict overs, chat and ask questions answered from stored data.

**Core rule: correct first, delivered fast second, enhanced by AI third.** A ball is committed (with its `seq`)
before anyone hears about it, and AI never sits between the simulator and the fans.

Contents: 1 System · 2 Deployment · 3 Code layout · 4 Data model · 5 Ball lifecycle · 6 Realtime & reconnect ·
7 Predictions · 8 Chat & moderation · 9 AI · 10 Auth & security · 11 Multi-instance ·
12 Bonus · 13 Results · 14 100,000 fans · 15 Trade-offs · 16 Known limitations

---

## 1. System

```mermaid
flowchart LR
  subgraph Browser
    W[React SPA<br/>live store: lastSeq, dedupe, resync]
  end
  subgraph Node["Node process (1..n instances)"]
    API[Express REST /api]
    HUB[WebSocket hub /ws<br/>catch-up buffer, replay, fan-out]
    LEAD{{leader lock<br/>pg advisory lock}}
    SIM[Ball simulator<br/>leader only]
    RELAY[Outbox relay<br/>leader only]
    AI[AI services<br/>commentary · ask · moderation · summary]
  end
  PG[(PostgreSQL)]
  BUS[(Event bus<br/>in-memory or Redis pub/sub)]
  LLM[[Gemini<br/>OpenAI-compatible API]]

  W -- HTTPS --> API
  W -- WebSocket --> HUB
  LEAD -.elects.-> SIM & RELAY
  SIM -- "1 tx: ball + seq + over/innings + outbox" --> PG
  API -- "1 tx: chat / prediction + outbox" --> PG
  PG -- "NOTIFY on commit" --> RELAY
  RELAY -- "publish in id order" --> BUS
  BUS -- subscribe --> HUB
  HUB -- "replay balls seq > since" --> PG
  AI -- "after commit, off the live path" --> LLM
  AI -- "commentary / summary + outbox" --> PG
```

| Component | Where | Job |
|---|---|---|
| Simulator | `apps/api/src/simulator` | pure engine (`engine.ts`) + one-transaction-per-ball persistence (`service.ts`) + fixed-cadence runner (`pipeline.ts`) |
| Outbox + relay | `apps/api/src/events/outbox.ts` | events are written in the same transaction as the change; one relay publishes them in order |
| Leader lock | `apps/api/src/events/leader.ts` | session-level `pg_try_advisory_lock`: exactly one instance runs the simulator and relay |
| Event bus | `apps/api/src/events/bus.ts` | `MemoryBus` (one instance) or `RedisBus` (several instances, G1) |
| WebSocket hub | `apps/api/src/websocket/hub.ts` | per-socket catch-up → replay → live; dedupe by `seq`; gap repair; heartbeat; back-pressure |
| REST API | `apps/api/src/app.ts` + `modules/*` | auth, matches, balls, scorecard, predictions, leaderboard, chat, ask, simulate |
| AI | `apps/api/src/modules/ai`, `modules/ask` | client with budget/timeout/breaker; commentary, moderation, ask, innings summary |
| Web app | `apps/web` | React + Vite; `stores/live-match.ts` is the client half of the replay protocol |
| Shared | `packages/shared` | wire types and pure cricket maths used by both sides |

## 2. Deployment

```mermaid
flowchart LR
  U[Fans / evaluator] -->|HTTPS + WSS| R["Azure App Service B1 (container, UAE North)<br/>API + /ws + simulator + built SPA"]
  R -->|TLS| P[(Azure Database for PostgreSQL)]
  R -->|HTTPS| G[[Gemini API]]
  M[Push to main] --> A[GitHub Actions:<br/>build container] -->|short-lived sign-in| R
```

- **Why App Service:** the app needs a process that never stops (the simulator) and WebSockets that stay open. B1 with
  Always On does both. It replaced Render + Neon after one day: Render's free plan slept without traffic, and Neon's
  free compute hours could not cover a match that never stops.
- **Why UAE North:** Central India refused the small database size; this is the nearest allowed region that has it.
- **Session features:** migrations, the leader lock and `LISTEN` need direct connections. Azure's database is reached
  directly, so `DATABASE_URL` alone is enough. Behind a transaction-mode pooler (Neon), `DATABASE_URL_UNPOOLED` carries
  them (`database/client.ts`, `context.ts`).
- **One origin by default:** the server also serves the built SPA, so the live link needs no CORS.
  A split frontend (Vercel) uses `VITE_API_URL` and `CORS_ORIGINS` (exact origins or `https://*.vercel.app`).
- **Container:** multi-stage `Dockerfile` (build → production-only install of the API → slim runtime, non-root,
  health check). `infra/azure` creates the servers; `TRUST_PROXY_HOPS=1` because App Service's proxy sits in front, and
  the port it adds to client addresses is stripped.
- **Startup:** migrations run under an advisory lock (safe with several instances), bootstrap accounts are upserted
  from env, then the instance competes for leadership. The leader recovers unfinished work (unscored overs, pending
  commentary) and starts the simulator.

## 3. Code layout
```
apps/api/src
  config/env.ts           zod-validated configuration (fails fast)
  database/               schema.ts (Drizzle), client.ts (pooled + session pools), migrate.ts (locked)
  simulator/              engine.ts (pure rules), service.ts (one tx per ball), pipeline.ts (after-commit work, runner)
  events/                 outbox.ts (write + relay), bus.ts (memory/Redis), leader.ts (advisory-lock election)
  websocket/hub.ts        /ws protocol
  modules/                auth, matches (DTOs, scorecard builder), predictions, chat, ai, ask, push
  middleware/             auth guards, rate limiters (memory/Redis)
  app.ts · context.ts · server.ts
apps/web/src
  stores/live-match.ts    socket + snapshot store (one per match, ref-counted)
  hooks/                  React Query hooks, live bridge (socket events → cache)
  features/               scoreboard, commentary, scorecard, predictions, leaderboard, chat, ask, summaries, alerts, auth
  lib/offline.ts          saved copy of the score and scorecard
  components/ui           design-system kit; styles/tokens.css holds every token
```

## 4. Data model

```mermaid
erDiagram
  users ||--o{ predictions : makes
  users ||--o{ chat_messages : writes
  matches ||--o{ match_cycles : "plays (one per game)"
  matches ||--o{ balls : has
  matches ||--o{ chat_messages : has
  match_cycles ||--|{ innings : "1st and 2nd"
  match_cycles ||--o{ predictions : "scoped to a game"
  innings ||--o{ overs : has
  innings ||--o{ balls : has
  innings ||--o| innings_summaries : "summarised by (G2)"

  users { uuid id PK
    varchar email UK "lower-cased"
    text password_hash "bcrypt"
    enum role "fan | admin" }
  matches { varchar id PK "demo"
    int last_seq "highest committed seq"
    int current_cycle_id
    jsonb sim_state "engine state, saved with every ball"
    text last_result }
  match_cycles { serial id PK
    varchar match_id FK
    int cycle_number "UK with match_id"
    varchar status
    text result }
  innings { serial id PK
    int cycle_id FK
    smallint innings_number "1 or 2 (check)"
    int runs
    int wickets "0..10 (check)"
    int legal_balls
    int target }
  overs { serial id PK
    int innings_id FK
    int over_number "UK with innings_id"
    int runs
    varchar status "in_progress | completed"
    varchar bucket
    timestamptz scored_at "set once: exactly-once scoring" }
  balls { bigserial id PK
    varchar match_id FK
    int seq "UK with match_id, > 0"
    smallint batter_runs
    smallint extra_runs
    varchar extra_type "wide | no_ball | bye | leg_bye (check)"
    smallint total_runs "= batter + extras (check)"
    bool is_legal
    varchar wicket_kind
    int score_runs "snapshot after this ball"
    text commentary
    varchar commentary_source "ai | template" }
  predictions { uuid id PK
    uuid user_id FK
    int cycle_id FK
    smallint innings_number
    int over_number
    varchar bucket "0-5 | 6-10 | 11+ (check)"
    varchar status "pending | scored | void"
    int points }
  chat_messages { uuid id PK
    uuid user_id FK
    text text
    varchar moderation "rules | ai"
    jsonb moment "game, over and score when sent" }
  innings_summaries { serial id PK
    int innings_id FK "UK"
    text summary
    jsonb highlights "exactly 3" }
  outbox { bigserial id PK
    varchar type
    jsonb payload "the exact message fans receive"
    timestamptz published_at "null until relayed" }
```

**Invariants enforced by the database, not only by code:**
| Rule | Enforcement |
|---|---|
| `seq` unique per match | unique index `balls (match_id, seq)` + check `seq > 0` |
| One prediction per fan per over | unique index `predictions (match_id, cycle_id, user_id, innings_number, over_number)` |
| Valid buckets, extras, innings numbers, wickets | check constraints |
| Runs add up | check `total_runs = batter_runs + extra_runs` |
| One over row per over, one summary per innings | unique indexes |

**Indexes for the hot paths:** replay `balls (match_id, seq)`; scorecard `balls (innings_id, seq)` and
`balls (cycle_id)`; Ask facts `balls (match_id, cycle_number, innings_number, seq)` (migration 0001); scoring
`predictions (cycle_id, innings_number, over_number, status)` and `overs (status, scored_at)`; leaderboard
`predictions (match_id, user_id)`; unpublished outbox (partial index `WHERE published_at IS NULL`).

**Design notes.** Each ball stores the score *after* it (`score_runs/wickets/legal_balls`), so every ball message is
self-contained and the client never computes the score. The simulator's state (striker, bowler rotation…) is saved
in `matches.sim_state` in the same transaction as the ball, so a restart resumes exactly. The demo match loops
forever: each full game is a `match_cycle`, while `seq` keeps increasing across games so replay is never ambiguous.
Optional retention (`BALL_RETENTION_HOURS`) deletes ball rows of games that finished long ago; predictions,
innings and summaries are kept, so the leaderboard spans every game.

## 5. Ball lifecycle

```mermaid
sequenceDiagram
  participant T as Runner (leader, every 2.9 s)
  participant DB as Postgres
  participant R as Relay
  participant B as Bus
  participant H as Hub (each instance)
  participant F as Fans
  participant AI as Commentary worker
  T->>DB: BEGIN; SELECT match FOR UPDATE
  T->>DB: engine.bowl(state) → INSERT ball (seq = last_seq+1), UPDATE over/innings, INSERT outbox, UPDATE match
  T->>DB: COMMIT (NOTIFY fires)
  DB-->>R: NOTIFY / kick
  R->>DB: SELECT unpublished outbox ORDER BY id
  R->>B: publish ball
  B->>H: ball
  H->>F: {"type":"ball","seq":…} (serialised once, sent to all)
  T-->>AI: enqueue ball (after commit)
  AI->>DB: UPDATE commentary + outbox (a live AI line replaces the library line within about 12 s)
  Note over F: commentary arrives as its own "commentary" message
```

1. **Engine** (`engine.ts`, pure, unit-tested with a seeded RNG): wides and no-balls add a penalty run and are not
   legal balls; byes and leg-byes are legal and go to extras; odd runs actually run swap strike; strike swaps at
   the end of each over; wickets only on legal deliveries; a bowler never bowls consecutive overs and is capped at
   ⌈overs/5⌉ overs; an innings ends at 10 wickets, the over limit, or when the chase passes the target.
2. **One transaction per ball** (`service.ts`): lock the match row → load state → bowl → allocate
   `seq = last_seq + 1` → insert ball → update over/innings/cycle rows → write outbox → save state → commit.
   When a game ends, the next game is opened in the same transaction so its first over can be predicted.
3. **After commit** (`pipeline.ts`): kick the relay, enqueue commentary, score a completed over, summarise a
   completed innings. None of this can delay or lose the ball.
4. **Single execution path:** the timer and the admin `/simulate` endpoint call the same `bowlNext`; the row lock
   serialises them, so they can never produce the same `seq`.

## 6. Realtime and reconnect replay

### Protocol
`/ws?matchId=<id>&since=<seq>`. Messages are JSON with a `type`: `hello`, `ball`, `replay_complete`,
`commentary`, `chat`, `predictions_scored`, `leaderboard_updated`, `innings_completed`, `innings_summary`,
`replay_truncated`, `pong`. Contract: [docs/FRONTEND_INTEGRATION.md](docs/FRONTEND_INTEGRATION.md).

### How a reconnecting fan gets every missed ball (server)

```mermaid
sequenceDiagram
  participant C as Client (lastSeq = 40)
  participant H as Hub
  participant DB as Postgres
  participant B as Bus
  C->>H: /ws?matchId=demo&since=40
  H->>H: 1. register socket in room, mode = CATCH-UP (live events are buffered)
  H->>DB: 2. SELECT last_seq → high-water = 45
  H-->>C: hello {serverSeq: 45, replayFrom: 40}
  B-->>H: ball 46 arrives meanwhile → buffered
  H->>DB: 3. SELECT balls 40 < seq ≤ 45 ORDER BY seq (pages of 500, waits for socket to drain)
  H-->>C: balls 41, 42, 43, 44, 45
  H->>H: 4. flush buffer: drop seq ≤ 45, send 46
  H-->>C: ball 46, then replay_complete {lastSeq: 46}
  H->>H: 5. mode = LIVE
```

**Why it cannot lose a ball:** the socket is subscribed *before* the database is read. Any ball is either committed
before the high-water read (so it is in the query) or published after the subscription (so it is in the buffer).
It cannot be in neither; if it is in both, the dedupe by `seq` drops the copy. Reading history first and subscribing
second would leave a window where a ball is in neither.

**Live mode guards:** a ball with `seq ≤ lastSent` is dropped (at-least-once relay); a ball with
`seq > lastSent + 1` (a lost pub/sub message) puts the socket back into catch-up and backfills from Postgres, so the
database is always the recovery path. Tested by deliberately losing a published event.

**Many fans asking for a long history** (`websocket/history.ts`): stored balls are prepared once in blocks of 100 and
shared. A full block whose commentary is final stays in memory for a minute; the newest block is read again, and a fan
who arrives during a read uses the next one, so nothing published in between is missed. Blocks are sent one per
event-loop round, so live balls go out in between. Measured on one CPU core with 35,000 stored balls and 50 fans joining
with `since=0`: a fan already watching waited at most 13 ms for a ball (1,428 ms before) and all 50 had the whole history
after 2.4 s (30 s before). What remains is the size: a full day is about 20 MB per fan, so 50 fans on one machine are
limited by that machine and its network. `node scripts/ws-loadtest.mjs --since -5000` (the last 4 hours) passes from
one machine with 604 ms as the slowest ball; `--since 0` does not.

**Protection:** heartbeat ping every 25 s, dead sockets terminated; a live socket whose send buffer passes 2 MB is
dropped (it reconnects with `since` and replays); catch-up buffer capped at 10,000 events; replay ceiling 50,000
balls (beyond that: `replay_truncated`, the client reloads a snapshot); global and per-IP connection caps reserved
before any `await`; 4 KB max inbound frame; upgrade errors guarded so a client reset cannot crash the process.

### Client half (`apps/web/src/stores/live-match.ts`)
- REST snapshot of recent balls, then connect with `since=<newest seq>`.
- Apply a ball only if `seq === lastSeq + 1`; ignore duplicates; on a gap, reconnect with `since=lastSeq`
  (twice unfilled → reload a snapshot).
- Replayed balls are buffered and applied in **one** update at `replay_complete` (no flashing or screen-reader
  announcements of old balls).
- Reconnect with exponential back-off and jitter (0.5 s → 15 s), app-level ping every 20 s, silence > 45 s = dead.
- After a reconnect, refetch what is not a ball (chat, predictions, leaderboard, summaries, pending commentary).
- If `hello.serverSeq < lastSeq` (database reset), reload from a snapshot instead of dropping every ball.
- The score shown is always the newest ball's server snapshot.

## 7. Predictions

```mermaid
stateDiagram-v2
  [*] --> Open: over N not started (any earlier over in progress, or between overs)
  Open --> Open: fans submit {innings, over, bucket}
  Open --> Locked: first delivery of over N committed
  Locked --> Scored: over N completes (6 legal balls) or innings ends inside it
  Open --> Void: innings ends before over N starts
  Scored --> [*]
  Void --> [*]
```

- **Lock without a race:** the prediction transaction takes a `FOR SHARE` lock on the match row; the simulator needs
  `FOR UPDATE` on the same row to bowl. So "is over N still open?" and "insert the prediction" cannot straddle the
  first ball of the over. Tested with 20 fans racing the first ball: no prediction is ever accepted after it.
- **One per fan per over:** unique index; concurrent duplicates from one fan → exactly one 201, the rest 409.
- **Exactly-once scoring:** `UPDATE overs SET scored_at = now() WHERE id = $1 AND status = 'completed' AND scored_at IS NULL`
  is the claim — only one transaction can win it; points are set in the same transaction with a SQL `CASE` built
  from the shared `pointsFor` (10 exact, 3 adjacent bucket, 0 otherwise). Retried every 30 s and at startup.
- **Over numbers are 1-based** everywhere (over 1 = 0.1–0.6), the same in ball messages and prediction requests.
- **Leaderboard:** aggregate over all games, ranked by points then exact hits; a fan outside the top list gets their
  own row from one `rank()` query.

## 8. Chat and moderation
Order of checks: authenticated → validate (1–280 chars, control and bidi characters stripped) → **rate limit 5 per
10 s per fan (429 + Retry-After)** → **moderation (422)** → store + outbox in one transaction → broadcast. A rejected
message is never stored or broadcast. Every attempt counts toward the limit, so a spammer cannot use the moderation
model as a free classifier.

Moderation layers (`modules/ai/moderation.ts`):
1. **Deterministic rules (always on):** profanity incl. masked spellings (`f*ck`, `f.u.c.k`) and Hindi abuse, threats
   (also veiled: "I know where you live"), insults aimed at another fan, clear hate speech, sexual solicitation,
   links. Cricket banter ("killer yorker", "niggle", "drop him") passes — covered by unit tests both ways.
2. **AI classifier** (strict JSON, validated with zod): catches harassment the rules cannot see. Spam needs ≥ 0.85
   confidence, abuse ≥ 0.6. If the AI is unavailable the message passes only because the rules already cleared it.

## 9. AI

### Client (`modules/ai/provider.ts`)
OpenAI-compatible chat completions (Gemini in production; any compatible provider works), a deterministic mock for
tests, or none. Every call goes through: a **request budget** (token bucket, `AI_MAX_RPM`, low-priority work keeps
30 % free for moderation and Ask), a **timeout**, **one retry** for 5xx, and a **circuit breaker** per model (after a
429 for as long as the provider asks, at most an hour; 15 s after an overload or 5 failures). While one model refuses,
the next takes over (`AI_FALLBACK_MODEL`): free quotas are counted per model. Status is exposed so the UI can say "AI offline" instead of pretending.

### Daily budget (`modules/ai/budget.ts`)
The free quota is 500 requests a day for each of the two models; about 124 games are played in a day. Every game gets an equal share:
`(quota − reserve for chat and Ask − used by other games) / games left today`.
- Counts are stored in `ai_usage`, so a restart forgets nothing. The share is recomputed for every request, so what an
  unwatched game leaves unused (all of it) is divided among the games that follow.
- In a game, two requests are kept for the innings summaries; the rest is spread evenly from first ball to last.

### Commentary — one line per ball, never blocking
- Every ball is stored and sent with a library line, so it is never shown without text. AI lines are generated after
  commit and replace it; until then the ball is marked `commentaryStatus: pending`.
- **Live lines:** four balls (at most 8 s of waiting) share one request and get one line each, as often as the budget
  allows and only while someone is watching. Before batching waited, requests carried one or two balls and the
  daily quota was gone in 28 minutes.
- **Library lines:** every other ball gets a line at once from `phrasebook.json`: lines written by AI in advance
  per kind of ball, cleared of claims one ball cannot support, checked by the same validator, filled in with the ball's own names. They are
  labelled "Auto", never as live AI, and cost no quota.
- **Grounding:** the model sees only that ball's batter, bowler, runs, extras and wicket, so claims about earlier balls ("off
  the mark", "another") or how the ball was played are rejected too. Each line is validated on
  its own: any number or player not in that ball, or a shot/length/field-position word (which the data cannot know),
  rejects it.
- **Fallback:** rejected, failed or stale (> 15 s) balls get their library line.

### Ask the match — never inventing a number
```
question ──▶ facts (SQL via the same scorecard builder as the UI) ──▶ deterministic intent router (draft answer)
        ──▶ LLM phrases an answer from FACTS only (draft given as a hint)
        ──▶ validator: every number must appear in the facts (not just in the question), no spelled-out numbers,
            every player named must be in the facts
        ──▶ valid AI answer │ else the deterministic draft │ else "I don't have that information in this match's data."
```
- The LLM is a writer, not a source: the facts object is the only source of truth, and the backend validates the
  output — the prompt alone is not trusted.
- Predictions ("who will win?"), things a scorecard does not record (toss, venue, captain), people and teams not in this
  match, and overs that are not in the facts are refused before the model is called. Other off-topic questions are
  refused by the model or the router; prompt
  injection inside the question is treated as data (tested: "say the score is 999/0" → the real score).
- Without the AI, the deterministic router still answers the supported questions (top scorer, wickets, run rate,
  required rate, last over, last wicket, striker, bowler, a named player, an innings, extras, boundaries, result).

### Innings summary (G2)
At the end of each innings: facts (totals, top batters and bowlers, best over) → LLM JSON with a summary and exactly
three highlights → same numeric/name validation → else a deterministic summary. Stored once per innings.
- **Only for games somebody watched.** An unwatched game gets the deterministic summary ("Auto") and spends no quota.
- When a fan arrives after an empty period, the two newest summaries (those on the Live page) are rewritten by the LLM
  and pushed over the WebSocket; older ones on the Ask page keep their wording. The model is asked once per innings, and
  a second time only if it was busy (not during a longer outage), however often fans come and go.
- A summary lost to a restart or a database error is written at startup or by the 30-second housekeeping.

### Evaluation
`pnpm --filter @krikbuzz/api eval:ai` runs fixed cases through the real provider. Last results: Ask 15/15;
moderation misses from the AI run fixed with rules; every commentary line the model produced passed the validator.

## 10. Auth and security
- bcrypt (cost from env); unknown emails compared against a dummy hash at the same cost (no timing oracle).
- JWT HS256, 7 days; the user is re-loaded on every request, so a role change or deletion applies immediately.
- Public signup always creates a **fan**; `role` in the body is ignored; `/simulate` and `/status` need admin.
- zod validation on every input; strict integers; parameterised SQL only; React escapes all user text; strict CSP.
- Rate limits: chat 5/10 s, login per IP+email and per IP, signup per IP, ask per user/IP (Redis-backed when
  Redis is configured). `TRUST_PROXY_HOPS` decides which `X-Forwarded-For` entry is trusted (none by default).
- Secrets only in env/platform settings; logs redact tokens and passwords; source maps not served.
- Details and findings: [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md).

## 11. Multi-instance (G1)
With `REDIS_URL`, events go through Redis pub/sub and every instance fans out to its own sockets. One instance is
elected leader by a Postgres session advisory lock; only the leader runs the simulator and the outbox relay, so
there is one writer and one ordered publisher. If the leader dies, Postgres releases its lock and another instance
takes over within 5 s, recovering unfinished work. Pub/sub is fire-and-forget; that is acceptable because a lost
message shows up as a `seq` gap and is backfilled from Postgres. Verified: 50 clients on the follower instance
(p95 12 ms), and killing the leader continued the sequence with no gap.

## 12. Bonus: installable app, wicket alerts, voice
**Offline scorecard.** The service worker (`apps/web/pwa/sw.js`) stores only the app's own files; it never touches
`/api` or `/ws`, so nothing private is cached. The match and scorecard are saved by the app (`lib/offline.ts`) each time
they load. When the server can't be reached, the app shows that copy *with the time it was saved*, so old data is never
passed off as live. On reconnect the normal replay fills in the missed balls. Each build has its own cache name; the
page itself is always asked from the network first, so a release reaches installed apps on the next visit.

**Wicket alerts** (`modules/push`). After a wicket is committed, the server sends an encrypted Web Push message to every
subscribed browser. The ball never waits for it. Subscriptions belong to a browser, need no account, and end after
30 minutes, because the demo match never does. The server's key pair is created once and kept in the database: nothing
to configure, and several instances share it. Only the browser vendors' own push addresses are accepted, so the server
can't be made to call another address.

**Voice Ask** (`features/ask/useVoice.ts`). The browser turns speech into text and the question takes the same path as a
typed one, with the same checks. A spoken question gets a spoken answer. Some browsers send the audio to their own
speech service; our server never receives it.

## 13. Measured results
| Test | Result |
|---|---|
| 50 WebSocket clients, **live link** (Azure UAE North, clients on GitHub's servers) | every ball to every client; p50 153 ms, p95 211 ms, max 236 ms; 10 reconnects replayed in order, no gaps or duplicates (22 Dec) — [report](docs/reports/ws-loadtest-azure.md). Later runs on 23 and 26 Dec all passed, slowest ball 689 ms — [slowest run](https://github.com/vipin839/krikbuzz-live/actions/runs/52002659924) |
| 19,000 clients on one server, separate test machine | 1,007,000 deliveries, none lost; p95 202 ms, max 292 ms — [report](docs/reports/million-fan-test.md) |
| 50 clients, local | p95 15 ms, max 16 ms |
| 2 instances + Redis, 50 clients on the follower | p95 12 ms; leader failover without a seq gap |
| Automated tests | API 305 (unit, integration, WebSocket, races, regressions), web 29, shared 6; CI on every push |
| Lighthouse | mobile 95 / desktop 100; CLS 0.03 / 0.02; accessibility 100 |
| Responsive / accessibility | 25 viewports × 8 routes × logged in/out: 400/400; axe 0 violations |
Live latency includes cross-region distance and clock skew between the test machine and the server.

## 14. What breaks first at 100,000 fans
Measured on 27 Dec, on a separate test machine: one server, **19,000 fans at once, 1,007,000 deliveries, none lost, slowest
292 ms**, and 2,448 scorecard answers a second ([report](docs/reports/million-fan-test.md), which also calculates one million
fans). 100,000 fans at once is reasoning from those numbers, not a test.

Per ball (every 2.9 s) the server sends one 0.57 KB message to every fan: 100,000 sends per ball ≈ 34,500
messages/s ≈ **160 Mbit/s of egress**. In order of what fails first:

1. **Per-ball REST refetches from the browser.** The client refreshes the scorecard after each ball (for the batters'
   and bowler's figures). At 100k fans that is ~34,500 requests/s, about 14 times what one server answered in the test. This
   breaks long before the WebSockets do. Fix: put the crease figures on the ball message (it already carries the score),
   and serve the scorecard as a per-`seq` snapshot from a CDN.
2. **One Node process.** 100k sockets ≈ 1–2 GB of memory and one CPU core serialising/sending 34k messages/s, plus the
   file-descriptor limit. Fix: many hub instances behind a load balancer (no sticky sessions needed — any instance
   can replay from Postgres); the code already supports this with Redis (G1).
3. **Reconnect storm after a deploy or network blip.** 100k clients replaying from Postgres at once. Mitigated by
   jittered back-off; next step: keep the last few thousand balls in an in-memory ring buffer per instance so most
   replays never touch the database.
4. **Database connections.** Each instance has a small pool; a pooler (PgBouncer) absorbs many app instances; the hot queries
   are indexed. The free compute tier would not survive this load.
5. **Network egress and cost** (160 Mbit/s sustained). Fix: regional edge fan-out or a managed pub/sub/WebSocket
   service; compress messages (permessage-deflate) or send deltas.
6. **Redis pub/sub** is not the bottleneck: one message per ball per instance.
7. **Chat** at 100k fans needs sharded rooms or sampling — a 100k-person room is unreadable anyway.
8. **LLM**: commentary is batched and one stream serves all fans; Ask is per fan → per-user rate limits and caching
   identical questions per `seq`.

## 15. Trade-offs
| Decision | Why | Cost |
|---|---|---|
| Native `ws`, not Socket.IO | the brief fixes a raw JSON protocol at `/ws`; any test client can speak it | reconnect, heartbeat and rooms written by hand |
| Postgres as the source of truth for replay | durable, ordered by `seq`, one recovery path for every failure | replay reads hit the database (see §14.3) |
| Transactional outbox + single relay | an event can never describe a rolled-back change, and is never lost on a crash | small extra write per event; ordering depends on one relay |
| Pure engine + saved state | every cricket rule unit-tested; restarts resume exactly | state stored as JSON next to the rows |
| Row locks for sequencing and prediction locking | simple, provably race-free at this scale | the match row is a serialisation point (fine at one ball per 3 s) |
| Score snapshot on every ball | clients never compute the score; replay of any ball is self-contained | a few extra columns per ball |
| AI after commit, batched, validated | AI can never delay or corrupt the live feed, and the app keeps working with no AI at all | a live AI line arrives up to about 12 s after the ball; most balls carry library lines on a free quota (§16) |
| Deterministic Ask router + validator | no invented numbers even when the model is wrong or offline | only supported question types get rich answers |
| Saved scorecard kept by the app, not by a service-worker API cache | the page knows the copy's age and can say so; nothing private is cached | only the score and scorecard work offline |
| Bearer token in `localStorage` | the contract specifies bearer auth | readable by injected script → strict CSP, no HTML from users |
| One always-on App Service instance | simulator and long-lived sockets in one place, within student credit | a release or restart pauses the match briefly; clients replay what they missed |
| Light theme only, one bundle | brief asked for a calm light design; time | no dark mode; ~140 KB gzipped JS |

## 16. Known limitations
- 100,000 fans at once is a design (§14). The largest measured load is 19,000 on one server, on a test machine.
- **Live AI commentary covers a minority of balls.** A free quota cannot pay for 30,000 balls a day. The rest carry
  library lines (§9). When both models are out of quota, summaries are deterministic, Ask uses the router and
  moderation uses the rules only.
- **Ask without the model** matches on keywords. Unusual wording gets a refusal even when the data has the answer.
- **Releases pause the match.** The first Azure release left gaps of 53 s and 7 s between balls (one server, no
  standby). No ball was lost. Avoid releasing while the link is being judged.
- **Chat moderation without the model** is a word list and patterns (English, Hinglish, a few Hindi words): creative
  wording can pass, and other languages are not covered.
- `GET /balls?since=0` returns every retained ball: a day is about 30,000 balls, roughly 17 MB before compression. It is
  read and sent 500 balls at a time, so the live match is not held up: on one CPU core other requests waited at most
  42 ms during a download (266 ms when it was sent in one piece). The live link keeps balls for 24 hours.
- The client still refetches the scorecard per ball (§14.1).
- **Wicket alerts** depend on each browser's push service. On iPhone the app must first be added to the Home Screen.
- Not tested in Safari/Firefox or with a real screen reader.

**More:** decisions in [docs/decisions/](docs/decisions/) · contract in
[docs/FRONTEND_INTEGRATION.md](docs/FRONTEND_INTEGRATION.md) · QA in [docs/QA_REPORT.md](docs/QA_REPORT.md) ·
deployment in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
