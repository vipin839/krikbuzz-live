# Final release audit

Date: 21 Dec 2026 · Build: branch `claude/wizardly-brown-79lpzv` · Scope: local production build.
**Release recommendation: ready to deploy; not yet releasable.** The product passes its quality gates locally, but
the competition's live-link requirements (incognito check, 50 clients on the live URL, uptime until 31 Jan) cannot be
verified until it is deployed.

## 1. Readiness by gate
| Gate | Status | Evidence |
|---|---|---|
| All mandatory features (M1–M7) work | PASS (local) | API tests 110/110, browser journey |
| Required endpoints and `/ws` contract unchanged | PASS | contract tests, BACKEND_AUDIT |
| Demo simulator, always live, ≤ 3 s per ball | PASS (local) | 2.5 s cadence, leader failover tested |
| Score/overs/legal balls correct | PASS | engine unit tests, scorecard-vs-balls tests |
| Predictions: lock, one per over, exactly-once scoring | PASS | integration + race tests |
| Chat: realtime, 5/10 s → 429, abuse → 422 | PASS | tests, browser journey |
| AI: grounded commentary/answers, guardrails, fallbacks | PASS with limitation | real-model eval; free-tier quota limits volume |
| Realtime: ordered, gap-free reconnect, no duplicates | PASS | WS tests incl. races, 50-client run |
| 50-client test on the **live link** | BLOCKED | not deployed |
| Responsive (25 viewports × 8 routes) | PASS 400/400 | RESPONSIVE_TEST_REPORT |
| Accessibility (WCAG 2.2 AA target, automated + manual) | PASS (no open violations) | ACCESSIBILITY_REPORT |
| Performance | PASS | Lighthouse 95 mobile / 100 desktop, CLS ≤ 0.03 |
| Security: no secrets, no known vulns, P0 fixed | PASS | SECURITY_REVIEW |
| Typecheck, tests, production build | PASS | |
| Lint | PARTIAL | `tsc` is the lint step; no ESLint configured |
| CI | NOT DONE | GitHub Actions workflow not added yet |
| Docs (README feature status, ARCHITECTURE, AI log, walkthrough prep) | PARTIAL | QA docs done; README/ARCHITECTURE/WALKTHROUGH_PREP to finish |
| Live deployment, incognito, uptime to 31 Jan | BLOCKED | hosting decision + accounts |

## 2. Skill usage
See [QA_SKILL_USAGE.md](QA_SKILL_USAGE.md). One skill failed (`security-review`, no `origin/HEAD`); three MCP services
failed to connect (UXKIN, Vercel, Cloudflare). Browser checks used Playwright because the desktop-app browser skill does
not apply to a cloud session.

## 3–13. Area summaries
- **UI/UX & design:** 33 findings, both P1 fixed, consistent with the design system ([UI_UX_AUDIT](UI_UX_AUDIT.md)).
- **Responsive:** 400/400 cells, no horizontal overflow anywhere ([RESPONSIVE_TEST_REPORT](RESPONSIVE_TEST_REPORT.md)).
- **Frontend:** 4 P1 fixed (stale reconnect timer, duplicate sockets, layout shift, configurable API base) ([CODE_REVIEW](CODE_REVIEW.md)).
- **Backend:** 23 findings fixed incl. a P0 crash ([BACKEND_AUDIT](BACKEND_AUDIT.md)).
- **Database:** constraints (unique seq, one prediction per over, checks), indexes for every hot query, transactions
  with row locks, migrations 0000–0001, optional retention.
- **WebSocket & replay:** catch-up buffer → DB replay → dedupe → live; gap repair from Postgres; tested under
  concurrent bowling, lost pub/sub messages, 50 clients, leader failover.
- **AI grounding & reliability:** facts from SQL, numeric/name validation, deterministic fallbacks, circuit breaker,
  request budget, micro-batched commentary ([QA_REPORT](QA_REPORT.md#ai-with-the-real-provider-gemini-gemini-35-flash-lite)).
- **Accessibility:** axe 0 violations, keyboard and live regions reviewed ([ACCESSIBILITY_REPORT](ACCESSIBILITY_REPORT.md)).
- **Security:** [SECURITY_REVIEW](SECURITY_REVIEW.md). **Performance:** [PERFORMANCE_REPORT](PERFORMANCE_REPORT.md).
- **Automated tests:** 110 API (unit, integration, WS, race, regression) + 12 web + 6 shared.

## 14–15. Live deployment and live 50-client results
BLOCKED — nothing is deployed yet. The same script (`node scripts/ws-loadtest.mjs <live-url> --report …`) is ready
to run against the live link.

## 16. Deployment assessment (owner asked about Vercel)
Read from Vercel's own documentation skills (`vercel:vercel-functions`, `vercel:daemons`), since vercel.com is not
reachable from this session:

| Option | How it maps | Risk for this competition |
|---|---|---|
| **A. Vercel only** | API + `/ws` as Vercel Functions (WebSockets supported on Fluid Compute), simulator as a **Daemon** (Public Beta), Redis (Upstash) between function instances, Postgres (Neon/Supabase) | **High.** Function WebSockets are closed at max duration (Hobby 300 s, Pro 800 s); our client reconnects gap-free, but the evaluator's 50 test clients may see disconnects mid-test. Daemons run in production only, and on Hobby they stop when the monthly memory quota runs out — possibly before 31 Jan. Needs new entry points (exported server + daemon Dockerfile) that are not yet tested. Pro ($20/month) removes most of the quota risk, but not the 800 s socket limit. |
| **B. Vercel for the web app + an always-on host for the API/WS/simulator** | Static SPA on Vercel (Git deploys, CDN) with `VITE_API_URL`; API on Render/Railway/Fly with `CORS_ORIGINS` and `TRUST_PROXY_HOPS=1` | **Low–medium.** Uses code that exists now (configurable API base added in the QA loop). Two deploys; the live link is the Vercel URL. |
| **C. One always-on host (Render + managed Postgres)** | Same-origin single service (current design) | **Lowest** for correctness. On Render's free tier the service sleeps after 15 min without traffic, so an uptime pinger is required; free-tier restarts are survivable (restart recovery tested). |

Not verified from this session (sites unreachable): current free-tier limits of Render, Neon and Supabase. Check
them before choosing. With always-on writes every 2.5 s, a database whose free tier counts compute hours may run out
before 31 Jan; `BALL_RETENTION_HOURS` keeps storage bounded.

## 17. Remaining limitations
Free-tier LLM quota (commentary falls back to labelled templates when exhausted); no dark theme; one JS chunk; no
Safari/Firefox or real screen-reader pass; 100k-fan capacity is a design, not a measurement; CI and remaining docs
outstanding.
