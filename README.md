# Krikbuzz Live

A real-time cricket match centre: live scoreboard, ball-by-ball feed with AI commentary, over-by-over
predictions with a leaderboard, moderated fan chat and "Ask the match" — driven by an always-live simulated match
(`demo`) that bowls a ball every 2.5 seconds, forever.

> Built solo for India AI Open 2026, Round 2 (Full Stack Developer · Build).
> **Live link:** https://krikbuzz-live.azurewebsites.net · Deployment guide: [docs/DEPLOYMENT_AZURE.md](docs/DEPLOYMENT_AZURE.md)

![Match centre](docs/screenshots/match-centre-desktop.png)

| Phone | Offline: saved scorecard | Predictions |
|---|---|---|
| ![Live match on a phone](docs/screenshots/match-centre-mobile.png) | ![Saved scorecard without a connection](docs/screenshots/offline-mobile.png) | ![Predict the next over](docs/screenshots/predict-mobile.png) |

## Test logins (live link)
| Role | Email | Password |
|---|---|---|
| Fan | `fan@krikbuzz.live` | `KrikbuzzFan#2026` |
| Admin (can call `POST /api/matches/demo/simulate`) | `admin@krikbuzz.live` | `KrikbuzzAdmin#2026` |

Or sign up — public signup always creates a fan. A local copy uses the accounts in your `.env`
(`fan@example.com` / `change-me-fan` and `admin@example.com` / `change-me-admin` unless you change them).

