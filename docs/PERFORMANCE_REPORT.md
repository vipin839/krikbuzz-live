# Performance report

All numbers measured on 21 Dec 2026 against the local production build (same-origin server on the cloud
container). Not measured on the deployed site yet.

## Web vitals (Lighthouse 12.8.2, `/match/demo`)
| Run | Perf | FCP | LCP | TBT | CLS | Transfer |
|---|---|---|---|---|---|---|
| Mobile, before fixes | 55 | 3.5 s | 4.8 s | 330 ms | 0.246 | 642 KB |
| Mobile, after | **95** | 1.9 s | 2.5 s | 140 ms | **0.029** | 216 KB |
| Desktop, before fixes | 75 | 0.7 s | 1.0 s | 20 ms | 0.862 | 642 KB |
| Desktop, after | **100** | 0.4 s | 0.6 s | 0 ms | **0.022** | 219 KB |

Accessibility 100 and Best Practices 100 in every run; SEO 91 → 100 (robots.txt).

What moved the numbers: gzip/brotli compression, a skeleton that mirrors the loaded layout, stable crease rows
between overs, no "connection lost" banner during the first connection, innings summaries rendered only after the
feed loads, reserved card heights.

## Bundle
| | Raw | Gzip |
|---|---|---|
| Main JS | 457 KB | 143 KB |
| CSS | 37 KB | 8 KB |
react-dom ≈ 206 KB and react-router ≈ 92 KB of the raw JS. Only `/design-system` is code-split. Not optimised further.

## Realtime (local, `scripts/ws-loadtest.mjs`, 50 clients, real 2.5 s simulator)
| Metric | Value |
|---|---|
| Connect 50 clients | 59 ms |
| Delivery latency (server ball timestamp → client) | p50 8 ms · p95 15 ms · max 16 ms |
| Spread first → last client | max 2 ms |
| Reconnect 10 clients after missing ≥ 4 balls | all gap-free, in order, no duplicates |
| 2 instances + Redis, 50 clients on the follower | p95 12 ms (run before the QA fixes) |
Reports: [`reports/ws-loadtest-local.md`](reports/ws-loadtest-local.md), [`reports/ws-loadtest-two-instances.md`](reports/ws-loadtest-two-instances.md).
Same machine → latency excludes real network distance.

## Client runtime (frontend reviewer, before fixes)
- ~250–270 component renders per ball on the match centre (now lower: memoised feed rows, rail not mounted on
  phones; not re-measured).
- Memory over 2 minutes: heap 3.21 → 3.63 MB (ball list filling to its 360 cap), DOM nodes and listeners flat → no leak.

## Database
Hot queries use indexes (`balls (match_id, seq)` for replay, `(innings_id, seq)`, new
`(match_id, cycle_number, innings_number, seq)` for Ask facts). Scorecard is cached per `lastSeq`. Every query has a
15 s client-side deadline.

## AI latency
`gemini-3.5-flash-lite`: ~0.5–0.8 s per call (p50 777 ms, p95 2.2 s in the eval). Commentary is micro-batched and off
the live path; the ball reaches fans before its line is generated.

## Not measured
CPU/memory under 100k connections (see ARCHITECTURE scaling plan), the deployed site, Firefox/WebKit.
