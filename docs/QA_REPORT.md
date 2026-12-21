# QA report — Krikbuzz Live

QA loop run on 21 Dec 2026 against the local build (not yet a live deployment — see
[FINAL_RELEASE_AUDIT.md](FINAL_RELEASE_AUDIT.md)). Method: four independent, read-only review agents
(backend, frontend, UI/UX, accessibility/responsive) audited code and the running app with the skills in
[QA_SKILL_USAGE.md](QA_SKILL_USAGE.md); the main session fixed findings, re-ran the tests and the reviewers'
own scripts, and committed each batch. Raw reports: [`qa/evidence/`](qa/evidence/).

Status: **PASS** tested and passed · **FIXED** defect found, fixed and re-verified · **PARTIAL** improved, not
fully resolved · **OPEN** known, not fixed (reason given) · **BLOCKED** needs something this session lacks.

## Results at a glance

| Check | Before | After | Status |
|---|---|---|---|
| API test suite (unit + integration + race + regression) | 87 | **110 / 110** | PASS |
| Web unit tests (live store, prediction window) | 7 | **12 / 12** | PASS |
| Typecheck (api, web, shared) | clean | clean | PASS |
| 50 WebSocket clients, local (fan-out latency) | p95 10 ms | **p95 15 ms, max 16 ms**, 10 reconnects gap-free | PASS (local only) |
| 2 instances + Redis, follower serves 50 clients | p95 12 ms | not re-run after fixes | PASS (earlier run) |
| Browser journey (signup → predict → chat → 422 → ask → offline/reconnect → sign out) | passed | passed | PASS |
| Responsive matrix: 25 viewports × 8 routes × logged in/out | 378 / 400 | **400 / 400** | FIXED |
| axe-core (WCAG 2.0–2.2 A/AA), 32 scans | 1 real violation | **0** (1 transient hit on a row mid-animation) | FIXED |
| Lighthouse mobile — performance / CLS | 55 / 0.246 | **95 / 0.029** | FIXED |
| Lighthouse desktop — performance / CLS | 75 / 0.862 | **100 / 0.022** | FIXED |
| Real-model AI eval (Gemini) — ask / moderation | 14/15 · 17/20 | 15/15 · rules now cover the misses | PARTIAL (provider quota, see below) |
| Secret scan of full git history; `pnpm audit --prod` | — | no secrets; 0 known vulnerabilities | PASS |

## Findings by severity

| Area | Found (P0 / P1 / P2 / P3) | Fixed | Partial | Open |
|---|---|---|---|---|
| Backend & security ([BACKEND_AUDIT](BACKEND_AUDIT.md), [SECURITY_REVIEW](SECURITY_REVIEW.md)) | 1 / 3 / 10 / 9 | 23 | 0 | 0 |
| Frontend code & performance ([CODE_REVIEW](CODE_REVIEW.md), [PERFORMANCE_REPORT](PERFORMANCE_REPORT.md)) | 0 / 4 / 13 / 17 | 24 | 5 | 5 |
| UI/UX & design ([UI_UX_AUDIT](UI_UX_AUDIT.md)) | 0 / 2 / 14 / 17 | 23 | 8 | 2 |
| Accessibility & responsive ([ACCESSIBILITY_REPORT](ACCESSIBILITY_REPORT.md), [RESPONSIVE_TEST_REPORT](RESPONSIVE_TEST_REPORT.md)) | 0 / 1 / 9 / 13 | 22 | 1 | 0 |

No P0 or P1 finding remains open. The open items are P2/P3 trade-offs listed with reasons in each report.

## Defects found by the QA loop itself (not by the reviewers)
| Defect | How found | Fix |
|---|---|---|
| Moderation missed `f*cking` | API test | masked-word stems |
| Shutdown hang (relay LISTEN client never released) | test harness | `relay.stop()` in `close()` |
| Aborted WS handshakes leaked connection slots | new regression test (F1) | release on `close` before hand-over |
| Commentary invented shot details ("through the covers") | real-model run | stricter prompt + invented-detail validator |
| Free-tier quota exhausted at one AI call per ball | real-model run | micro-batched commentary + circuit breaker + 12 RPM budget |
| "Connection lost" banner flashed on every first load (CLS 0.55) | Lighthouse after the UX fixes | first connection shows CONNECTING, no banner |
| `role="log"` on the chat `<ol>` broke list semantics (23 axe violations) | axe re-run after fixes | log role on a wrapper |
| CSS syntax error after removing the pulse keyframes | production build | fixed brace |

## AI with the real provider (Gemini `gemini-3.5-flash-lite`)
- **Ask the match**: 15/15 on the eval set (grounded answers, refusals for off-topic and predictions, prompt-injection
  ignored). Numbers in AI answers are validated against the facts; spelled-out numbers and numbers that only appear in
  the question are rejected.
- **Moderation**: 17/20 with the AI layer; the 3 misses (veiled threat, Hindi abuse fragment, insult at a fan) and 3
  later rules-only misses (hate, sexual solicitation) are now covered by deterministic rules and unit tests.
- **Commentary**: every line the model returned in the last run passed the stricter validator (8/8); the run's other
  calls hit provider 503/429 and the circuit breaker, as designed. **Limitation:** the free tier's quota, shared
  between the live server, the reviewers and the eval, kept the real-model measurement small. The eval harness now
  paces itself (`EVAL_PACE_MS`) and should be re-run once the deployment's key has its own quota.

## Not verified here (BLOCKED / not tested)
- **Live deployment**: nothing is deployed yet → incognito check, 50 clients on the live link, restart survival: BLOCKED
  (needs the hosting decision and accounts; see FINAL_RELEASE_AUDIT).
- Safari/WebKit and Firefox; a real screen reader (speech inferred from the accessibility tree).
- `security-review` skill (errored: repository has no `origin/HEAD`); security checked by hand instead.
- 100,000-fan capacity: **not tested** at that scale; only a reasoned design (ARCHITECTURE.md).