## Feature status (verified — see [docs/QA_REPORT.md](docs/QA_REPORT.md))
| Requirement | Status | How it was verified |
|---|---|---|
| M1 Auth and roles | ✅ | bcrypt + JWT bearer; roles enforced server-side; forged/expired tokens and role escalation tested |
| M2 Live feed and data model | ✅ | every delivery stored with a unique, increasing `seq`; legal-ball overs, extras, run rate; scorecard checked against stored balls |
| M3 Realtime + reconnect replay | ✅ | `/ws?matchId=&since=`: catch-up buffer → DB replay → dedupe → live; 50 clients p95 15 ms; reconnects gap-free; races tested |
| M4 Predictions and leaderboard | ✅ | locked at the over's first ball (row lock), one per fan per over (unique index), scored exactly once 10/3/0 |
| M5 Fan chat | ✅ | realtime, 5 msgs / 10 s → 429, rules + AI moderation → 422, never stored when rejected |
| M6 AI commentary / Ask the match | ✅ within a free quota | the daily Gemini quota is shared equally between games: some balls get a live AI line ("AI"), the others a line AI wrote in advance ("Auto") ([how](ARCHITECTURE.md#9-ai)); commentary off the live path and validated per ball; answers from SQL facts with numeric/name validation and honest refusals |
| M7 Product quality | ✅ | responsive 400/400 cells, axe 0 violations, Lighthouse 95 mobile / 100 desktop, loading/empty/error states |
| G1 Redis 2-instance fan-out | ✅ (local) | 2 instances + Redis, 50 clients on the follower; leader failover without a seq gap |
| G2 AI innings summary | ✅ | 3 highlights + summary per innings, validated against stored facts; AI wording for games somebody watched, a deterministic summary otherwise |
| Bonus: installable app, offline scorecard | ✅ | reload without a connection shows the last score and full scorecard with the time they were saved; checked in Chromium |
| Bonus: push alerts for wickets | ✅ | "Alerts" button; one alert per wicket, off the live path, ends after 30 minutes; received on a real phone from the live link |
| Bonus: voice "Ask the match" | ✅ where the browser supports it | microphone button in Ask, tried on a real phone; same checks as a typed question; the answer is read aloud |
| Live deployment | ✅ | Azure App Service + PostgreSQL (UAE North), always on; 50 clients on the live link: p95 211 ms, 10 reconnects gap-free ([report](docs/reports/ws-loadtest-azure.md)) |

## Stack
TypeScript monorepo (pnpm): **Express 5 + native `ws` + PostgreSQL (Drizzle)** on the server, **React + Vite +
Tailwind** on the web, optional **Redis** pub/sub for multi-instance fan-out, **Gemini** through an
OpenAI-compatible adapter (any compatible provider works). Architecture and trade-offs:
[ARCHITECTURE.md](ARCHITECTURE.md).

```
apps/api          Express API, WebSocket hub, simulator, outbox relay, AI services (+ tests)
apps/web          React client (mobile-first), live store, design system page (/design-system)
packages/shared   Wire types + pure cricket/prediction maths shared by both
infra/azure/      Azure templates, one-time setup script, budget alert script
scripts/          50-client WebSocket load + reconnect test
docs/             Integration contract, design, QA reports, deployment, decisions
```

## Run locally
Requirements: Node 22.9+, pnpm 10, Docker for PostgreSQL and Redis. With your own PostgreSQL 14+ instead: run
`createdb krikbuzz && createdb krikbuzz_test` and set `DATABASE_URL` in `.env` (and `TEST_DATABASE_URL` for the tests).
```bash
pnpm install
```
```bash
docker compose up -d          # Postgres + Redis
```
```bash
cp .env.example .env          # set JWT_SECRET; AI is optional (AI_PROVIDER=none uses labelled fallbacks)
```
```bash
pnpm dev                      # API on :8080 (migrates, seeds accounts, starts the simulator) + web on :5173
```
Production-like, API + WebSocket + built app on http://localhost:8080 (use one of the two):
```bash
pnpm build && pnpm start                    # with the Postgres from above
```
```bash
docker compose --profile app up --build     # everything in Docker: app, Postgres and Redis
```

## Tests
```bash
docker compose exec postgres createdb -U postgres krikbuzz_test   # once: the tests use their own database
```
```bash
pnpm test                     # shared + web unit tests, API unit/integration/WebSocket/race tests (needs Postgres)
```
```bash
pnpm --filter @krikbuzz/api eval:ai                       # real-model AI evaluation (needs an AI key)
```
```bash
node scripts/ws-loadtest.mjs http://localhost:8080 --report docs/reports/ws-loadtest-local.md
```
CI runs typecheck, all tests against Postgres and the production build on every push (`.github/workflows/ci.yml`).

## API (contract unchanged from the brief)
`GET /api/health` · `POST /api/auth/signup` · `POST /api/auth/login` · `GET /api/matches` ·
`GET /api/matches/:id/balls?since=<seq>` · `POST /api/matches/:id/predictions` · `GET /api/matches/:id/leaderboard` ·
`POST /api/matches/:id/chat` · `POST /api/matches/:id/ask` · `POST /api/matches/:id/simulate` (admin) ·
WebSocket `/ws?matchId=<id>&since=<seq>`. Added for alerts: `GET /api/push/key` · `POST /api/matches/:id/push/subscribe` ·
`POST /api/push/unsubscribe`. Full request/response shapes and event types:
[docs/FRONTEND_INTEGRATION.md](docs/FRONTEND_INTEGRATION.md).

## Documentation
- [ARCHITECTURE.md](ARCHITECTURE.md) — design, data model, reconnect replay, trade-offs
- [docs/FRONTEND_INTEGRATION.md](docs/FRONTEND_INTEGRATION.md) — API and WebSocket contract
- [docs/UI_REFERENCE_ANALYSIS.md](docs/UI_REFERENCE_ANALYSIS.md) — design direction and tokens
- [docs/QA_REPORT.md](docs/QA_REPORT.md) — QA loop results, with per-area reports
- [docs/REQUIREMENTS_CHECK.md](docs/REQUIREMENTS_CHECK.md) — every requirement, its proof and what is open
- [docs/DEPLOYMENT_AZURE.md](docs/DEPLOYMENT_AZURE.md) — live setup; [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — alternative (Render + Neon)
- [AI_USAGE_LOG.md](AI_USAGE_LOG.md) — where AI helped, what it got wrong, what was checked

## Known limitations
Free-tier LLM quota (most balls carry AI lines written in advance, labelled "Auto"; live AI lines are rationed); 100k-fan scale is a
reasoned design, not a measurement; offline covers the score and scorecard only; iPhones show alerts only after Share → Add to
Home Screen; voice needs a browser with speech recognition (Firefox has none: the button is hidden); English only; light theme only; not tested in Safari/Firefox or with a real
screen reader.

## AI usage
Built with Claude Code as a coding agent; every change was tested and reviewed. What was delegated, verified and
rejected is logged in [AI_USAGE_LOG.md](AI_USAGE_LOG.md).
