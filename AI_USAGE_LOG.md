# AI usage log

The competition allows any AI tool. This log records truthfully where AI was used, what was checked
by hand, and what was changed or rejected. Entries are added as work happens.

## Tools
- **Claude Code** (Anthropic), run as a coding agent in a cloud session against this repository.

## Log

### 21 Dec 2026 — Planning and foundation
- **Delegated:** reading the brief and rules, proposing the architecture, writing the monorepo
  scaffolding, the Drizzle schema, shared cricket/prediction functions and the simulator engine.
- **Decisions made with AI and checked:**
  - Native `ws` instead of Socket.IO, because the brief defines a raw JSON protocol at `/ws`.
  - Reconnect design: register the socket in "catch-up" mode, buffer live events, replay from the
    database, drop buffered duplicates by `seq`, then go live. Checked against the race where a ball
    is committed between the replay query and the subscription.
  - Over numbers in predictions are 1-based (over 1 = deliveries 0.1–0.6), the same numbering as the
    `over` field on every ball, so a client can always predict `lastBall.over + 1`.
- **Verification:** see test entries below (added when tests are run; nothing is claimed untested).
