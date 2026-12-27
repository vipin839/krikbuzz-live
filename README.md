# Krikbuzz Live

A real-time cricket match centre: live scoreboard, ball-by-ball feed with AI commentary, over-by-over
predictions with a leaderboard, moderated fan chat and "Ask the match" — driven by an always-live simulated match
(`demo`) that bowls a ball every 3 seconds, forever.

> Built solo for India AI Open 2026, Round 2 (Full Stack Developer · Build).
> **Live link:** https://krikbuzz-live.azurewebsites.net · Deployment guide: [docs/DEPLOYMENT_AZURE.md](docs/DEPLOYMENT_AZURE.md)

![Match centre](docs/screenshots/match-centre-desktop.png)

| Phone | Offline: saved scorecard | Predictions |
|---|---|---|
| ![Live match on a phone](docs/screenshots/match-centre-mobile.png) | ![Saved scorecard without a connection](docs/screenshots/offline-mobile.png) | ![Predict the next over](docs/screenshots/predict-mobile.png) |

## The problem and the answer
On match day millions of fans open the same screen at the same second. The brief asks for a match centre that stays
correct and alive under that load.

| The brief asks for | How Krikbuzz Live does it |
|---|---|
| The score updates in under a second for everyone | One WebSocket hub sends every ball to every fan. Live checks with 50 clients on 23 and 26 Dec, all runs passed: slowest ball 689 ms |
| A fan who loses network misses no ball | Every ball has a number (`seq`). The browser reconnects with the last one it saw and gets the rest from the database, in order, before live balls |
| It feels alive | A line of commentary on every ball, predictions with a live leaderboard, chat, wicket alerts, innings summaries |
| The AI never invents a number | The server computes the facts; the AI only words them; code checks every number and name before a fan sees the answer |
| An always-live match | The simulator bowls match `demo` every 3 seconds (set to 2.9 to leave room for a slow write; limit: 3), game after game, without anyone starting it |

