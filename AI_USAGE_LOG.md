# AI usage log

The competition allows any AI tool. This log records truthfully where AI was used, what was checked
by hand, and what was changed or rejected. Entries are added as work happens.

## Tools
- **Claude Code** (Anthropic), run as a coding agent in a cloud session against this repository.

## Log

### 21 Dec 2026 — Planning and foundation
- **Delegated:** reading the brief and rules, proposing the architecture, writing the monorepo
  scaffolding, the Drizzle schema, shared cricket/prediction functions and the simulator engine.
- **Decisions made with AI and checked:**
  - Native `ws` instead of Socket.IO, because the brief defines a raw JSON protocol at `/ws`.
  - Reconnect design: register the socket in "catch-up" mode, buffer live events, replay from the
    database, drop buffered duplicates by `seq`, then go live. Checked against the race where a ball
    is committed between the replay query and the subscription.
  - Over numbers in predictions are 1-based (over 1 = deliveries 0.1–0.6), the same numbering as the
    `over` field on every ball, so a client can always predict `lastBall.over + 1`.
- **Verification:** see test entries below (added when tests are run; nothing is claimed untested).

### 21 Dec 2026 — Backend verification
- **Tests found real defects, fixed before commit:**
  - Moderation missed `f*cking` (asterisk masking) → added masked stems; unit tests list blocked and allowed phrases,
    including cricket words like "niggle" that a naive word list would block.
  - Test harness hung on shutdown: the outbox relay's LISTEN connection was never released → `relay.stop()` in `close()`.
  - One test expectation of mine was wrong (0-5 vs 6-10 *is* adjacent = 3 pts); the code was right, the test was fixed.
- **Verified by running:** 87 backend tests; 50-client load test (single instance and Redis follower);
  killing the leader instance and watching the other take over without a seq gap.

### 21 Dec 2026 — Frontend
- **Delegated:** reference analysis, design tokens, component kit, pages, live store.
- **Checked in a real browser (Playwright/Chromium), defects found and fixed:**
  - Prediction history returned 401 on first paint: child queries ran before the auth effect configured the token
    → token getter configured at module load.
  - Ask page crashed after the second question: an effect written as `() => el.scrollIntoView()` returned a Promise
    (current Chromium), which React treated as a cleanup function → effects use block bodies.
  - Score meta line wrapped with a leading "·" on phones; Predict screen pushed below the fold by the full
    scoreboard → compact scoreboard on non-live sections below `lg`.
- **Contrast ratios** in the design doc were computed, not estimated (first estimates were slightly off and corrected).

### 21 Dec 2026 — QA loop (owner-approved)
- **Delegated:** four independent read-only audits run by AI review agents (backend+security, frontend code+performance,
  UI/UX, accessibility+responsive), each with written review rules.
- **Checked by running, not by reading:** every reviewer finding marked "reproduced" was re-checked; fixes were verified
  with new regression tests (backend 9, web 5), the reviewers' own axe and responsive scripts, Lighthouse before/after
  and the browser journey.
- **AI got things wrong and was caught:**
  - my first fix for the scoreboard's connection state flashed a "connection lost" banner on every load (Lighthouse
    showed CLS 0.55); corrected;
  - adding `role="log"` to the chat list broke its list semantics (axe: 23 violations); moved to a wrapper;
  - a rename of a variable called `window` missed half the uses; caught by `tsc`;
  - some of my own test expectations and test setups were wrong (flagged where the code was right).
- **Real model (Gemini) evaluated, not assumed:** commentary invented shot details → stricter prompt and validator;
  the free-tier quota could not sustain one call per ball → micro-batching, circuit breaker, request budget.
- **Rejected AI suggestions:** "allow changing a prediction" (the API contract has no update route); "remove the AI/Auto
  label on each commentary line" (kept: honest source labelling matters more than less noise); "dark theme" (out of
  scope for the agreed light design).

### 22 Dec 2026 — Live check after the first night
- **Delegated:** ARCHITECTURE.md, WALKTHROUGH_PREP.md, and an analysis of the live ball history.
- **The AI had been wrong:** it had reported the live link as kept awake and AI commentary as working. The stored balls
  showed the match running 29% of the time and 481 of 5,305 lines written by Gemini. Cause of the second: a per-minute
  budget (12/min) against a daily quota (500/day). README and ARCHITECTURE now state both limits.

### 22 Dec 2026 — Azure deployment prepared
- **Delegated:** Azure template, one-time setup script and release workflow. Live on Azure since 22 Dec.
- **Checked by running:** template compiled with Microsoft's Bicep compiler; script rehearsed against a stand-in for the
  Azure CLI (first run, re-run, refusal, blocked region); a new test fails without the fix below and passes with it.
- **Found on the way:** some proxies add a changing port to each visitor's address, which would have let every request
  dodge the per-IP login and sign-up limits.
