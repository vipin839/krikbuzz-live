# WebSocket load test report

- Target: `https://krikbuzz-live.azurewebsites.net`
- Date: 2026-12-22T06:08:50.271Z
- Clients: 50, balls watched: 8, reconnecting clients: 10, balls missed while offline: ≥4
- Result: **PASSED**

## Fan-out
All 50 clients connected in 1074 ms.
Latency = client receive time − server ball timestamp (includes commit + publish + fan-out; across machines, so it also includes clock skew).

| metric | p50 | p95 | max |
|---|---:|---:|---:|
| delivery latency (ms) | 153 | 211 | 236 |
| spread first→last client (ms) | 22 | – | 43 |

| seq | clients received | spread ms | max latency ms |
|---:|---:|---:|---:|
| 255 | 50/50 | 25 | 181 |
| 256 | 50/50 | 9 | 155 |
| 257 | 50/50 | 14 | 144 |
| 258 | 50/50 | 8 | 158 |
| 259 | 50/50 | 8 | 141 |
| 260 | 50/50 | 22 | 159 |
| 261 | 50/50 | 43 | 190 |
| 262 | 50/50 | 41 | 236 |

## Reconnect replay
| client | since | balls received after reconnect | in order, no gaps, no duplicates |
|---|---:|---:|:---:|
| r0 | 262 | 6 | yes |
| r1 | 262 | 6 | yes |
| r2 | 262 | 6 | yes |
| r3 | 262 | 6 | yes |
| r4 | 262 | 6 | yes |
| r5 | 262 | 6 | yes |
| r6 | 262 | 6 | yes |
| r7 | 262 | 6 | yes |
| r8 | 262 | 6 | yes |
| r9 | 262 | 6 | yes |

Run from GitHub's servers by the "Live check" workflow: https://github.com/vipin839/krikbuzz-live/actions/runs/50987168040
