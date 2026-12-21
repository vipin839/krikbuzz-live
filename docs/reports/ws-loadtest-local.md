# WebSocket load test report

- Target: `http://localhost:8080`
- Date: 2026-12-21T15:11:09.944Z
- Clients: 50, balls watched: 8, reconnecting clients: 10, balls missed while offline: ≥4
- Result: **PASSED**

## Fan-out
All 50 clients connected in 59 ms.
Latency = client receive time − server ball timestamp (includes commit + publish + fan-out; same machine, so clocks agree).

| metric | p50 | p95 | max |
|---|---:|---:|---:|
| delivery latency (ms) | 8 | 15 | 16 |
| spread first→last client (ms) | 1 | – | 2 |

| seq | clients received | spread ms | max latency ms |
|---:|---:|---:|---:|
| 1438 | 50/50 | 1 | 10 |
| 1439 | 50/50 | 1 | 9 |
| 1440 | 50/50 | 2 | 14 |
| 1441 | 50/50 | 1 | 7 |
| 1442 | 50/50 | 1 | 8 |
| 1443 | 50/50 | 1 | 7 |
| 1444 | 50/50 | 1 | 6 |
| 1445 | 50/50 | 2 | 16 |

## Reconnect replay
| client | since | balls received after reconnect | in order, no gaps, no duplicates |
|---|---:|---:|:---:|
| r0 | 1445 | 6 | yes |
| r1 | 1445 | 6 | yes |
| r2 | 1445 | 6 | yes |
| r3 | 1445 | 6 | yes |
| r4 | 1445 | 6 | yes |
| r5 | 1445 | 6 | yes |
| r6 | 1445 | 6 | yes |
| r7 | 1445 | 6 | yes |
| r8 | 1445 | 6 | yes |
| r9 | 1445 | 6 | yes |


