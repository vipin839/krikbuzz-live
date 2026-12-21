# Code review

Two independent `code-review` runs (level high) plus `frontend-ui-engineering`, `vercel:react-best-practices`
and `clean-backend` reviews. Backend findings and their fixes: [BACKEND_AUDIT.md](BACKEND_AUDIT.md).
This file covers the web client (raw: [`qa/evidence/frontend-findings.md`](qa/evidence/frontend-findings.md)).
Fix commits: `45d2426`, `5ec1b8a` and the docs/QA commit.

| # | Sev | Finding | Fix | Status |
|---|---|---|---|---|
| 1 | P1 | Stale reconnect timer froze the feed after leaving and returning (badge still "Live") | `stop()` resets timers/attempts; generation guard | FIXED — unit test reproduces the old failure path |
| 2 | P1 | Duplicate / leaked socket when returning during the snapshot | generation guard; one socket per match | FIXED — unit test |
| 3 | P1 | Load layout shift (desktop CLS 0.86) | mirrored skeleton, stable crease rows, no banner on first connect, summaries after feed, reserved card heights | FIXED — Lighthouse CLS 0.022 desktop / 0.029 mobile |
| 4 | P1* | Relative API/WS URLs block a split (static frontend) deploy | `VITE_API_URL` for REST and socket; same origin by default | FIXED (*P1 only for a split deploy) |
| 5 | P2 | Non-ball events missed during an outage never recovered | resync after reconnect: match, chat, predictions, leaderboard, summaries, pending commentary | FIXED — browser offline/online journey |
| 6 | P2 | Scorecard refetched on every ball | debounced (400 ms) and coalesced on replays | PARTIAL — live play still refetches about once per ball (balls are 2.5 s apart); moving crease figures onto the ball event is the real fix, not done |
| 7 | P2 | ~250 component renders per ball | feed rows memoised; desktop rail not mounted on phones | PARTIAL — store still notifies every subscriber |
| 8 | P2 | Replayed balls rendered one by one, flashed and announced as live | replay buffered and applied once; `freshSeq` only for live balls | FIXED — unit test |
| 9 | P2 | Failed first snapshot never retried | retry with back-off | FIXED |
| 10 | P2 | Silent hole in the feed after a long absence | no snapshot merge on return; server replay from `lastSeq` | FIXED |
| 11 | P2 | Chat measured layout and set state on every scroll | state only changes when "at bottom" flips | PARTIAL — measurement still in the handler |
| 12 | P2 | Chat auto-scroll stopped at 200 messages | compare newest id, not count | FIXED |
| 13 | P2 | IME Enter sent half-typed text | `isComposing` check | FIXED |
| 14 | P2 | No compression; single 446 KB bundle | `compression` middleware (642 → 216 KB transferred) | PARTIAL — no code splitting beyond `/design-system` |
| 15 | P2 | Countdown live region announced every ball | `aria-live` removed | FIXED |
| 16 | P2 | Route render errors bypassed the error boundary | router `errorElement` | FIXED |
| 17 | P2 | New rows inserted above the reading position; feed not virtualised | — | OPEN — newest-first is the expected live-feed order; list capped at 360 balls / 48 rendered by default |
| 18 | P3 | Partial oldest over showed a wrong total | marked "earlier deliveries not shown" | FIXED |
| 19 | P3 | Leaderboard cache not keyed by user | key on token | FIXED |
| 20 | P3 | Server seq going backwards froze the feed | resync when `hello.serverSeq < lastSeq` | FIXED — unit test |
| 21 | P3 | Possible endless reconnect on an unfillable gap | resync from snapshot after 2 failed gap fills | FIXED |
| 22 | P3 | Hero "LIVE" hard-coded | follows connection status + staleness | FIXED |
| 23 | P3 | Prediction card mounted while hidden on phones | rail mounted only from `lg` | FIXED |
| 24 | P3 | Match summary fetched 3–4 times on load | — | OPEN — small; would need the store to read through the query cache |
| 25 | P3 | Hook hygiene (shadowed `window`, per-render deps, effect-synced state) | renamed; stable `reset` dependency | PARTIAL — scorecard innings selection still synced in an effect |
| 26 | P3 | `aria-label` on generic spans | visible symbol `aria-hidden` + `VisuallyHidden` text | FIXED |
| 27 | P3 | Two animations on one property | single animation per row | FIXED |
| 28 | P3 | Raw colours / arbitrary sizes / no dark theme | `line-input` token added; 15 px body recorded in the design doc | PARTIAL — no dark theme (light is the brief's direction) |
| 29 | P3 | i18n | — | OPEN — English-only build, accepted |
| 30 | P3 | Dead code / deps | unused testing libs removed; `@krikbuzz/shared` is a runtime dependency; doc path fixed | FIXED (Radix Tabs kept: accessible tabs) |
| 31 | P3 | Duplicate keys possible in summaries | index + text | FIXED |
| 32 | P3 | Source maps public | `hidden` maps; `.map` → 404 | FIXED |
| 33 | P3 | `/robots.txt` served the SPA | real `robots.txt` | FIXED |
| 34 | P3 | Generic design tells (card kit, caps labels, two-tone headings everywhere) | — | OPEN — design judgement; the calm card style is the agreed direction |

**Engineering gates now:** `tsc` clean in all packages; 110 API + 12 web tests; production build succeeds; no
console errors in the browser journey other than the intentional 422 and the simulated disconnect.
