# Architecture — Krikbuzz Live

> Initial version (Phase 0). Sections are filled in as each part is built and verified.

## 1. Overview

```mermaid
flowchart LR
  subgraph Client
    W[React SPA]
  end
  subgraph Node["Node process (1..n instances)"]
    API[Express REST /api]
    HUB[WebSocket hub /ws]
    SIM[Ball simulator<br/>leader only]
    RELAY[Outbox relay<br/>leader only]
    AI[AI services]
  end
  PG[(PostgreSQL)]
  R[(Redis pub/sub<br/>optional)]
  LLM[[LLM provider]]

  W -- HTTPS --> API
  W -- WebSocket --> HUB
  SIM -- "tx: ball + seq + outbox" --> PG
  API -- "tx: chat/prediction + outbox" --> PG
  RELAY -- "read unpublished outbox" --> PG
  RELAY -- publish --> R
  R -- subscribe --> HUB
  HUB -- "replay since seq" --> PG
  AI --> LLM
```

Without `REDIS_URL` the relay publishes to an in-process bus instead of Redis.

## 2. Core rule
Live information must be **correct first, delivered fast second, enhanced by AI third**.
So: a ball is committed (with its `seq`) before anyone hears about it; the AI never sits on the
path between the simulator and the fans.

## 3. Ball lifecycle
1. The simulator tick opens a transaction and locks the `matches` row (`FOR UPDATE`).
2. It loads the saved simulator state, bowls one delivery with the pure engine, allocates
   `seq = last_seq + 1`, inserts the ball, updates innings/over rows and writes an outbox event.
3. Commit. Then the relay publishes the outbox row; every hub instance fans it out.
4. Commentary is generated afterwards and arrives as a separate `commentary` message.

## 4. Reconnect and replay (gap-free)
A client connects to `/ws?matchId=demo&since=<last seq it has>`.

1. The socket is registered for the match **first**, in *catch-up* mode: live events are buffered.
2. The server replays balls with `seq > since` from Postgres, in `seq` order.
3. It then flushes the buffer, skipping any ball with `seq <= last sent` (duplicates).
4. The client switches to live mode.

Because the subscription exists before the database read, a ball committed during the replay is
either in the query result or in the buffer — never in neither. See section 9 for the sequence
diagram (added with the implementation).

## 5. Data model
See `apps/api/src/database/schema.ts` and `apps/api/drizzle/0000_init.sql`.
Tables: users, matches, match_cycles, innings, overs, balls, predictions, chat_messages,
innings_summaries, outbox. ER diagram to be added.

## 6. Decisions
- [ADR 0001 — stack and deployment shape](docs/decisions/0001-stack.md)
