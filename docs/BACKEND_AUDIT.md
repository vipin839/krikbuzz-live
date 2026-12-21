# Backend audit

Reviewer: independent agent with `clean-backend`, `code-review` (high) and manual security checks
(raw report: [`qa/evidence/backend-findings.md`](qa/evidence/backend-findings.md)). Fixes in commits
`4bfa609`, `34ac3ec`, `801e380` (+ compression in `45d2426`). Regression tests:
`apps/api/test/integration/regressions.test.ts`.

| # | Sev | Finding | Root cause | Fix | Verified by | Status |
|---|---|---|---|---|---|---|
| F1 | P0 | A client resetting the connection mid-upgrade crashed the process | no `error` listener on the raw socket across the `await` before `handleUpgrade` | guard listener + release; `uncaughtException` ignores ECONNRESET/EPIPE only | regression test: 20 resets, server healthy, 0 leaked slots | FIXED |
| F2 | P1 | Test logins rejected | `node --env-file` treats unquoted `#` as a comment | values quoted; `.env.example` warns | login with `KrikbuzzFan#2026` → 200 | FIXED |
| F3 | P1 | Failed startup left `leader:true` with no simulator | `leader` set before `onElected`; not reset on error | give leadership up + `onLost()` in the catch | regression test | FIXED |
| F4 | P1 | "Every ball after seq" capped (1000 REST / 2000 WS) | default page size and replay cap | default = all retained balls (ceiling 50,000); WS ceiling 50,000; optional `BALL_RETENTION_HOURS` bounds history | regression test `since=0` returns all | FIXED |
| F5 | P2 | Over 1 of each game could never be predicted | new cycle created and bowled in one tick | next game opened in the transaction that ends the previous one | integration test asserts window `innings 1, over 1` | FIXED |
| F6 | P2 | `since` > 2³¹−1 → 500 | no upper bound vs Postgres `integer` | `.max(2147483647)` | regression test → 400 | FIXED |
| F7 | P2 | Per-IP limits bypassed by spoofing `X-Forwarded-For` | `trust proxy` hard-coded; hub used left-most XFF | `TRUST_PROXY_HOPS` (default 0); hub uses the trusted hop | regression test: spoofed header still 429 | FIXED |
| F8 | P2 | WS caps exceedable by parallel upgrades | check-then-increment across `await` | slot reserved before `await`, released on every exit path | code + F1 test | FIXED |
| F9 | P2 | AI over budget, no back-off; moderation fell back to rules | budget above provider quota; one call per ball | circuit breaker (30 s after 429), 12 RPM budget, micro-batched commentary | real-model run shows breaker opening | FIXED |
| F10 | P2 | Ask validator accepted numbers from the question and number words | allowed set included the question | facts-only numbers; number words rejected | unit tests | FIXED |
| F11 | P2 | Moderation flagged markup/short posts as spam | prompt + 0.6 threshold | "markup is not spam" + spam needs 0.85 | prompt/threshold reviewed; real-model re-check pending quota | FIXED (re-test pending) |
| F12 | P2 | Failed over scoring retried only on leader change | fire-and-forget, backlog only at election | backlog every 30 s in leader housekeeping | code | FIXED |
| F13 | P2 | Blank page over plain HTTP by IP | Helmet `upgrade-insecure-requests` | disabled; HSTS only in production | regression test on CSP header | FIXED |
| F14 | P2 | Ask facts query scanned `balls` | no matching index | index `(match_id, cycle_number, innings_number, seq)` (migration 0001) | migration applied | FIXED |
| F15 | P3 | Word filter blocked "Randiv", "bc" (because) | short prefix stems | exact tokens only | unit tests (allow list) | FIXED |
| F16 | P3 | `z.coerce` accepted booleans/arrays | coercion on JSON bodies | integer or digit-string only | regression test | FIXED |
| F17 | P3 | Chat history of unknown match → 200 | missing existence check | 404 | regression test | FIXED |
| F18 | P3 | `/api/status` public with internals | — | admin only; `/api/ai/status` returns `{state, provider}` | regression test | FIXED |
| F19 | P3 | Leaderboard `me` loaded 100k rows | fallback via full board | one SQL with `rank()` | API tests | FIXED |
| F20 | P3 | No per-IP cap across emails (spraying) | limiter keyed by IP+email only | extra 100/min per IP | code | FIXED |
| F21 | P3 | Dummy bcrypt cost fixed at 10 | constant | uses configured rounds | code | FIXED |
| F22 | P3 | No DB query deadline | none set | `query_timeout` 15 s (client-side, works through poolers) | code | FIXED |
| F23 | P3 | `BALL_RETENTION_DAYS` did nothing | not implemented | `BALL_RETENTION_HOURS` pruning in leader housekeeping | code | FIXED |

**Contract check** (reviewer, after fixes re-run by tests): all ten required endpoints and `/ws?matchId=&since=`
unchanged in path, method, request and response shape.
