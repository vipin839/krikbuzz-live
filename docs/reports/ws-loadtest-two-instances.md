# WebSocket load test report

- Target: `http://localhost:8092`
- Date: 2026-12-21T06:49:16.376Z
- Clients: 50, balls watched: 5, reconnecting clients: 10, balls missed while offline: ≥4
- Result: **PASSED**

## Fan-out
All 50 clients connected in 81 ms.
Latency = client receive time − server ball timestamp (includes commit + publish + fan-out; same machine, so clocks agree).

| metric | p50 | p95 | max |
|---|---:|---:|---:|
| delivery latency (ms) | 8 | 12 | 12 |
| spread first→last client (ms) | 1 | – | 2 |

| seq | clients received | spread ms | max latency ms |
|---:|---:|---:|---:|
| 20 | 50/50 | 1 | 7 |
| 21 | 50/50 | 0 | 8 |
| 22 | 50/50 | 2 | 9 |
| 23 | 50/50 | 1 | 12 |
| 24 | 50/50 | 2 | 10 |

## Reconnect replay
| client | since | balls received after reconnect | in order, no gaps, no duplicates |
|---|---:|---:|:---:|
| r0 | 24 | 6 | yes |
| r1 | 24 | 6 | yes |
| r2 | 24 | 6 | yes |
| r3 | 24 | 6 | yes |
| r4 | 24 | 6 | yes |
| r5 | 24 | 6 | yes |
| r6 | 24 | 6 | yes |
| r7 | 24 | 6 | yes |
| r8 | 24 | 6 | yes |
| r9 | 24 | 6 | yes |


