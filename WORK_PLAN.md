# Work plan — Krikbuzz Live

Round 2 window: 21 Dec – 27 Dec 2026 (IST). Solo build. This file is updated as work progresses;
a box is ticked only after the feature has been run and checked, not when code merely exists.

## Order of work

Backend → backend verification → UI/UX planning → design system → frontend → integration →
end-to-end tests → visual refinement → deploy → docs and walkthrough prep.

## Phases

### Phase 0 — Reconnaissance and foundation
- [x] Inspect repository (fresh: initial commit only, 21 Dec)
- [x] Choose stack and record decisions (`docs/decisions/`)
- [x] pnpm monorepo: `apps/api`, `apps/web`, `packages/shared`
- [x] `.env.example`, WORK_PLAN, ARCHITECTURE (initial), README (initial), AI_USAGE_LOG

### Phase 1 — Infrastructure
- [x] Validated env config (zod)
- [x] Drizzle schema + first migration (10 tables, DB constraints)
- [x] Express app, health endpoint, logging, graceful shutdown

### Phase 2 — Auth and matches
- [x] Signup / login, bcrypt, JWT bearer, fan/admin roles, admin bootstrap
- [x] `GET /api/matches`, `GET /api/matches/:id/balls?since=`

### Phase 3 — Simulator
- [x] Pure engine (legal balls, extras, strike, wickets, innings, cycles) + unit tests
- [x] Persistent service: one transaction per ball, `seq` allocation, restart recovery
- [x] Single runner via Postgres advisory lock; admin `simulate` goes through same path

### Phase 4 — Realtime
- [x] Transactional outbox + relay
- [x] In-memory bus; Redis bus (G1)
- [x] `/ws` hub: catch-up buffer, replay, dedupe, heartbeat, backpressure
- [x] WebSocket integration tests; 50-client load script

### Phase 5 — Predictions and leaderboard
- [x] Lock at first delivery of the over (row lock), unique per fan per over
- [x] Exactly-once scoring when the over completes; leaderboard

### Phase 6 — Chat
- [x] Persist + broadcast, 5 msgs / 10 s (429), moderation (422)

### Phase 7 — AI
- [x] Provider abstraction (OpenAI-compatible, mock, none) with budget, timeout, retry
- [x] Async commentary with transparent template fallback
- [x] Ask the match: facts from SQL → LLM → numeric validation → deterministic fallback
- [x] Innings summary (G2)

### Phase 8 — Frontend (see UI/UX prompt)
- [x] Reference analysis → `docs/UI_REFERENCE_ANALYSIS.md`
- [x] Design tokens and component kit; living style guide at `/design-system`
- [x] Match centre, scorecard, predictions, leaderboard, chat, ask, auth
- [x] WebSocket store with seq dedupe and gap recovery (+ unit tests)
- [x] Browser journey (signup → predict → chat → 422 → ask → offline/reconnect → sign out) in Chromium
- [x] No page-level horizontal overflow: 6 routes × 11 widths (320–1920)
- [x] QA loop: 4 independent audits, all P0/P1 fixed, responsive 400/400, axe 0, Lighthouse 95/100 (docs/QA_REPORT.md)

### Phase 9 — Verification
- [x] Full test suite green in CI
- [x] 50-client run, local single instance (`docs/reports/ws-loadtest-local.md`)
- [x] 50-client run against the follower of a 2-instance Redis setup (`docs/reports/ws-loadtest-two-instances.md`)
- [x] Leader failover: killed the simulator instance, the other took over, seq continued without gap
- [x] 50-client run against the live link (`docs/reports/ws-loadtest-live.md`)

### Phase 10 — Deploy
- [x] Docker image, managed Postgres, AI key configured
- [ ] Host really always on (22 Dec check: the service slept, no monitor request was arriving)
- [ ] AI budget that respects the 500 requests/day free quota
- [ ] Database plan that lasts until 28 Feb
- [ ] Ask fallback refuses questions the data cannot answer
- [ ] Incognito smoke test on the live link

### Phase 11 — Submission
- [ ] README feature status verified, ARCHITECTURE complete, AI_USAGE_LOG truthful
- [x] WALKTHROUGH_PREP.md
- [ ] Secret scan of the full git history

## Open external dependencies (need the owner)
- Hosting account (always-on Node process with WebSockets)
- Managed Postgres (and optionally Redis)
- LLM API key (Groq recommended: low latency, OpenAI-compatible)

## Notes
- AI features are verified with the deterministic `mock` provider in tests. A real provider key has not been
  configured yet, so real-model output quality is still unverified (needs `AI_API_KEY`).
