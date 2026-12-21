> Raw reviewer report (audit agent, read-only). Paths under /tmp/... refer to screenshots and scripts kept in the session scratchpad, not in this repo. Fix status: see the matching docs/*_AUDIT / *_REPORT / *_REVIEW file.

# Krikbuzz Live — independent UX / design audit

Audit only. Nothing in `/home/user/krikbuzz-live` was edited and the server was not restarted.
All paths below are relative to `/tmp/claude-0/s/044556068005/scratchpad/qa/ux/` unless they start with `apps/` (= `/home/user/krikbuzz-live/apps/web/src/...` → written as `apps/web/src/...`).

What was rendered: 8 routes × 12 viewports (320×640 … 2560×1440, two landscape phones) × logged out / logged in, plus 200 % zoom (640×450 CSS at DPR 2) → 364 screenshots in `shots/`. Separately: loading (API delayed 6 s), error (API 500 + socket closed), empty (fulfilled empty payloads), offline (`context.setOffline`), a flapping socket (`routeWebSocket` closing every connection after 300 ms), long-content (team/player/user names and chat/answers lengthened via `page.route` + `routeWebSocket`), reduced motion, layout shift (PerformanceObserver), keyboard order, and three journeys in `walk/`. Scripts: `capture.js`, `states.js`, `walk.js`, `inflight.js`, `heroh.js`, `kbd.js`, `sc320.js`. Raw measurements: `metrics.json`, `metrics-zoom.json`, `states-*.json`, `walk.json`.

Accounts: in the first session `fan@krikbuzz.live` did not exist (`INVALID_CREDENTIALS`), so two audit fans were created: `ux-audit-ananya@example.com` (API) and `ux-audit-meera-<n>@example.com` (sign-up form). After the server restart (backend commit `34ac3ec`, frontend unchanged) the documented `fan@krikbuzz.live` ("Demo Fan") signs in; the P1 chat defect and the error, offline and reconnect states were captured again as that fan (round 2, `states-*.json`; round-1 logs kept as `r1-states-*.json`). Side effect to know about: the chat tests posted visible test messages to the shared demo chat ("First message in flight" ×2 per run, "quick 0–2", "Sent while offline", "Great over from the spinners…"). The abusive test text was rejected by the server and never posted.

---

## Skills

| Skill | Available | Loaded | Instructions applied | Limitations |
|---|---|---|---|---|
| `ui-ux-behaves:ui-ux` | yes | yes | Behave grid; loading/empty/ready/error per container; masters (Norman, Nielsen H1–H10, Gestalt, language); never scroll horizontally; 200 % zoom; acceptance-criteria format | No `design-system-mapping.md` exists in the project, so behave keys are mapped to this kit by hand below |
| `ui-ux-behaves:ui-ux-table` | yes | yes | Scorecard + leaderboard: loading/empty/loadError, total, column priority at 1024/375, no horizontal scroll, real table semantics | Filters/sort/selection/bulk do not exist here (not needed) |
| `ui-ux-behaves:ui-ux-form` | yes | yes | Login/signup, chat composer, Ask, prediction: validate on blur + submit, input kept on server error, `form.submitting` prevents double submit, disabled submit only with a visible reason | — |
| `ui-ux-behaves:ui-ux-tabs` | yes | yes | Ball by ball / Scorecard: `tab.route` (URL, reload, back), arrow keys, stable frame; route navigation labels | — |
| `ui-ux-behaves:ui-ux-passive` | yes | yes | `page.loading`, `page.error`, `status.offline`, `status.stale`, `status.live` (realtime must not move content), live regions | — |
| `ui-ux-behaves:ui-ux-active` | yes | yes | Prediction lock-in and sign out through "Warn, but Recover": reversibility, success message with next step, focus after action | — |
| `ui-ux-behaves:ui-ux-date` | yes | yes | Chat times and "Updated …" labels: locale formatter, readable display, date when not today | Only display applies; there is no date input |
| `ui-ux-behaves:ui-ux-dialog` | yes | yes | Confirmed **not applicable**: the app has no modal, side panel or confirmation dialog (none rendered, none in code) | — |
| `ui-ux-behaves:ui-ux-chart` | yes | yes | Confirmed **not applicable**: no chart. The score stats (Run rate, Target, Required rate, To win) are key figures; checked only that each has a label and an as-of time ("Updated …") | — |
| `ui-ux-behaves:walkthrough` | yes | yes | Cognitive walkthrough, 4 questions per step, recording sheets, failures → findings, acceptance criteria | Single evaluator, no group session; must be confirmed with real fans |
| `ui-ux-behaves:review` | yes | yes | Newcomer look, containers × required behaves, H1–H10 one by one, findings table, acceptance criteria | — |
| `ui-ux-behaves:copy-check` | yes | yes | Rendered text (Playwright `innerText`) in screen order, 3+ occurrences < 4 lines apart, before/after rewrite | — |
| `ui-ux-behaves:audit` | yes | yes | No `ui-ux-audit.json` in the project; the Carbon example's checks were adapted ad hoc to this kit (`<Spinner`, disabled submit, "OK", "Are you sure", hidden labels, raw query error) and counted with ripgrep `--pcre2`. Config file **not written** (skill says ask first) and no baseline/ratchet created | Counting only finds patterns, not missing states |
| `ui-design-review:ui-review` (alias of `ui-design-review:review`, invoked once) | yes | yes | Purpose line, rendered at 375/768/1440 + all states, checklist areas (purpose, hierarchy, layout, consistency, copy, generic AI look, a11y, touch, states, platform), Must/Should/Nice ordering mapped to P1/P2/P3 | UXKIN MCP **not reachable** from this session (proxy 403), so no real-product examples |
| `ui-design-review:ui-compare` (alias of `ui-design-review:compare`, invoked once) | yes | yes | Compared against the three owner-supplied reference images instead of UXKIN, plus common web conventions; "Reference comparison" section | UXKIN unreachable; no real product journeys were opened |
| `website-design:web-review` (alias of `website-design:review-page`, invoked once) | yes | yes | Phone/tablet/desktop + keyboard, generic look, consistency with tokens, copy, layout (no horizontal scroll, line length), states, layout shift | No dark mode exists (none in brief); meta/OG basics not in scope of an app shell |
| `ui-consistency:verifying` | yes | yes | Separate agent from the author (this agent wrote none of the code). Checklist = `docs/UI_REFERENCE_ANALYSIS.md` §5 tokens, §6 page tree, §7 responsive, §8 kit; region-by-region compare, report only differences, values through the theme, type on the scale, say what was not checked | No `finding-patterns` checklist exists, so the doc is an unreviewed checklist. The calibration (dispatcher plants one difference) was **not** run — the dispatcher did not supply one |

Not checked: dark mode (none exists), screen-reader output by ear (only roles/labels/live-region code + keyboard order), axe (axe-core not installed; no install done), real iOS/Android devices (Chromium emulation only), 2.5 s-ball "flash" animation by eye frame-by-frame (measured via `document.getAnimations()` instead). Cost: 8 routes compared, ~45 project files opened, ~25 searches, 7 scripts.

---

## What matches the design intent

- **Calm, light, minimal.** Warm canvas, white hairline cards, charcoal type, emerald used sparingly (live chip, active tab underline, links). No gradients, neon or decorative illustration anywhere (`shots/1440x900-in_match_demo-fold.png`).
- **Score is the strongest element** at every width: 36 px under 640, 44 px above, tabular figures, team code mark beside it (`shots/375x812-out_match_demo-fold.png`, `shots/2560x1440-out_match_demo-fold.png`).
- **Tabular numerals** on all scores, overs, ranks, points (`.tnum`); the ticking score does not jitter.
- **No horizontal page overflow** at any of the 13 viewports, logged in or out, and none with the long-content fixtures (`metrics.json`, `states-long.json`: `overflowX:false` everywhere).
- **Two-tone card titles** ("Predict *the next over*", "Fan *chat*") from the references, applied consistently via `CardHeader`.
- **Ball chips carry symbols, not colour alone** (0 · 4 · 6 · W · wd · 1lb), with `aria-label` long forms.
- **Skeletons shaped like content** for scoreboard, feed, scorecard, leaderboard, chat (`states/loading-375-live.png`, `states/loading-1280-predict.png`); `aria-label` "Loading …" groups.
- **Empty states say what will appear** ("Waiting for the first ball — Deliveries appear here the moment they are bowled", "No points yet — Points appear after the first predicted over ends") (`states/empty-1280-live.png`).
- **Reduced motion works:** under `reduce`, the live-dot pulse stops (`1e-05s x1`), `enter`/`flash`/`shimmer` collapse to 0.01 ms (`states-motion.json`).
- **Reading position is kept when a ball arrives:** scrolled into the feed, the row being read stayed at the same screen position while new balls were inserted above (scroll anchoring; `states-cls.json` `reading`).
- **Chat moderation and rate limit keep input and explain** ("You're sending messages too fast. Try again in 6s." with live countdown, send blocked; abusive text kept in the box) (`walk/b03-chat-abusive.png`, `walk/b04-chat-ratelimited.png`).
- **Sign-up returns to the page that asked** (Predict → Sign in to predict → Create an account → back on Predict with the form) (`walk/a06-after-signup.png`).
- **Arrow keys move between the Ball by ball / Scorecard tabs** and the prediction radios; skip link first in tab order.
- **Ask states its data limits** ("Answers come only from this match's stored ball-by-ball data … never guesses") and refuses predictions ("I can only report what has happened") (`walk/c04-ask-unanswerable.png`).

---

## Findings

Severity: **P1** major usability/feature defect · **P2** important usability/responsive/consistency defect · **P3** polish.
Totals: **P1 = 2, P2 = 14, P3 = 17.**

### P1

**1. Fan chat cannot be reached at 768–1023 px (tablets, landscape phones ≥ 768).**
Route: `/match/demo` (and every match route) · Viewports: 768×1024, 932×430, 900×1000, 1024 is fine.
Screenshots: `shots/768x1024-in_match_demo-fold.png`, `walk/f01-900-live.png`, `shots/932x430-in_match_demo-fold.png`.
Seen: at 900 px the only visible links are Skip, Krikbuzz Live, Match centre, Predictions, Leaderboard, Ask the match, Sign in; `#chat-title` not visible (`walk.json` f01). The bottom tab bar (which holds "Chat") disappears at `md`, the primary nav has no Chat item, and the Live rail (Predict + Chat) only appears at `lg`. `/match/demo/chat` works only by typing the URL, and then no nav item is active.
Root cause: `apps/web/src/components/layout/AppShell.tsx:14-19` (primary nav has no chat), `AppShell.tsx:92` (`md:hidden` on the tab bar), `apps/web/src/routes/views.tsx:51` (`hidden … lg:block` rail).
Fix: keep the bottom tab bar up to `lg` (`lg:hidden` instead of `md:hidden`) and show the primary nav from `lg` (`hidden lg:flex`), which also fixes finding 11; or add a "Chat" item to `navItems().primary` that is shown `md`–`lg` only. Doc §7 already describes 640–1023 as "one wide column", i.e. the phone navigation model.

**2. Chat composer sends twice on a double Enter and wipes text typed while a message is sending.**
Route: `/match/demo/chat` (and the Live rail) · Viewport: any (tested 375×812, 1280×800).
Screenshots: `states/chat-inflight-375.png`, `walk/b04-chat-ratelimited.png`.
Seen (`inflight.js`, POST delayed 1.5 s; reproduced again after the restart as Demo Fan, `states/chat-inflight-375-r2.png`, and the duplicate pair is visible in the live chat rail in `states/kbd-tabpanel-focus-1280.png`): Enter, Enter → two identical POSTs `{"text":"First message in flight"}`; then typing "Second message typed while first is sending" → the box is empty once the first request succeeds. In the rate-limit run, fans' messages appeared out of order ("quick 0, quick 2, quick 1") and later ones were lost. `form.submitting` and "never lose input" are violated.
Root cause: `apps/web/src/features/chat/ChatPanel.tsx:144-147` (no `send.isPending` guard; Enter calls `requestSubmit()` at `:171-175`, which bypasses the disabled button), `ChatPanel.tsx:119` (`onSuccess: () => setText('')` clears whatever is in the box now, not what was sent).
Fix: `if (trimmed && !wait && !send.isPending) send.mutate(trimmed)`; on success clear only if unchanged: `onSuccess: (_d, sent) => setText((t) => (t.trim() === sent ? '' : t))`.

### P2

**3. Scoreboard still says LIVE when the connection is offline or silent; no stale/reconnecting notice where the score is.**
Route: all match routes · 375×812, 1280×800.
Screenshots: `states/offline-375-live.png`, `states/offline-1280-live.png`, `states/reconnecting-375-live-45s.png`.
Seen: offline → header pill "Offline" but the hero keeps the pulsing green "LIVE" chip and "Updated 9s ago" (both rounds). With a socket that opens and drops every 300 ms, the header pill flips between "Live" and "Reconnecting" (round 1 sampled "Live" at 6 s and 46 s, `r1-states-reconnect.json`; round 2 sampled "Reconnecting" at 7 s and 47 s, `states-reconnect.json`) while the hero says "LIVE" with "Updated 47s ago" (balls come every 2.5 s). In round 2 the stale hero also showed contradictory facts: Konkan Cyclones 156/6 after 20.0 ov chasing a Target of 179, yet "Thar Falcons yet to bat" and "Innings break — next innings starts with the next ball" instead of the result (`states/reconnecting-375-live-45s.png`). Likely cause: `ScoreHero.tsx:72-74` drops the scorecard when its `cycle` differs from the last ball's (the server had already started the next game), and then falls back to "yet to bat" and the innings-break text. Doc §6 requires "for live data a reconnecting notice that keeps the last data"; `status.stale` requires a hint.
Root cause: `apps/web/src/features/scoreboard/ScoreHero.tsx:83-85` renders the chip unconditionally; `apps/web/src/stores/live-match.ts:122` sets `live` on `onopen`, staleness (`lastEventAt`) is never shown.
Fix: drive the chip from `useLiveMatch().status` (accent "LIVE" only when `live` and the last event is newer than 3 × `ballIntervalMs`); otherwise a `Chip tone="warning"` "Reconnecting" / `tone="danger"` "Offline" and, under the hero header, `<Alert tone="warning">Connection lost — showing the score as of {overs} ov. Reconnecting…</Alert>`. In a chase without first-innings data, show "Thar Falcons {target − 1}" from `score.target` rather than "yet to bat", and show the result once innings 2 is complete instead of the innings-break text.

**4. Error states say the wrong thing or have no way out.**
Routes: `/match/demo`, `/predict`, `/leaderboard`, `/chat`, `/ask` · 375×812, 1280×800.
Screenshots: `states/error-375-predict.png`, `states/error-1280-live.png`, `states/error-375-ask-post.png`.
Seen with the API failing: Prediction card says "Between games — predictions open again with the next game's first over" (false); "Your predictions" says "No predictions yet …" (false); feed, chat, "your predictions" and Ask errors have no Retry; the leaderboard alert reads only "Internal server error"; up to five red alerts stack on one screen; the Ask question is removed from the input and the failed turn has no "Try again".
Root cause: `apps/web/src/features/predictions/PredictionCard.tsx:71-72` (`!window` also true when `match.isError`), `:149-158` (`MyPredictions` has no `isError` branch), `:125`; `apps/web/src/features/chat/ChatPanel.tsx:58-61`; `apps/web/src/features/commentary/BallFeed.tsx:63-68`; `apps/web/src/features/ask/AskPanel.tsx:45,90-91`; `apps/web/src/features/leaderboard/Leaderboard.tsx:33-35`.
Fix: one `Alert tone="danger"` per region with the region named ("Couldn't load the leaderboard.") and the same `Button size="sm" variant="secondary"` Retry used by `ScorecardView.tsx:38`; in `PredictionCard` test `match.isError` before `!window`; give `MyPredictions` an error branch; in Ask keep the failed turn with "Try again" that resubmits `t.question`. When the match itself fails, show the page-level alert once and let other regions show their skeleton/last data instead of repeating red boxes.

**5. The scoreboard changes height at every over boundary and on first load (layout shift).**
Route: all match routes · 375×812, 1280×800.
Screenshots: `shots/375x812-out_match_demo-fold.png` (at 10.0 ov, no "Bowling" row) vs `shots/320x640-in_match_demo-fold.png` (at 9.1 ov, with it); loading skeleton `states/loading-1280-predict.png` vs loaded `shots/1280x800-in_match_demo_predict-fold.png`.
Evidence: hero height sampled every 1.25 s at 375: 593 → **522** (8.0 ov) → 593 (8.1) … 593 → **548** (9.0) → 593 (`heroh.js`); CLS during play 0.0375 + 0.0528 at 375; on load 0.22 + 0.026 (375) and 0.09 + 0.12 (1280) (`states-cls.json`). Everything below (tabs, feed) jumps ~45–70 px twice an over.
Root cause: `ScoreHero.tsx:187-197` — the "Bowling …" line renders only while a bowler is `current`, which is false between overs; the loading skeleton (`ScoreHero.tsx:36-53`) is ~200 px with no crease column, the loaded hero ~320 px (desktop) / ~590 px (phone).
Fix: keep the row and show the last bowler ("Last over Neel Joshi 1.0-16-1") between overs, or reserve the row height; make the skeleton mirror the loaded layout (stats row, opponent row, crease panel `lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]`).

**6. Long names push the crease panel out of the scoreboard card at 320 px; batters' runs are cut off without an ellipsis.**
Route: `/match/demo` · 320×640 (long-name fixture).
Screenshots: `states/long-320-live.png`, `crop_long320_top.png`.
Seen: the card's right border disappears, "Vihaan Desai Venkataraghavan-Subram" is clipped mid-word and the runs column is gone; the batting-team line is clipped, not truncated.
Root cause: `ScoreHero.tsx:99` base grid has an implicit `auto` column and the crease wrapper `ScoreHero.tsx:141` has no `min-w-0`, so the track grows to the `truncate` (nowrap) min-content; `overflow-hidden` on the card then clips.
Fix: `grid-cols-[minmax(0,1fr)]` on the base grid (the `lg:` variant already uses `minmax(0,…)`) or `min-w-0` on the `ScoreHero.tsx:141` wrapper. Doc §7: "Grid children get `min-w-0`; names truncate with a full-name title".

**7. Scorecard at 320 px always cuts off the B (balls) and W (wickets) columns.**
Route: `/match/demo` → Scorecard · 320×640, normal names.
Screenshot: `states/scorecard-320-normal.png` (also `crop_long320_sc.png`).
Seen: table 304 px inside a 294 px card body (`sc320.js`); "B" and "W" are half visible, with no visible cue that the table scrolls sideways. W is an essential column.
Root cause: `apps/web/src/features/scorecard/ScorecardView.tsx:76,147` `min-w-[19rem]`.
Fix: drop `min-w-[19rem]` (the name cell already truncates via `max-w-0`) and use `table-fixed` with the name column taking the rest; at `< sm` keep R/B (batting) and O/R/W (bowling) as doc §7 says.

**8. Leaderboard truncates every name even when there is room; your own row can show no name at all.**
Routes: `/match/demo/leaderboard`, `/predict` rail · 375×812, 1280×800.
Screenshots: `shots/375x812-in_match_demo_leaderboard.png` ("Journey ..."), `shots/1280x800-in_match_demo_predict-fold.png` (rail), `states/long-375-board.png` ("Bart…", "57 · You" with no name).
Root cause: `apps/web/src/features/leaderboard/Leaderboard.tsx:76-81` — `max-w-0` on the name `th` in an auto-layout table lets the Hits/Pts columns take the width; the "You" chip sits inside the truncating flex and wins the space.
Fix: `table-fixed` with widths on `#` (`w-12`), Hits (`w-20`), Pts (`w-16`) so the name gets the remainder; keep `title={r.name}`; put the "You" chip after the name with `shrink-0` but let the name keep at least its first word (or show "You" as the muted tail of the name, like CardHeader's two-tone).

**9. Ball by ball / Scorecard tab is not in the URL.**
Route: `/match/demo` · 1280×800.
Screenshots: `states/tabs-scorecard-before-reload-1280.png`, `states/tabs-after-reload-1280.png`.
Seen: Scorecard → reload → Ball by ball; Scorecard → Predictions → Back → Ball by ball (`states-tabs.json`). `tab.route` violated; a shared link cannot open the scorecard.
Root cause: `apps/web/src/routes/views.tsx:18` (`useState('feed')`).
Fix: `?view=scorecard` via `useSearchParams` (replace, not push, on switch).

**10. Signing in from Chat (or from the header) drops the fan on the Live page.**
Route: `/match/demo/chat` → Sign in · 375×812.
Screenshot: `walk/e02-after-login-from-chat.png` (`walk.json` e02: `/match/demo`).
Root cause: `ChatPanel.tsx:91` and `AppShell.tsx:79` link to `/login` without `state={{ from }}` (PredictionCard does pass it, `PredictionCard.tsx:76`).
Fix: pass `state={{ from: location.pathname }}` on both links.

**11. Header at 768 px wraps nav items onto two and three lines; "Sign in" wraps; the user name shows "An…".**
Route: all · 768×1024.
Screenshots: `hdr_768x1024-out_match_demo-fold.png`, `shots/768x1024-in_match_demo-fold.png`.
Root cause: `AppShell.tsx:44` shows the primary nav from `md` in a 64 px header with four labels, status, account.
Fix: show it from `lg` (see finding 1) and add `whitespace-nowrap` to nav links and the Sign in link.

**12. On short viewports the section below the scoreboard starts off-screen.**
Routes: `/predict`, `/leaderboard`, `/ask`, `/chat` · 667×375 landscape, 200 % zoom (640×450).
Screenshots: `shots/667x375-in_match_demo_predict-fold.png`, `shots/zoom200-640x450-in_match_demo_predict-fold.png`.
Seen: sticky header 65 px + bottom bar 57 px + "compact" hero ~250 px fill the screen; the Predict card is entirely below the fold (header+bar = 27 % of a 450 px window). `ScoreHero` comment says compact keeps "the section above the fold"; it does not here.
Root cause: `ScoreHero.tsx:28,125,141` — compact only hides the crease and opponent row; the stats row and two-line match header remain.
Fix: a true compact variant for non-Live routes: one row (team code mark, score, overs, RR, LIVE chip) ≈ 72 px, using the existing `TeamMark`, `Chip`, `text-score`/`tnum`; full hero stays on Live.

**13. Signed-in phone header shows no account, only a bare sign-out icon; signing out gives no feedback.**
Route: all · 320–430 px.
Screenshots: `shots/320x640-in_match_demo-fold.png`, `walk/d01-signed-out.png`.
Seen: name hidden below `sm`, button label hidden below `lg`; a single icon next to the status pill signs out in one tap; afterwards nothing says it happened (focus falls to `<body>`).
Root cause: `AppShell.tsx:68-76`.
Fix: below `sm` show the user's initial in the `TeamMark`-style circle as the account control, with "Sign out" text inside it (or always show "Sign out" text, `size="sm"`); after sign out, `Alert tone="info"` / polite status "Signed out" and focus the "Sign in" link.

**14. Prediction copy promises something the UI cannot do; focus is lost after locking in.**
Route: `/match/demo/predict` · 375×812.
Screenshots: `walk/a08-bucket-selected.png`, `walk/a09-locked.png`.
Seen: button says "Lock in prediction"; confirmation says "It locks when the over starts", implying it can still be changed — but there is no change control and the server rejects a second pick (`DUPLICATE_PREDICTION`, `apps/api/src/modules/predictions/prediction.service.ts:66`). After submit focus falls to `<body>` (`walk.json` a09). "awaiting" status uses the warning (amber) chip for a normal state.
Root cause: `PredictionCard.tsx:80-87,104,173`.
Fix: either allow "Change pick" until the over starts (preferred, reversible → no friction) or say "Locked in. Scored when over 19 ends." Move focus to the confirmation (`tabIndex={-1}` + focus). Use `Chip` neutral for "Awaiting result".

**15. Ask: the question box is below the fold on phones, long answers stay hidden, history is lost.**
Route: `/match/demo/ask` · 375×812.
Screenshots: `shots/375x812-out_match_demo_ask-fold.png`, `states/long-375-ask.png`.
Seen: the input sits under six suggestion chips and behind the tab bar; the answer bubble arrives below the bottom of the 28 rem scroll box and is not scrolled into view (only the question was); leaving Ask and coming back clears the conversation (`walk.json` c05).
Root cause: `AskPanel.tsx:36-38` scrolls only when `turns.length` changes, not when an answer arrives; `AskPanel.tsx:78` nested `max-h-[28rem]` scroll; `AskPanel.tsx:26` local state.
Fix: put the form above the suggestions (or sticky at the card bottom), scroll on `[turns]`, drop the nested scroll on phones, and keep turns in the query cache keyed by match.

**16. Ball-by-ball / Scorecard tab panel takes keyboard focus with no visible focus.**
Route: `/match/demo` · 1280×800.
Screenshot: `states/kbd-tabpanel-focus-1280.png` (focus is on the panel; no ring anywhere; re-checked after the restart, `r2shots.js`).
Evidence: Tab order (`kbd.js`): … `BUTTON[tab] "Ball by ball"` → `DIV[tabpanel]` with `outline=none` → … (WCAG 2.4.7).
Root cause: `views.tsx:41,44` `focus-visible:outline-none`.
Fix: remove it (the global `:focus-visible` ring in `styles/index.css` then applies), or add `focus-visible:ring-2 ring-accent/25` like the inputs.

### P3

**17. Copy stutter (copy-check).** Rendered text, screen order:

| Area | Before | After |
|---|---|---|
| Header + hero (375) | Krikbuzz **Live** · **Live** (status) · **LIVE** (chip) — 3× in 3 lines | Krikbuzz Live · status pill only when not live ("Reconnecting"/"Offline"); hero chip "LIVE" stays as the one live signal |
| Predict card (logged in) | Predict the next **over** · Inn 1 · **Over** 20 · Runs in **over** 20? … · quiet **over** · big **over** · Locks … when **over** 20 starts · **Over** 19 in progress — 7× in 12 lines | Predict *the next over* · Over 20 · How many runs? Exact range 10 pts, next range 3 pts · 0–5 quiet · 6–10 steady · 11+ big · Locks in about 3 s · Over 19 in play — your pick 6–10 is locked |
| Login (all widths) | **Sign in** (header) · Welcome back · **Sign in** to predict, chat … · **Sign in** (button) | Hide the header "Sign in" on `/login` and `/signup`; subtitle "Predict overs, chat and see your points." |
| Feed rows | Neel Joshi to Pranav Choudhary / Neel Joshi bowls a dot ball to Pranav Choudhary. **AI** | Keep the meta line; ask the commentary prompt not to repeat both names; show the AI/Auto source once in the tab header ("Commentary: AI where marked") and keep the tag only on AI rows |

Screenshots: `shots/375x812-out_match_demo-fold.png`, `walk/a10-predict-after-20s.png`, `shots/320x640-out_login-fold.png`, `crop_375_feed.png`. Rewritten blocks re-checked: no content word 3× within 4 lines.

**18. Same destinations, different names by breakpoint.** Route: all match routes · 375×812 vs 1440×900 · `shots/375x812-out_match_demo-fold.png`, `shots/1440x900-in_match_demo-fold.png`. Desktop "Match centre / Predictions / Leaderboard / Ask the match" vs phone "Live / Predict / Ranks / Ask" (`AppShell.tsx:14-26`). Use one set (e.g. Live · Predict · Leaderboard · Ask · Chat). H4.

**19. Type values off the documented scale.** Route: all, `/design-system` · 1440×900 · `shots/1440x900-out_design-system.png`. Doc §5: 12/13/14/16/20/28/44. Code: 15 px body/buttons/inputs (`text-[0.9375rem]` 9×: `Button.tsx:21`, `TextField.tsx:35`, `SegmentedControl.tsx:58`, `ChatPanel.tsx:108,179`, `AskPanel.tsx:81,84,122`, `BallFeed.tsx:143`), 17 px wordmark (`Wordmark.tsx:11`), 24 px page titles (`text-2xl`, `AuthPage.tsx:69`, `DesignSystem.tsx:80`), 36 px phone score (`ScoreHero.tsx:108`, documented in §7 but not a token). `/design-system` itself lists "Page title 24" and "Body 15", contradicting the doc. Fix: add `--text-body` (15) and `--text-score-sm` (36) tokens and update the doc scale, or move to 14/16.

**20. Ball chip colours differ from the doc.** Route: `/match/demo`, `/design-system` · all widths. Doc §5: six chip = `accent-soft`, wicket chip = `danger-soft`. Code: solid `bg-accent text-white` and `bg-danger text-white` (`apps/web/src/features/scoreboard/BallChip.tsx:7,10`; seen in `shots/1440x900-out_design-system.png`). Decide which is intended and update the other.

**21. Primary action style and inputs are re-implemented.** Routes: `/match/demo/ask` vs `/match/demo/chat` vs `/login` · 375×812 · `shots/375x812-out_match_demo_ask.png`, `shots/375x812-in_match_demo_chat-fold.png`, `shots/375x812-out_signup-fold.png`. Doc §4 says the emerald accent is for primary actions; the kit's primary is the ink pill. Four hand-written copies of the primary pill as links/buttons: `AppShell.tsx:79`, `PredictionCard.tsx:76`, `views.tsx:118`, `app/ErrorBoundary.tsx:15`. Inputs: Ask is a pill (`AskPanel.tsx:122`, `rounded-full`), chat textarea and auth fields are `rounded-sm` (`ChatPanel.tsx:179`, `TextField.tsx:35`) — three input shapes. Fix: add a `ButtonLink` (same `variants`/`sizes` as `Button`) and use `TextField`/a shared textarea class; correct doc §4 to "ink pill for primary, emerald for live/links".

**22. Disabled and loading buttons look identical and nearly invisible.** Routes: `/match/demo/predict`, `/design-system` · 375×812, 1440×900 · `shots/1440x900-out_design-system.png`. White on `line-strong` #D3D0C6 (`Button.tsx:15`) ≈ 1.5:1; "Saving" equals "Disabled" in `/design-system`; "Lock in prediction" is disabled before a choice with no hint (`walk/a07-predict-form.png`). Fix: keep `Button` enabled and show "Pick a range first" under the control on submit, or use `disabled:bg-subtle disabled:text-muted`; loading keeps `bg-ink` with the spinner.

**23. Circular skeletons render as rounded squares.** Route: `/match/demo` · 375×812, 1280×800. Ball-chip and team-mark skeletons (`states/loading-375-live.png`). `Skeleton.tsx:4` adds `rounded-sm`, the caller's `rounded-full` does not win because `cn` (`lib/cn.ts`) only joins strings. Fix: drop the default radius when a `rounded-*` class is passed, or use `tailwind-merge` in `cn`.

**24. Feed and Over header noise.** Route: `/match/demo` · 375×812, 320×640 · `crop_375_feed.png`. "AI"/"Auto" tag on every row; over header uses the last word of the team ("District 33/2" with a long name, `states/long-320-live.png`) — `BallFeed.tsx:97` `surname(g.battingTeam)`. Use the same 3-letter code as the `TeamMark`.

**25. Chat details.** Route: `/match/demo/chat` · 320×640, 375×812, 768×1024. Time wraps under a long name ("07:33 / AM", `states/long-320-chat.png`; `ChatPanel.tsx:104-106` needs `shrink-0 whitespace-nowrap` on `<time>`); textarea stays 44 px with 313 px of text (`walk/b05-chat-long-typing.png`, `walk.json` b05) and the placeholder is clipped at 320 px — auto-grow to `max-h-32`; "0/280" shows from the start (show from 240 chars); doc §7 "chat fills the view height" not met (`shots/375x812-in_match_demo_chat-fold.png`, ~130 px empty below); `/chat` card at 768 is inset narrower than the hero (`views.tsx:91` `max-w-2xl`, `shots/768x1024-in_match_demo_chat-fold.png`).

**26. Dates and times.** Routes: `/match/demo/chat`, scoreboard on every match route · 375×812, 1440×900 · `shots/375x812-in_match_demo_chat-fold.png`, `states/reconnecting-375-live-45s.png`. Chat uses `hour: '2-digit'` → "07:01 AM" (`lib/cricket.ts:69-71`); messages from an earlier day show only a time. "Updated 46s ago" has no absolute time on hover. Use `Intl.DateTimeFormat` with `timeStyle: 'short'`, prefix "Yesterday"/date when not today, and `title` with the full time on `<time>` (ui-ux-date display rules).

**27. Copy in system words.** Routes: `/match/demo/chat`, `/match/demo/ask`, `/match/demo/predict`, `/match/demo/leaderboard` · 375×812 · `walk/b03-chat-abusive.png`, `walk/c03-ask-answer.png`, `states/error-375-predict.png`, `shots/375x812-out_match_demo_ask.png`, `walk/a02-predict-logged-out.png` vs `walk/a07-predict-form.png`. Fix uses existing `Alert` tones; copy only. Moderation: "Not sent — message flagged by ai moderation. Keep it friendly." (`ChatPanel.tsx:152`, lowercases the server message); raw "Internal server error" in alerts (`lib/api.ts:46` message passed through); Ask footer "as of ball 603" is an internal sequence number (`AskPanel.tsx:87`; say "as of 17.3 ov"); logged-out vs logged-in predict text differ ("Exact bucket scores 10, the next bucket 3" vs "Exact bucket 10 pts, next bucket 3 pts", `PredictionCard.tsx:75,97`); "bucket" is internal (fans say range); suggestion "How many runs are needed?" offered in the 1st innings (`AskPanel.tsx:22`); leaderboard title "Leaderboard · all games" breaks the two-tone pattern (`Leaderboard.tsx:24`).

**28. Empty/loading treatments differ.** Route: `/match/demo/predict`, `/match/demo` · 375×812. Fix: use `EmptyState` (icon `Target`) for "Your predictions"; give `InningsSummaries` a `SkeletonGroup` and an `Alert` with Retry. "Your predictions" empty is plain text, the other empties use `EmptyState` with an icon (`states/empty-375-predict.png`); `InningsSummaries` renders nothing while loading or on error (`InningsSummaries.tsx:9`).

**29. Leaderboard content.** Routes: `/match/demo/leaderboard`, `/predict` rail · 1440×900, 1280×800. Root cause: `Leaderboard.tsx:42-50` auto table layout, `views.tsx:68` `limit={10}`. Three rows of "Journey Fan", all rank 1, are indistinguishable (`shots/1440x900-in_match_demo_leaderboard-fold.png`); the "Hits" column floats mid-table on desktop; "Hits" meaning only in a `title`; the Predict rail shows the top 10 without a "See full leaderboard" link (`views.tsx:68`). Show total ("12 fans"), explain Hits in the header ("Exact"), add the link.

**30. Signed-in user on `/login` sees the sign-in form** (route `/login`, 1440×900) while the header shows them signed in (`shots/1440x900-in_login-fold.png`). Redirect to `from` when `user` exists (`AuthPage.tsx`).

**31. Wide screens.** Route: all match routes · 1440×900–2560×1440. Root cause: `ScoreHero.tsx:99` two-column grid gives the score column all spare width. At 1440–2560 the score column of the hero is ~900 px wide with ~300 px used (`shots/2560x1440-out_match_demo-fold.png`); the 44 px score stays the same from 640 to 2560. Hierarchy still holds; consider `lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]` → put the stats beside the score at `2xl`.

**32. Touch targets 36 px.** Routes: header (all), `/match/demo/ask`, `/match/demo` · 375×812 · `shots/375x812-out_match_demo_ask-fold.png`. Root cause: `Button.tsx:20` (`sm` = `h-9`), `AskPanel.tsx:70` (`min-h-9`), `AppShell.tsx:79` (`h-9`). Sign in, Sign out, Ask suggestions, "Show earlier deliveries" (`metrics.json` `small`) use `Button size="sm"` / `min-h-9`. They pass WCAG 2.2 AA (24 px) but not the 44 px used everywhere else in the kit (`md` buttons, tabs, segmented). Use `min-h-11` on phones.

**33. Translucent blurred header and tab bar** (all routes, 375×812, `crop_375_feed.png` shows feed text through the bar) (`AppShell.tsx:41,92` `bg-surface/95 backdrop-blur`) — a light glass effect the brief excludes. Use solid `bg-surface`.

---

## Cognitive walkthrough (375×812, running app)

User group (assumption, marked): cricket fans on a phone, following a match while doing something else; know overs, runs, strike; first visit. Evidence: the brief and doc §6; no user research available.

### Task A — "Predict the next over" (first-time fan)

| Step | Action | Q1 right thing | Q2 notice | Q3 connect | Q4 progress | Result |
|---|---|---|---|---|---|---|
| A1 | Tap "Predict" in the tab bar | Yes — word in the bar | Yes — always visible | Yes | Yes — card with "Sign in to predict" | PASS |
| A2 | Tap "Sign in to predict" | Yes | Yes | Yes | Yes — login page | PASS |
| A3 | Tap "Create an account" | Yes | Yes (small link at the card foot) | Yes | Yes | PASS |
| A4 | Fill name, email, password; Create account | Yes | Yes | Yes | Yes — back on Predict with the form | PASS (no on-blur check: email error appears only on submit, `walk.json` a05b) |
| A5 | Pick a range (0-5 / 6-10 / 11+) | Yes | Yes | **No** — "Exact bucket 10 pts, next bucket 3 pts": "bucket" is not the fan's word | Yes — pill selected | FAIL (Q3) → finding 27 |
| A6 | Lock in prediction | Yes | Yes | Yes | **No** — confirmation says it locks later, no way to change; focus lost | FAIL (Q4) → finding 14 |
| A7 | See points after the over | Yes | Yes (in the same card) | Yes | Yes — "+10 pts" chip | PASS |

On 667×375 landscape and at 200 % zoom A1 fails Q2/Q4: the card is below the fold (finding 12).

### Task B — "Say something in the chat"

| Step | Action | Q1 | Q2 | Q3 | Q4 | Result |
|---|---|---|---|---|---|---|
| B1 | Tap "Chat" | Yes | Yes on phones; **No** at 768–1023 (finding 1) | Yes | Yes | PASS phone / FAIL tablet |
| B2 | Type, press Enter | Yes | Yes | Yes | **No** — a second Enter posts twice; a follow-up message is wiped | FAIL (Q4) → finding 2 |

### Task C — "Ask who is top scorer"

| Step | Action | Q1 | Q2 | Q3 | Q4 | Result |
|---|---|---|---|---|---|---|
| C1 | Tap "Ask" | Yes | Yes | Yes | Yes | PASS |
| C2 | Type own question | Yes | **No** — input below the fold behind the tab bar | Yes | Yes | FAIL (Q2) → finding 15 |
| C2' | Tap a suggestion | Yes | Yes | Yes | Yes — answer with source line | PASS |

### Task D — returning fan / logged-out visitor

| Step | Action | Q1 | Q2 | Q3 | Q4 | Result |
|---|---|---|---|---|---|---|
| D1 | On Chat, tap "Sign in", sign in | Yes | Yes | Yes | **No** — lands on Live, not Chat | FAIL (Q4) → finding 10 |
| D2 | Wrong password | Yes | Yes | Yes | Yes — "Email or password is incorrect", password kept | PASS |
| D3 | Sign out on a phone | Yes | **No** — bare icon | **No** — no label | **No** — nothing confirms | FAIL → finding 13 |

Summary: 9 of 15 steps pass (B1 counted as a pass on phones; it fails at 768–1023). Failures: Q2 at B1 (tablet), C2, D3; Q3 at A5, D3; Q4 at A6, B2, D1, D3.

---

## Review — containers and heuristics

| Container | loading | empty | ready | error | warning/stale |
|---|---|---|---|---|---|
| Scoreboard | ✓ skeleton (shorter → shift, f.5) | ✓ "Waiting for the first ball" | ✓ | ✓ Retry | ✗ no stale/offline in place (f.3) |
| Ball by ball | ✓ | ✓ | ✓ | ✗ no Retry (f.4) | — |
| Scorecard table | ✓ | ✓ | ✓ (320 clipped, f.7) | ✓ Retry | — |
| Prediction form | ✓ | ✓ between games | ✓ | ✗ wrong message (f.4) | ✓ locked/too late |
| Your predictions | ✓ | ✓ | ✓ | ✗ shows empty (f.4) | — |
| Leaderboard table | ✓ | ✓ | ✓ (names, f.8) | ~ Retry, no context | — |
| Chat | ✓ | ✓ | ✓ | ✗ no Retry | ✓ moderation, rate limit |
| Ask | ✓ per answer | ✓ suggestions | ✓ | ✗ no Try again | ✓ AI offline info |
| Innings summaries | ✗ hidden | ✗ hidden | ✓ | ✗ hidden | — |
| Auth form | ✓ button spinner | — | ✓ | ✓ field + form errors, input kept | — |

H1 status: finding 3 (LIVE while offline/stale). H2 real-world words: finding 27 ("bucket", "ball 603"). H3 control/freedom: finding 14 (no change of pick), 13 (sign-out one tap, no undo needed but no feedback). H4 consistency: findings 18–21. H5 error prevention: finding 2 (double send). H6 recognition: finding 9 (tab forgotten), 15 (input hidden). H7 efficiency: finding 10 (return to place), 15 (history lost). H8 minimalist: finding 17 (stutter), 24 (tag noise). H9 recover: finding 4. H10 help: no finding — the prediction card and Ask carry their rules in context.

Behave audit (ad-hoc patterns, ripgrep `--pcre2`, `apps/web/src`): spinner over an area 0 (2 hits are a button spinner and the status pill — legitimate); disabled submit 3 (`PredictionCard.tsx:104`, `ChatPanel.tsx:181`, `AskPanel.tsx:124`; chat and ask are one-field forms → legitimate exception; prediction has no visible reason → finding 22); "OK" 0; "Are you sure" 0; visually hidden labels 2 (chat, ask inputs have placeholders only — acceptable for single-field composers but the Ask placeholder "e.g. Who has taken the most wickets?" is clipped at 375); raw query error 1 (`ScorecardView.tsx:35` `isError && !data` — correct: keeps stale data on background failure).

Acceptance criteria:
1. At 768, 900 and 1000 px wide, a fan can reach Fan chat in one tap from every match route.
2. Pressing Enter twice in the chat sends one message; text typed while a message is sending is still in the box afterwards.
3. With the network offline for 5 s, the scoreboard shows "Offline" (not LIVE) and the last score with its over; when no ball has arrived for 7.5 s the chip reads "Reconnecting".
4. When any region fails to load, it names itself, offers Retry, and the Prediction card never says "Between games".
5. During 60 s of live play at 375 px the scoreboard height does not change; load CLS < 0.1.
6. At 320 px with 60-character team and player names, every scoreboard and scorecard value (R, B, O, R, W) is visible and names end in an ellipsis with the full name on hover/long-press.
7. At 375 px the leaderboard shows "Journey Fan" in full; the signed-in fan's own row shows their name and a "You" marker.
8. Reloading `/match/demo?view=scorecard` opens the Scorecard tab; Back returns to it.
9. Signing in from Chat returns to Chat.
10. At 667×375 and at 200 % zoom the section title of Predict/Leaderboard/Ask/Chat is visible without scrolling.
11. With the keyboard alone every focus stop shows the focus ring.
A group session or a test with real fans should confirm these results.

---

## Verifying against `docs/UI_REFERENCE_ANALYSIS.md` (ui-consistency)

Checklist: the doc §5–§8 (no `finding-patterns` checklist exists; this one was not reviewed by anyone). Pages compared: 8 routes.

```
App shell (§6)          Primary nav lacks Chat; tab bar hidden at md → chat unreachable md–lg (f.1)
                        Connection status: fine; hero LIVE chip ignores it (f.3)
Scoreboard (§6)         "Last updated <time>": present; "This over" chips present; reconnecting notice missing (f.3)
/match/demo (§6)        rail Prediction + Chat only ≥ lg — doc does not say what md shows; result is no chat (f.1)
/match/demo/predict     rail Leaderboard limited to 10, no link to full (f.29)
/match/demo/chat        "chat fills the view height" not met (f.25)
States (§6)             error alert with Retry missing in feed, chat, predictions, ask (f.4); summaries have none (f.28)
Responsive (§7)         "names truncate with a full-name title" broken in hero at 320 (f.6); "tables scroll inside their card"
                        produces clipped essential columns (f.7); score 36 px < 640 ✓; content capped 1320 ✓
Tokens (§5)             type sizes off scale (f.19); six/wicket chip colours differ (f.20); primary colour wording (f.21);
                        motion: flash 1200 ms is not one of fast/base/slow (tokens.css `--animate-flash`) — documented nowhere
Kit (§8)                Button re-implemented 4× (f.21); inputs 3 shapes (f.21); EmptyState not used for "Your predictions" (f.28)
```
True, but not this task's: doc §4 ("emerald for primary actions") and §8 ("Primary is the dark pill") disagree with each other; the code follows §8.
Not evaluated: screen-reader speech, colour contrast of every pair (only the disabled button was computed), dark scheme (none).

---

## Reference comparison (R1 Bambet, R2 flooks, R3 Valuebet — betting/brand elements excluded)

| Principle in the references | Krikbuzz Live | Verdict |
|---|---|---|
| Light neutral canvas, white cards, hairline borders, soft shadow (R1–R3) | Warm canvas, white cards, `line` borders, `shadow-card` | **Preserved** |
| Two-tone section titles ("League **Games**", "Football **Games**") | `CardHeader` title + muted tail on every card | **Preserved**; "Leaderboard · all games" breaks it (f.27) |
| Horizontal primary nav with underline for active (R1, R2) | Same, accent underline | **Preserved** at ≥ 1024; **inconsistent** at 768 (wrapping, f.11) |
| Match row grammar: teams stacked, scores right-aligned, small LIVE badge, muted meta (R1–R3) | Feed over header "Over 10 · 7 runs ……… Falcons 94/2"; ball rows with right-hand meta | **Adapted** to ball-by-ball; team short name breaks with long names (f.24) |
| Pill segmented control for small choices (R1 time filter) | Prediction ranges 0-5 / 6-10 / 11+ with hints | **Adapted and improved** (radio semantics, arrow keys, hints) |
| Three-zone desktop: nav · main · right rail with secondary task (R1 bet slip, R2 league table, R3 notifications) | Main + 340/360 px rail (Predict + Chat / Leaderboard / Summaries) | **Adapted** (no left sport tree — correct for one match); rail tables still cramped (f.8) |
| Hero match card with both sides either side of centre (R3) | Batting side dominant, opponent line below, crease panel right | **Improved** for cricket (one side bats); hero leaves empty width ≥ 1440 (f.31) |
| Tables with light separators, small grey uppercase headers, numbers right-aligned (R1, R2) | Scorecard and leaderboard exactly so | **Preserved**; column sizing still inconsistent (f.7, f.8) |
| One accent colour used sparingly for the primary action (R1 orange, R2 yellow, R3 blue) | Emerald for live/links; primary action is ink | **Adapted** (calmer); doc and kit disagree on which colour is "primary" (f.21) |
| Dense, colourful status (R1 odds grid, R2 crests, R3 photos) | Not copied; symbols + soft chips | **Improved** (calm, no colour-only meaning) |
| References keep the filter/tab state visible and selectable (R2 "All Games / LIVE Games", R3 tabs) | Ball by ball / Scorecard tabs | **Still inconsistent**: not in the URL (f.9) |
| R3 notifications panel with timestamps | Chat with times | **Still inconsistent**: "07:01 AM", no date (f.26) |

UXKIN (real-product library) was not reachable from this session, so no live product journeys were compared; the comparison is against the three supplied images and common web conventions only.
