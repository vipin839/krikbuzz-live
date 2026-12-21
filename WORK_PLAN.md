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
- [ ] Express app, health endpoint, logging, graceful shutdown

### Phase 2 — Auth and matches
- [ ] Signup / login, bcrypt, JWT bearer, fan/admin roles, admin bootstrap
- [ ] `GET /api/matches`, `GET /api/matches/:id/balls?since=`

### Phase 3 — Simulator
- [ ] Pure engine (legal balls, extras, strike, wickets, innings, cycles) + unit tests
- [ ] Persistent service: one transaction per ball, `seq` allocation, restart recovery
- [ ] Single runner via Postgres advisory lock; admin `simulate` goes through same path

### Phase 4 — Realtime
- [ ] Transactional outbox + relay
- [ ] In-memory bus; Redis bus (G1)
- [ ] `/ws` hub: catch-up buffer, replay, dedupe, heartbeat, backpressure
- [ ] WebSocket integration tests; 50-client load script

### Phase 5 — Predictions and leaderboard
- [ ] Lock at first delivery of the over (row lock), unique per fan per over
- [ ] Exactly-once scoring when the over completes; leaderboard

### Phase 6 — Chat
- [ ] Persist + broadcast, 5 msgs / 10 s (429), moderation (422)

### Phase 7 — AI
- [ ] Provider abstraction (OpenAI-compatible, mock, none) with budget, timeout, retry
- [ ] Async commentary with transparent template fallback
- [ ] Ask the match: facts from SQL → LLM → numeric validation → deterministic fallback
- [ ] Innings summary (G2)

### Phase 8 — Frontend (see UI/UX prompt)
- [ ] Reference analysis → `docs/UI_REFERENCE_ANALYSIS.md`
- [ ] Design tokens and component kit
- [ ] Match centre, scorecard, predictions, leaderboard, chat, ask, auth
- [ ] WebSocket hook with seq dedupe and gap recovery
- [ ] Responsive checks 320 → 1920, zoom 200%, reduced motion

### Phase 9 — Verification
- [ ] Full test suite green in CI
- [ ] 50-client run with report in `docs/reports/`

### Phase 10 — Deploy
- [ ] Docker image, always-on host, managed Postgres, AI key configured
- [ ] Incognito smoke test on the live link

### Phase 11 — Submission
- [ ] README feature status verified, ARCHITECTURE complete, AI_USAGE_LOG truthful
- [ ] WALKTHROUGH_PREP.md
- [ ] Secret scan of the full git history

## Open external dependencies (need the owner)
- Hosting account (always-on Node process with WebSockets)
- Managed Postgres (and optionally Redis)
- LLM API key (Groq recommended: low latency, OpenAI-compatible)
