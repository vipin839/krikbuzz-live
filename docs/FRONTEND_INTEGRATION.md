# Frontend integration contract

> Draft. This document is frozen only after the backend endpoints below pass their tests;
> until then each section is marked with its status.

- Base URL: same origin as the web app (`/api`, `/ws`). No CORS in production.
- Auth: `Authorization: Bearer <token>` from signup/login.
- Shared TypeScript types: `packages/shared/src/types.ts` (imported by both apps).

| Endpoint | Status |
|---|---|
| `GET /api/health` | pending |
| `POST /api/auth/signup`, `POST /api/auth/login` | pending |
| `GET /api/matches`, `GET /api/matches/:id/balls?since=` | pending |
| `WS /ws?matchId=&since=` | pending |
| `POST /api/matches/:id/predictions`, `GET /api/matches/:id/leaderboard` | pending |
| `POST /api/matches/:id/chat` | pending |
| `POST /api/matches/:id/ask` | pending |
| `POST /api/matches/:id/simulate` (admin) | pending |
