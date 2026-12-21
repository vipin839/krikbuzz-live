# WebSocket load test report

- Target: `https://krikbuzz-live-api-u5wb.onrender.com`
- Date: 2026-12-21T16:03:42.377Z
- Clients: 50, balls watched: 8, reconnecting clients: 10, balls missed while offline: ≥4
- Result: **PASSED**

## Fan-out
All 50 clients connected in 2045 ms.
Latency = client receive time − server ball timestamp (includes commit + publish + fan-out; across machines, so it also includes clock skew).

| metric | p50 | p95 | max |
|---|---:|---:|---:|
| delivery latency (ms) | 154 | 191 | 200 |
| spread first→last client (ms) | 27 | – | 56 |

| seq | clients received | spread ms | max latency ms |
|---:|---:|---:|---:|
| 27 | 50/50 | 14 | 162 |
| 28 | 50/50 | 56 | 200 |
| 29 | 50/50 | 27 | 178 |
| 30 | 50/50 | 24 | 167 |
| 31 | 50/50 | 12 | 157 |
| 32 | 50/50 | 27 | 169 |
| 33 | 50/50 | 31 | 177 |
| 34 | 50/50 | 18 | 174 |

## Reconnect replay
| client | since | balls received after reconnect | in order, no gaps, no duplicates |
|---|---:|---:|:---:|
| r0 | 34 | 6 | yes |
| r1 | 34 | 6 | yes |
| r2 | 34 | 6 | yes |
| r3 | 34 | 6 | yes |
| r4 | 34 | 6 | yes |
| r5 | 34 | 6 | yes |
| r6 | 34 | 6 | yes |
| r7 | 34 | 6 | yes |
| r8 | 34 | 6 | yes |
| r9 | 34 | 6 | yes |