- **The AI got it wrong:** the first real run failed. The script trusted Azure's size list, which offered the small
  database in Central India, but creating it was refused. It now creates the database first and moves to the next region
  when one refuses.
- **Did not trust the first failure or the first pass:** the 50-client test failed twice from the AI's own sandbox. The
  refusals came from the sandbox's proxy, not the app, so the test now runs from GitHub's servers, where it passes.
- **Found by measuring:** the first release paused the match for 53 s and 7 s; an unnecessary second restart was removed.

### 22 Dec 2026 — AI quota, chat insults, Ask refusals
- **Decided by me:** share the 500 daily Gemini requests equally between the day's games.
- **Delegated:** the budget, batching, second model, library of lines written in advance, insult rules, Ask refusals.
- **The AI's earlier mistakes, found here:** "micro-batches of 8" really carried one or two balls, because nothing made
  them wait. The chat filter read "!" as the letter "i", so "you are an idiot!" passed.
- **Did not trust the generated lines:** many claimed what one ball cannot tell ("once again", "non-striker end"). Those
  were removed; a test runs every remaining line through the validator.
- **Checked by running:** a simulated day of 144 games, the production build with the main model refusing, all tests.

### 22 Dec 2026 — bonus: offline scorecard, wicket alerts, voice
- **Decided by me:** build all three bonus features.
- **Delegated:** service worker, saved scorecard, Web Push, voice input and spoken answers, tests.
- **Found by running it in a browser:** the page trusted the browser's "online" flag, which is wrong on dead Wi-Fi, and
  the alert button waited for ever when the browser's push service was blocked. Both fixed.
- **Older bugs found on the way:** opening the page offline and reconnecting left the ball feed almost empty; leaving Ask
  while an answer was loading left it loading for ever.
- **Second review by another AI agent, after the release:** it found that a page opened on dead Wi-Fi could say LIVE and
  lose the feed's history, and that a saved scorecard could appear without its "saved" label. Both reproduced, fixed and
  covered by tests.
- **Proven later by me, not by the AI:** alerts and voice on a real phone, on the live link (23 Dec).

### 23 Dec 2026 — AI quota for summaries, one server
- **Decided by me:** AI summaries only for games somebody watched; stay with one live server.
- **Delegated:** the change, its tests, and the cost comparison for a second server.
- **The AI got it wrong:** it first explained missing live lines by "nobody was watching". The stored balls showed that a
  watched game gets few lines too, because of the equal share. It also counted one model's quota where the app has two.
- **Found on the way:** a WebSocket test could fail on a slow machine because it accepted another ball's commentary.

### 23 Dec 2026 — long histories without delaying the match
- **Delegated:** a check of every requirement in the brief on the live link, and the fix for what it found.
- **Found:** downloading a whole day of balls could delay the next ball, and 50 fans joining with `since=0` made balls more
  than a second late. Both fixed and measured before and after (ARCHITECTURE §6 and §16).
- **The AI got it wrong first:** its first version of the fix covered only the REST download, not the WebSocket; and its
  first block size made a short reconnect read 500 balls for 4 missed ones. A second AI review found that a fan could miss
  balls when old ones were deleted right after the last one seen. Tests, a measurement and that review showed it.
- **AI commentary that was wrong:** I had the 2,230 live AI lines of one day compared with the stored balls. Some claimed things one
  ball cannot tell ("off the mark" for a batter on 29, the bowler "facing" the batter). The checker now rejects claims about
  earlier balls, how the ball was played and swapped roles (17 % of that day's lines), and the instructions forbid them.
- **Run for the first time as written:** the README's production and Docker commands. Both had failed; fixed and run in a clean copy.

### 26 Dec 2026 — Text missing on a fast match
- **Reported by me, reproduced by AI on the live link:** a ball waiting for its AI line showed an empty bar for up to 8.4 seconds.
  Now every ball is stored and sent with a library line, and the AI line replaces it.
- **Found while checking the fix in a browser:** at the start of a game the "At the crease" panel still said "Between innings"
  after the first ball. The first correction missed new games (the server prepares their empty scorecard early); a run over
  three matches showed it, and the second correction passed.

### 27 Dec 2026 — Over summary, chat details, fan test
- **Decided by me:** the Over summary tab and its layout, the live sign after the user's name, match details on chat messages, a
  3-second gap between balls, and a large fan test with a report.
- **Delegated:** building these, the test script and the report.
- **The AI set 2.9 seconds, not 3:** the brief allows 3 at most, and a timer set to exactly 3 would sometimes be late.
- **The AI got it wrong first:** its fan test counted no live balls, because it expected the message fields in a fixed order. A
  trial with 300 fans showed it. The new tab also pushed the page sideways on 320-pixel phones; a browser check showed it.
- **Not claimed:** a million fans at once. 19,000 were measured; the rest is a calculation and is labelled so.
