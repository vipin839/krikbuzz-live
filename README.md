# Krikbuzz Live

A real-time cricket match centre: live scoreboard, ball-by-ball feed with AI commentary, over-by-over
predictions with a leaderboard, moderated fan chat and "Ask the match" — driven by an always-live
simulated match (`demo`) that bowls a ball every 2.5 seconds, forever.

> Built solo for India AI Open 2026, Round 2 (Full Stack Developer · Build).
> Work in progress — the feature status table below is only ticked after verification.

## Stack
TypeScript monorepo (pnpm): Express 5 + native `ws` WebSockets + PostgreSQL (Drizzle) on the server,
React + Vite on the web, optional Redis pub/sub for multi-instance fan-out, any OpenAI-compatible LLM
(Groq recommended). See [ARCHITECTURE.md](ARCHITECTURE.md) and [WORK_PLAN.md](WORK_PLAN.md).

## Repository layout
```
apps/api          Express API, WebSocket hub, simulator, AI services
apps/web          React client (mobile-first)
packages/shared   Wire types + pure cricket/prediction maths shared by both
docs/             Decisions, integration contract, reports
```

## Local setup
Requirements: Node 20+, pnpm 10, PostgreSQL 14+ (or Docker), optionally Redis.

```bash
pnpm install
```
```bash
docker compose up -d          # Postgres + Redis for local dev
```
```bash
cp .env.example .env          # then set JWT_SECRET
```
```bash
pnpm dev                      # migrates the DB, starts API + simulator + web
```

## Feature status
| Requirement | Status |
|---|---|
| M1 Auth and roles | in progress |
| M2 Live feed and scoreboard | in progress |
| M3 Realtime + reconnect replay | planned |
| M4 Predictions and leaderboard | planned |
| M5 Fan chat | planned |
| M6 AI commentary / Ask the match | planned |
| M7 Product quality | planned |
| G1 Redis 2-instance fan-out | planned |
| G2 AI innings summary | planned |

## AI usage
See [AI_USAGE_LOG.md](AI_USAGE_LOG.md).