## Try it in two minutes
1. Open the [live link](https://krikbuzz-live.azurewebsites.net): no login needed to watch. A new ball comes every 3 seconds.
2. Turn the network off for 20 seconds and on again: the missed balls appear in order.
3. Log in as the fan below. **Predict**: pick a range for the next over. **Chat**: send a message, then an insult (it is refused).
4. **Ask**: "Who is the top scorer?", then "Who won the toss?" (refused: we do not store it). The microphone asks by voice.
5. Turn on **Alerts**, log in as admin in another window and call `simulate` (below) to force a wicket.

## Test logins (live link)
| Role | Email | Password |
|---|---|---|
| Fan | `fan@krikbuzz.live` | `KrikbuzzFan#2026` |
| Admin (can call `POST /api/matches/demo/simulate`) | `admin@krikbuzz.live` | `KrikbuzzAdmin#2026` |

Or sign up — public signup always creates a fan. A local copy uses the accounts in your `.env`
(`fan@example.com` / `change-me-fan` and `admin@example.com` / `change-me-admin` unless you change them).

## Feature status
Points are the brief's. "Live" was tried on the live link; the proof for each line is in
[docs/REQUIREMENTS_CHECK.md](docs/REQUIREMENTS_CHECK.md).

| Requirement | Points | Status | What is built |
|---|---:|---|---|
| **M1** Auth and roles | 10 | ✅ live | bcrypt passwords, signed bearer tokens, roles `fan` and `admin` checked on the server; signup can only create a fan |
| **M2** Live feed and data model | 12 | ✅ live | every delivery stored with an increasing `seq`; runs, wickets, overs (legal balls only), run rate, full scorecard, over summary |
| **M3** Realtime and replay | 20 | ✅ live | 50 clients on the live link: slowest ball 689 ms (limit 1 second); 19,000 on a test machine: 292 ms; missed balls first, in order, no duplicates, then live |
| **M4** Predictions and leaderboard | 15 | ✅ live | buckets `0-5`, `6-10`, `11+`; locked at the over's first ball; one per fan per over; 10 / 3 / 0 points, scored once |
| **M5** Fan chat | 10 | ✅ live | realtime; each message shows its time, game, over and score; 5 messages per 10 s, then HTTP 429; rules plus AI moderation, abuse gets HTTP 422 and is not stored |
| **M6** AI commentary and Ask | 18 | ✅ live, within a free quota | every ball arrives with a line. A share of them is then replaced by a live AI line ("AI"); the others keep a line AI wrote in advance ("Auto"). Ask answers from stored data and refuses what it does not hold |
| **M7** Product quality, engineering | 15 | ✅ | mobile first; loading, empty and error states; keyboard and screen-reader basics; contract, unit, race and load tests; CI |
| **G1** Two instances with Redis | good to have | ✅ in tests, not on the live link | 50 clients on the second server; the first one stopped and the match went on. The live link runs one server |
| **G2** AI innings summary | good to have | ✅ live | summary and 3 highlights when an innings ends, checked against stored data |
| Push alerts for wickets | bonus, up to 30 in all | ✅ live | one alert per wicket, received on a real phone |
| Offline scorecard (PWA) | bonus | ✅ live | installable; without a connection the last scorecard opens with the time it was saved |
| Voice "Ask the match" | bonus | ✅ live, where the browser supports it | speak the question, hear the answer; same checks as a typed one |

## A million fans: tested and calculated
| | Fans at once | Ball deliveries | Lost | Slowest |
|---|---:|---:|---:|---:|
| **Measured**, one server on a test machine | 19,000 | 1,007,000 | 0 | 292 ms |
| **Measured**, live link | 50 | 400 per run | 0 | 689 ms |
| **Calculated**, not tested | 1,000,000 | 344,828 a second | – | about 100 servers for the live feed, and 141 more for scorecard requests until those are changed |

How it was measured, the calculation and how to repeat it: [docs/reports/million-fan-test.md](docs/reports/million-fan-test.md).

## Three hard questions
- **How does a reconnecting fan get the missed balls?** Every ball has a number. The browser reconnects with the last one it
  has, the server sends the later ones from the database in order, holds new balls back until that is done, then goes live.
- **What stops the AI from inventing numbers?** Code reads the facts from the database and the AI only words them. Code then checks
  every number and name in its answer; if one is not in the facts, a fixed answer from the same facts is shown.
- **What breaks first at 100,000 fans?** The scorecard request every browser makes after a ball: about 34,500 a second, and one
  server answered 2,448. Fix: send those figures with the ball. Then more servers ([ARCHITECTURE.md §14](ARCHITECTURE.md)).

## Stack
TypeScript monorepo (pnpm): **Express 5 + native `ws` + PostgreSQL (Drizzle)** on the server, **React + Vite +
Tailwind** on the web, optional **Redis** pub/sub for multi-instance fan-out, **Gemini** through an
OpenAI-compatible adapter (any compatible provider works). Architecture and trade-offs:
[ARCHITECTURE.md](ARCHITECTURE.md).

```mermaid
flowchart LR
  SIM[Simulator<br/>a ball every 3 s] -->|one transaction| PG[(PostgreSQL<br/>balls, users, predictions, chat, outbox)]
  PG --> HUB[WebSocket hub]
  HUB -->|every ball| WEB[React app]
  WEB -->|REST: login, predict, chat, ask| API[Express API] --> PG
  API <-->|facts in, checked text out| AI[Gemini]
  HUB <-.->|optional, 2+ servers| R[(Redis)]
```

```
apps/api          Express API, WebSocket hub, simulator, outbox relay, AI services (+ tests)
apps/web          React client (mobile-first), live store, design system page (/design-system)
packages/shared   Wire types + pure cricket/prediction maths shared by both
infra/azure/      Azure templates, one-time setup script, budget alert script
scripts/          50-client load + reconnect test, fan-scale test (local only)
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
The settings that matter; [.env.example](.env.example) lists all of them with comments:

| Variable | Needed | Meaning |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection |
| `JWT_SECRET` | yes | signs the login tokens, at least 16 characters |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DEMO_FAN_EMAIL`, `DEMO_FAN_PASSWORD` | no | accounts created at start |
| `AI_PROVIDER`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | no | any OpenAI-compatible provider; `none` runs without AI |
| `REDIS_URL` | no | only for two or more servers |
| `BALL_INTERVAL_MS`, `MATCH_OVERS` | no | 2900 ms and 20 overs |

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
| Method and path | Who | Answer |
|---|---|---|
| `GET /api/health` | anyone | `{ "status": "ok" }` |
| `POST /api/auth/signup` `{email, password, name}` | anyone | `{ token, user }` |
| `POST /api/auth/login` `{email, password}` | anyone | `{ token, user }` |
| `GET /api/matches` | anyone | the matches, including `demo` |
| `GET /api/matches/:id/balls?since=<seq>` | anyone | `{ balls: [...] }`, every ball after `seq` |
| `POST /api/matches/:id/predictions` `{innings, over, bucket}` | logged in | 201; 409 when the over has started or was already predicted |
| `GET /api/matches/:id/leaderboard` | anyone | points per fan |
| `POST /api/matches/:id/chat` `{text}` | logged in | 201; 422 for abuse; 429 above 5 messages in 10 s |
| `POST /api/matches/:id/ask` `{question}` | anyone | `{ answer }` |
| `POST /api/matches/:id/simulate` | **admin** | bowls a ball now; 401 without login, 403 for a fan |
| WebSocket `/ws?matchId=<id>&since=<seq>` | anyone | JSON messages; every ball has `"type": "ball"` and an integer `seq` |

Force a wicket on the live link as admin:
```bash
TOKEN=$(curl -s https://krikbuzz-live.azurewebsites.net/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"admin@krikbuzz.live","password":"KrikbuzzAdmin#2026"}' | sed 's/.*"token":"\([^"]*\)".*/\1/')
curl -s -X POST https://krikbuzz-live.azurewebsites.net/api/matches/demo/simulate \
  -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"outcome":"wicket"}'
```
Added for alerts: `GET /api/push/key`, `POST /api/matches/:id/push/subscribe`, `POST /api/push/unsubscribe`. All request
and response shapes: [docs/FRONTEND_INTEGRATION.md](docs/FRONTEND_INTEGRATION.md).

## Documentation
- [ARCHITECTURE.md](ARCHITECTURE.md) — design, data model, reconnect replay, trade-offs
- [docs/FRONTEND_INTEGRATION.md](docs/FRONTEND_INTEGRATION.md) — API and WebSocket contract
- [docs/UI_REFERENCE_ANALYSIS.md](docs/UI_REFERENCE_ANALYSIS.md) — design direction and tokens
- [docs/QA_REPORT.md](docs/QA_REPORT.md) — QA loop results, with per-area reports
- [docs/REQUIREMENTS_CHECK.md](docs/REQUIREMENTS_CHECK.md) — every requirement, its proof and what is open
- [docs/DEPLOYMENT_AZURE.md](docs/DEPLOYMENT_AZURE.md) — live setup; [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — alternative (Render + Neon)
- [AI_USAGE_LOG.md](AI_USAGE_LOG.md) — where AI helped, what it got wrong, what was checked

## Known limitations
Free-tier LLM quota (most balls keep an AI line written in advance, labelled "Auto"; live AI lines are rationed); the live
link keeps balls for 24 hours and runs one server, so a release pauses the match for about 8 seconds; more than 19,000 fans at
once is calculated, not measured; offline covers the score and scorecard only; iPhones show alerts only after Share → Add to
Home Screen; voice needs a browser with speech recognition (Firefox has none: the button is hidden); English only; light theme only; not tested in Safari/Firefox or with a real
screen reader.

## AI usage log (short version)
Built with Claude Code as a coding agent; every change was tested and reviewed. The dated log with everything that was
delegated, checked and rejected is [AI_USAGE_LOG.md](AI_USAGE_LOG.md).

| | |
|---|---|
| **Where AI helped** | architecture proposals, most of the code, tests, reviews and documents |
| **How it was checked** | automated tests, race tests, 50-client runs on the live link, real browsers, stored balls compared with what the page and the AI said |
| **What it got wrong** | invented shot details in commentary; "off the mark" for a batter on 29; a per-minute AI limit that used up the daily quota in 28 minutes; two README commands that did not run. All found by checking and fixed |
| **Where AI is not used** | it never decides a score, a prediction result or a role |
| **AI inside the app** | Gemini: commentary, Ask, chat moderation, innings summaries. Each has a fallback without AI |
