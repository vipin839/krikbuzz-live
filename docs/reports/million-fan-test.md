# A million fans: what we measured and what we calculated

**In short:** one server on a test machine sent **1,167,000 ball deliveries to up to 19,000 fans connected at the same
time**. None was lost, repeated or out of order, and the slowest took 292 ms (limit: 1 second). A million fans *at the same
time* was **not** tested. The second half of this page calculates what that would need.

## Measured
- Date: 2026-12-27 16:36 UTC. Machine: 4 CPU cores, 16 GB memory, Node v22.23.5. One server, its database and all the fans on that same machine.
- A separate local copy, never the live link: this load would have taken the live match down.
- Each fan is a real WebSocket connection. A ball every 2.9 s. The time runs from the server's timestamp on the ball to its arrival.
- Fans only listened: they did not log in, chat, predict or load the page.

| Fans at once | Balls | Deliveries | Lost, repeated or out of order | Connections lost | Half within (ms) | 95 % within (ms) | Slowest (ms) | Server CPU (of one core) | Server memory |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1,000 | 10 | 10,000 of 10,000 | 0 | 0 | 15 | 21 | 25 | 3 % | 116 MB |
| 5,000 | 10 | 50,000 of 50,000 | 0 | 0 | 36 | 60 | 66 | 5 % | 163 MB |
| 10,000 | 10 | 100,000 of 100,000 | 0 | 0 | 67 | 122 | 156 | 10 % | 182 MB |
| 19,000 | 53 | 1,007,000 of 1,007,000 | 0 | 0 | 113 | 202 | 292 | 17 % | 229 MB |

**Everyone comes back at once:** 5,000 fans left together, missed at least four balls and returned at the same moment. 5,000 of 5,000
caught up in order, the slowest after 4616 ms.

**The scorecard request:** each browser asks for the scorecard after a ball. One server answered 2,448 of these a second.

Why 19,000 and not more: the test machine allows 20,000 open connections for each program, and the app has the same limit
(`WS_MAX_CONNECTIONS`). The server was not at its limit: 17 % of one core.

## Calculated for 1,000,000 fans at once (not tested)

| What | Calculation | Needed |
|---|---|---|
| Servers for the live feed | 1,000,000 ÷ 19,000 measured on one | at least 53; about 100 at 10,000 fans each, to leave room |
| Messages | 1,000,000 every 2.9 s | about 344,828 a second |
| Network | 1,000,000 × 0.57 KB every 2.9 s | about 1.6 Gbit/s |
| Scorecard requests, as built today | 1,000,000 every 2.9 s ÷ 2,448 a second on one server | about 141 more servers: **this breaks first** |

A real server sends over a real network and also serves pages, chat and predictions, so it would hold fewer fans than this test shows.

**What we would change, in this order**
1. Put the batters' and bowler's figures in the ball message, so browsers stop asking for the scorecard after each ball.
2. Run many servers behind a load balancer, with Redis passing each ball to all of them. The code supports this and it is
   tested with two servers ([report](ws-loadtest-two-instances.md)).
3. Keep the latest balls in memory on each server for the moment when everybody reconnects.
4. Split the chat into rooms.

## Repeat it
It needs PostgreSQL and Node 22 on Linux, and takes about six minutes. In one terminal, with a `.env` as in the README:
```bash
pnpm build && cd apps/api && PORT=8180 AI_PROVIDER=mock pnpm start
```
In a second one:
```bash
node scripts/fan-scale-test.mjs --url http://127.0.0.1:8180 --pid $(pgrep -nf dist/server.js)
```
The script refuses any address that is not local. Raw result: [million-fan-test.json](million-fan-test.json).
