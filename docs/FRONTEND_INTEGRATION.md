# Frontend integration contract

Frozen on 21 Dec 2026 after the backend suite passed (87 tests, see `apps/api/test`).
Types referenced below live in `packages/shared/src/types.ts` and are imported by the web app,
so a contract change breaks the build instead of silently breaking the UI.

## Basics
- **Base URL:** same origin as the web app. REST under `/api`, WebSocket at `/ws`.
  In development Vite proxies both to the API (`apps/web/vite.config.ts`).
- **Auth:** `Authorization: Bearer <token>`; token from signup/login, valid 7 days (`JWT_EXPIRES_IN`).
  The server re-loads the user on every request; roles are never taken from the token alone.
- **Errors:** every non-2xx response has the same body:
  ```json
  { "error": { "code": "PREDICTION_LOCKED", "message": "human readable", "details": {} } }
  ```
  | status | meaning in the UI |
  |---|---|
  | 400 `BAD_REQUEST` / `BAD_JSON` | form validation (`details` = `[{path, message}]`) |
  | 401 `UNAUTHORIZED` / `INVALID_CREDENTIALS` | sign in again (clear the stored token) |
  | 403 `FORBIDDEN` | not allowed for this role |
  | 404 `NOT_FOUND` | unknown match |
  | 409 `EMAIL_TAKEN` / `DUPLICATE_PREDICTION` / `PREDICTION_LOCKED` | explain, no retry |
  | 422 `MESSAGE_REJECTED` (`details.category`) / `INVALID_OVER` | chat blocked by moderation |
  | 429 `RATE_LIMITED` (`details.retryAfterMs`, `Retry-After` header) | show a countdown |
  | 500 `INTERNAL` | generic error with retry |

## REST endpoints
| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| GET | `/api/health` | – | – | `{ "status": "ok" }` |
| POST | `/api/auth/signup` | – | `{ email, password (8+), name (2-40) }` | 201 `AuthResponse { token, user }` (always `role: "fan"`) |
| POST | `/api/auth/login` | – | `{ email, password }` | `AuthResponse` |
| GET | `/api/auth/me` | bearer | – | `{ user: PublicUser }` |
| GET | `/api/matches` | – | – | `{ matches: MatchSummary[] }` |
| GET | `/api/matches/:id` | – | – | `{ match: MatchSummary }` |
| GET | `/api/matches/:id/balls?since=<seq>&limit=<n>` | – | `since` default 0, `limit` default and max 50,000 | `{ balls: Ball[], hasMore, nextSince }` ascending `seq` |
| GET | `/api/matches/:id/scorecard` | – | – | `{ scorecard: Scorecard }` current game, both innings |
| GET | `/api/matches/:id/summaries` | – | – | `{ summaries: InningsSummary[] }` newest first |
| POST | `/api/matches/:id/predictions` | bearer | `{ innings: 1\|2, over: 1..20, bucket: "0-5"\|"6-10"\|"11+" }` | 201 `{ prediction: Prediction }` |
| GET | `/api/matches/:id/predictions/me` | bearer | – | `{ predictions: Prediction[], window: PredictionWindow \| null }` |
| GET | `/api/matches/:id/leaderboard` | optional | – | `{ leaderboard: LeaderboardEntry[], me: LeaderboardEntry \| null }` |
| POST | `/api/matches/:id/chat` | bearer | `{ text }` (1-280 chars) | 201 `{ message: ChatMessage }` |
| GET | `/api/matches/:id/chat` | – | – | `{ messages: ChatMessage[] }` oldest first, last 50; `moment` is the game, over and score when it was sent (null for older messages) |
| POST | `/api/matches/:id/ask` | optional | `{ question }` (2-300 chars) | `{ answer, source: "ai"\|"rules", intent, grounded: true, asOfSeq }` |
| POST | `/api/matches/:id/simulate` | admin | `{ outcome?: "dot"\|"1"\|"2"\|"3"\|"4"\|"6"\|"wicket"\|"wide"\|"no_ball"\|"bye"\|"leg_bye", count?: 1..12 }` | 201 `{ balls: Ball[] }` |
| GET | `/api/ai/status` | – | – | `{ provider, state: "disabled"\|"ok"\|"degraded"\|"unavailable", ... }` |
| GET | `/api/status` | – | – | instance, leader, bus, simulator and socket stats |

