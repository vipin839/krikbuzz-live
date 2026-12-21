# WebSocket load test report

- Target: `http://localhost:8090`
- Date: 2026-12-21T06:48:34.544Z
- Clients: 50, balls watched: 8, reconnecting clients: 10, balls missed while offline: ≥4
- Result: **PASSED**

## Fan-out
All 50 clients connected in 89 ms.
Latency = client receive time − server ball timestamp (includes commit + publish + fan-out; same machine, so clocks agree).

| metric | p50 | p95 | max |
|---|---:|---:|---:|
| delivery latency (ms) | 7 | 10 | 10 |
| spread first→last client (ms) | 1 | – | 1 |

| seq | clients received | spread ms | max latency ms |
|---:|---:|---:|---:|
| 2 | 50/50 | 1 | 8 |
| 3 | 50/50 | 1 | 6 |
| 4 | 50/50 | 1 | 8 |
| 5 | 50/50 | 1 | 7 |
| 6 | 50/50 | 1 | 10 |
| 7 | 50/50 | 1 | 8 |
| 8 | 50/50 | 1 | 6 |
| 9 | 50/50 | 1 | 8 |

## Reconnect replay
| client | since | balls received after reconnect | in order, no gaps, no duplicates |
|---|---:|---:|:---:|
| r0 | 9 | 6 | yes |
| r1 | 9 | 6 | yes |
| r2 | 9 | 6 | yes |
| r3 | 9 | 6 | yes |
| r4 | 9 | 6 | yes |
| r5 | 9 | 6 | yes |
| r6 | 9 | 6 | yes |
| r7 | 9 | 6 | yes |
| r8 | 9 | 6 | yes |
| r9 | 9 | 6 | yes |


