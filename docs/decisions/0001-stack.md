# ADR 0001 — Stack and deployment shape

Status: accepted (21 Dec 2026)

## Decision
- **TypeScript everywhere**, pnpm monorepo: `apps/api` (Express 5 + `ws`), `apps/web` (React + Vite),
  `packages/shared` (wire types and pure cricket maths used by both sides).
- **PostgreSQL + Drizzle ORM** with SQL migrations checked in. Invariants (unique `seq` per match,
  one prediction per fan per over, valid buckets, runs arithmetic) are enforced by the database.
- **Native WebSockets via `ws`**, not Socket.IO: the brief fixes the `/ws?matchId=&since=` protocol and
  raw JSON frames, which any test client can speak.
- **One process serves API, WebSocket and the built SPA** from one origin: no CORS, the socket shares
  the page's host, one thing to deploy.
- **Redis is optional**: without it events fan out in memory; with `REDIS_URL` set they go through
  Redis pub/sub so two or more instances serve the same match (G1).
- **AI through an OpenAI-compatible adapter** (Groq / Gemini / OpenRouter all speak it), a `mock`
  provider for tests and `none` when no key is configured.

## Why
- One language end to end keeps shared types honest and keeps the walkthrough simple.
- Postgres gives transactions and row locks, which is what makes sequencing, prediction locking
  and exactly-once scoring correct without extra infrastructure.

## Consequences
- The simulator must run in a long-lived process: serverless platforms are not suitable.
- Only one simulator may run per match: a Postgres advisory lock elects it.