### Numbering conventions
- `over` is **1-based** everywhere: deliveries `0.1`–`0.6` belong to over 1. A ball's `over` field and a
  prediction's `over` use the same numbering, so "predict the next over" is `match.predictionWindow`.
- `score.overs` is cricket notation from **legal balls only** (`"12.3"`).
- `ballInOver` = legal balls in this over after the delivery (0-6); `deliveryInOver` counts every delivery.

### Prediction rules (UI must reflect them)
- `match.predictionWindow` is the over the UI should offer. Any over that has **not started** is accepted.
- The over locks when its first delivery is committed → 409 `PREDICTION_LOCKED`.
- One per fan per over → 409 `DUPLICATE_PREDICTION`.
- Scored when the over ends (10 exact bucket, 3 adjacent, 0 otherwise); predictions for overs that can no
  longer happen (innings ended) become `void`.

## WebSocket `/ws?matchId=<id>&since=<seq>`
- `since` omitted → no history, live balls from now. `since=N` → every ball with `seq > N`, in order,
  then live. Bad params → HTTP 400 on upgrade, unknown match → 404.
- Messages (`ServerMessage` union), all JSON with a `type`:

| type | when | payload |
|---|---|---|
| `hello` | first message | `{ matchId, serverSeq, replayFrom, instanceId }` |
| `replay_truncated` | gap > 50,000 balls, or the oldest missed balls are no longer stored | `{ requestedSince, resumedFrom }` → reload snapshot via REST |
| `ball` | every delivery (replayed or live) | `Ball` fields + `type` |
| `replay_complete` | after replay (when `since` given) | `{ lastSeq, replayed }` |
| `commentary` | the final line of a ball: replaces the library line the ball arrived with | `{ seq, commentary, commentarySource: "ai"\|"template" }` |
| `chat` | new chat message | `{ message: ChatMessage }` |
| `predictions_scored` | an over finished | `{ result: OverResult, scoredCount }` |
| `leaderboard_updated` | points changed | `{ matchId }` → refetch leaderboard |
| `innings_completed` | innings ended | `{ cycle, innings, runs, wickets, overs, result }` |
| `innings_summary` | summary stored, or rewritten by the AI when a fan arrives: replace the one with the same `cycle` + `innings`, or refetch | `{ summary: InningsSummary }` |
| `pong` | reply to `{"type":"ping"}` | `{ t }` |

### Client procedure (implemented in `apps/web/src/stores/live-match.ts` + `apps/web/src/hooks/useLiveMatch.ts`)
1. Keep `lastSeq` = highest ball seq applied.
2. Connect with `since=lastSeq` (first load: `since` = seq of the newest ball fetched over REST).
3. On `ball`: ignore if `seq <= lastSeq` (duplicate); apply if `seq === lastSeq + 1`;
   if `seq > lastSeq + 1` (gap) close and reconnect with `since=lastSeq`.
4. On close: reconnect with exponential back-off + jitter (0.5 s → 15 s), keep the UI's data meanwhile.
5. Send `{"type":"ping"}` every 20 s; no message for 45 s → treat as dead and reconnect.
6. The server is authoritative: the score shown is the `score` snapshot carried by the latest ball.

## Loading and failure conditions
- Match not reachable → error state with retry; data already on screen stays.
- Socket states: `connecting`, `live`, `reconnecting`, `offline` (browser offline event).
- AI unavailable: commentary arrives as `template` lines; `ask` answers come with `source: "rules"`;
  the UI labels both honestly.
