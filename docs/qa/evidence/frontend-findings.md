> Raw reviewer report (audit agent, read-only). Paths under /tmp/... refer to screenshots and scripts kept in the session scratchpad, not in this repo. Fix status: see the matching docs/*_AUDIT / *_REPORT / *_REVIEW file.

# Krikbuzz Live web app: frontend audit

Scope: `/home/user/krikbuzz-live/apps/web` (frontend source unchanged since commit 3e360fb; served bundle `index-D3BWXLNH.js`, the same hash as my scratch build). This was an audit only. No repository files were edited, nothing was committed and the server was not restarted.
Scripts and raw outputs are in `/tmp/claude-0/s/044556068005/scratchpad/qa/frontend/` (`pw/*.js` and `pw/*.out`, `unit/`, `lh-*.json`, `sme.json`, `build.txt`).

Side effect: when I started, the documented demo login returned `INVALID_CREDENTIALS`, so I created one local QA account through `POST /api/auth/signup` (`qa-fe-1797838712@example.test`, name "QA Frontend"). After the backend restart the documented account `fan@krikbuzz.live` worked, and the final signed-in measurement used it.

## Skills

| Skill | Available | Loaded | Applied | Limitations |
|---|---|---|---|---|
| `frontend-ui-engineering:frontend-ui-engineering` | yes | yes (SKILL.md plus `references/review.md` and `references/performance.md`) | Its 13 rules and the review dimensions: design-system boundary, tokens, accessibility, performance (observers, layout shift, long lists, hooks), motion, states and i18n. Its severity rubric was mapped onto the P0–P3 definitions in the brief. | Where the skill's rubric is stricter than the brief (for example "a scroll listener that measures is P1"), I used the brief's definitions and say so in the finding. I did not open `accessibility.md`, `motion.md`, `cross-browser.md` or `i18n-rtl.md` individually. I did not walk the app in WebKit or Firefox. |
| `vercel:react-best-practices` | yes | yes (SKILL.md rule index) | React rules only: `rerender-*` (derived state, defer reads, memo, functional setState, dependencies), `client-*` (event-listener dedupe, passive listeners), `bundle-*` (code splitting, conditional loading), `rendering-*` (content-visibility, conditional render) and `js-*`. | Next.js and server rules were skipped (there is no Next.js). Individual rule files were not opened, only the index. |
| `code-review` (args `high apps/web/src`) | yes | yes (ran as a forked review) | It returned 13 findings. I checked each one against the code. Two of them (stale reconnect timer, duplicate socket) I had already reproduced in the browser, and one (missed chat and commentary after an outage) I reproduced. The rest are marked "code-verified" (I read the path and agree) or "reported, not reproduced". | Static review only. Findings that depend on server behaviour (seq reset, retention gaps) were not exercised. |
| `frontend-design:frontend-design` | yes | yes | Used only to judge the design quality of the shipped UI (palette, type, structure, generic tells). No redesign was done. | Judgement from code plus Lighthouse filmstrip data. No side-by-side visual review with screenshots beyond `outage-after.png`. |

## Measurements

All in headless Chromium (Playwright 1.63, Chromium 1243) against http://localhost:8080 unless stated otherwise.

**Build and static checks**
- `npx tsc -p tsconfig.json`: exit 0, 3.5 s.
- `npx vitest run`: 1 file, 7/7 tests pass.
- `npx vite build --outDir …/qa/frontend/dist`: built in 459 ms. Output is a single main chunk.
  - `index-D3BWXLNH.js`: 446,447 B raw, 137,898 B gzip -9. Vite reports 139.74 kB gzip.
  - Lazy `DesignSystem` chunk: 8,726 B (3.1 kB gzip).
  - CSS: 36,467 B (7.6 kB gzip).
  - 7 Inter woff2 subsets; only latin (48 KB) is fetched for this page.
  - Source maps are emitted and served publicly (`/assets/index-D3BWXLNH.js.map` returns 200).
- Bundle composition (`npx source-map-explorer@2 … --no-border-checks`, bytes of minified output):
  - react-dom 206,107
  - react-router 91,686
  - app features 37,017
  - @tanstack/query-core 32,951
  - app components 10,795
  - lucide-react 9,275
  - Radix (collection, roving-focus, presence, tabs, slot, context) ≈ 21,000
  - react 8,104
- Compression: `curl -H 'Accept-Encoding: gzip, br'` on the JS returns `Content-Length: 446447` with no `Content-Encoding`. The 180-ball snapshot `GET /api/matches/demo/balls?since=…&limit=180` transfers about 102 KB uncompressed. This was re-checked after the backend restart and is still uncompressed.

**Lighthouse 12.8.2** (`CHROME_PATH=/opt/pw-browsers/chromium npx --yes lighthouse@12 http://localhost:8080/match/demo --chrome-flags="--headless --no-sandbox" --output=json` with default mobile settings and with `--preset=desktop`)

| | Perf | A11y | Best practices | SEO | FCP | LCP | TBT | CLS | SI |
|---|---|---|---|---|---|---|---|---|---|
| mobile | **55** | 100 | 100 | 91 | 3.5 s | 4.8 s | 330 ms | **0.246** | 3.5 s |
| desktop | **75** | 100 | 100 | 91 | 0.7 s | 1.0 s | 20 ms | **0.862** | 0.7 s |

Failing audits on both: CLS / layout shifts, `uses-text-compression` (est. 426 KiB), `unused-javascript` (est. 216 KiB of 446 KiB), `render-blocking-resources`, and `robots-txt` (`/robots.txt` returns index.html).
Desktop CLS culprits: the main grid `div.grid …lg:grid-cols-[minmax(0,1fr)_340px]` (0.551) and `main#content` (0.311).

**Core Web Vitals via PerformanceObserver** (`pw/vitals.js`; layout-shift, LCP, paint and longtask observers injected with `addInitScript`)
- Desktop 1350×940: FCP 164 ms, LCP 244 ms, CLS **0.783** within 6 s of load and **0.980** after 30 s of live play. No long tasks.
- Pixel 7, unthrottled: FCP 168 ms, CLS 0.040 at load and 0.267 after 30 s. The largest in-play shift (0.13) came when a new over group was inserted at the top of the feed.
- Pixel 7 with 4× CPU throttling and 150 ms / 1.6 Mbps network: FCP 3,080 ms, LCP 6,492 ms, CLS 0.276 at load and 0.476 after 30 s. Long tasks of 52, 142, 52 and 55 ms.
- Load filmstrip (`pw/cls-film.js`, element rects per animation frame):
  - The ScoreHero skeleton is 206 px tall at 93 ms, 288 px at 151 ms once data arrives, and 319 px at 165 ms once the scorecard fills the crease box. Everything below it moves down 113 px.
  - PredictionCard grows from 118 to 170 px and pushes the chat card down.
  - InningsSummaries appears from nothing (350 px).
- At load, `GET /api/matches/demo` is requested 3–4 times: by `useMatch`, by the store snapshot, and again after the `hello` invalidation.

**WebSocket connections across routes** (`pw/ws-nav.js`, run before and again after the backend restart). Sockets were counted with `page.on('websocket')` and with a WebSocket subclass injected into the page that tracks how many are open at once.
- `/match/demo` → `/predict` → `/ask` → `/leaderboard`: 1 socket, at most 1 open.
- `/login`: the socket closes (0 open).
- Back to the match: a new socket opens with `since=<lastSeq>`.
- Rapid client-side toggling between `/login` and the match: still at most 1 open.
- **Slow snapshot (800 ms artificial delay on `/api/matches/demo`) with match → login → match → login → match inside the window** (`pw/ws-race.js`): **2 sockets open at once**. After leaving to `/login`, **1 socket stays open** with no match route mounted. Reproduced twice.

**Requests and renders per ball, over 30 s of live play** (`pw/per-ball*.js`)
- Method: network counted with `page.on('request')`. React work counted with a fake `__REACT_DEVTOOLS_GLOBAL_HOOK__` whose `onCommitFiberRoot` walks the committed tree DevTools-style: it counts function, class, forwardRef and memo fibers with the PerformedWork flag and skips subtrees where `child === alternate.child`. DOM changes counted with a MutationObserver on `document`. React Profiler was not used.

| Route (12 balls in 30 s) | API req/ball | Requests in 30 s | React commits | Component renders per ball | Max in one commit | DOM mutation records per ball |
|---|---|---|---|---|---|---|
| `/match/demo`, anonymous, feed tab | 1.00 | 12× scorecard | 55 | **268** | 127 | 24 |
| `/match/demo`, anonymous, scorecard tab | 1.00 | 12× scorecard | 49 | 62 | 23 | 25 |
| `/match/demo/predict`, signed in | 1.17 | 12× scorecard, 2× predictions/me | 51 | 64 | 24 | 14 |
| `/match/demo/leaderboard`, signed in | 1.17 | 12× scorecard, 2× predictions/me | 52 | 75 | 28 | 14 |
| `/match/demo`, signed in as fan@krikbuzz.live (after restart) | 1.17 | 12× scorecard, 2× predictions/me | 48 | **251** | 127 | 25 |

- Outage test (`pw/outage.js`, `context.setOffline` for 25 s): status changed to "Offline" and then back to "Live". After reconnect, 13 balls were replayed; that started **15 scorecard requests within 4 s, 12 of them aborted** (`net::ERR_ABORTED`).

**Memory, 2 minutes of live balls** (`pw/memory.js`; CDP `HeapProfiler.collectGarbage`, then `Runtime.getHeapUsage` and `Memory.getDOMCounters` every 20 s)
- JS heap after GC: 3.21 → 3.40 → 3.48 → 3.52 → 3.55 → 3.59 → 3.63 MB over 48 balls (about 9 KB per ball). This is the store's ball array filling toward its 360 cap (180 snapshot + 48).
- DOM nodes stayed between 1292 and 1322. JS listeners stayed at 178. Feed rows stayed at 48.
- No leak was seen; growth is bounded by `MAX_BALLS = 360` and the 200-message chat cap.

**Store edge cases in unit tests** (`unit/store-edge.test.ts`, run with `npx vitest run --config …/unit/vitest.config.ts` against the real `src/stores/live-match.ts`)
- Test A, stale reconnect timer: fails. After the second server drop, 0 new sockets are created and the status stays `live`.
- Test B, release then acquire during the snapshot: fails. 2 sockets are open.

## Checks passed

- TypeScript strict passes cleanly. 7 unit tests pass. No `any`, no `@ts-ignore`, no `dangerouslySetInnerHTML`. User text (chat, ask, names) is rendered as plain React text.
- One socket per match while moving between match sub-routes. It is shared through a ref-counted store, closed when leaving match routes, and reopened with `since=lastSeq`.
- The store follows the documented procedure: duplicates are dropped by seq; a gap closes the socket and reconnects with `since=lastSeq` (unit tested); backoff is 0.5–15 s with jitter; a ping is sent every 20 s and a 45 s silence triggers a reconnect; browser `offline`/`online` events are handled. All of this was checked in the browser with `setOffline`.
- The score on screen comes from the newest ball's snapshot, so the server stays authoritative. A scorecard from another game is ignored (`card.data?.cycle === cycle`). Overlapping scorecard refetches are cancelled, not raced, so no out-of-order overwrite was seen.
- List keys are stable everywhere that matters: `b.seq` for balls, the over key for groups, `m.id` for chat, `userId` for leaderboard rows, `p.id` for predictions.
- No memory or DOM growth over 2 minutes. No long tasks without throttling. Lighthouse accessibility and best practices are 100 on both presets.
- Accessibility patterns in code:
  - skip link and a focusable `main`
  - labelled inputs with `aria-invalid` and `aria-describedby`
  - focus moves to the first invalid field on submit
  - `SegmentedControl` is a proper radiogroup with roving tabindex and arrow keys
  - errors use `role=alert`, info and warnings use `role=status`
  - skeletons sit in a labelled `role=status` group
  - `LiveAnnouncer` announces only wickets, boundaries and the end of each over
  - icons are `aria-hidden`
  - global `prefers-reduced-motion` override
  - 44 px targets on primary controls
- Every data area has loading, empty and error states (feed, scorecard, chat, leaderboard, predictions, ask).
- Effects return cleanups everywhere: `useNow`, the chat composer interval, store subscriptions, the socket listener. The comment in `AskPanel` about the effect body not returning `scrollIntoView`'s promise is correct.
- Runtime dependencies all match imports: `@fontsource-variable/inter`, `@radix-ui/react-tabs`, `@tanstack/react-query`, `lucide-react`, `react`, `react-dom`, `react-router-dom`.

## Findings

Counts: **P0: 0, P1: 4, P2: 13, P3: 16.**

### P1

**1. A leftover reconnect timer stops the live feed for good while the badge still says "Live"**
- Where: `apps/web/src/stores/live-match.ts:84-92` (`stop()`), `:155` (`scheduleReconnect`).
- What happens: if a fan leaves the match routes while a reconnect is waiting (for example during an outage they open "Sign in"), then comes back, the next socket drop never reconnects. The status badge stays "Live", the 45 s silence watchdog is gone (its ping timer was cleared in `onclose`), and the feed freezes until a full reload.
- Root cause: `stop()` calls `clearTimeout(this.reconnectTimer)` but never sets `this.reconnectTimer = null`. `scheduleReconnect` then exits on `if (this.closed || this.reconnectTimer) return`. `onclose` also never sets the status, so the badge keeps the last value.
- Fix:
  - In `stop()`: set `this.reconnectTimer = null; this.pingTimer = null; this.attempts = 0`.
  - In `onclose`: call `this.set({ status: 'reconnecting' })` before scheduling, so a failed schedule can never leave the badge on "Live".
- Evidence:
  - Browser (`pw/ws-stale-timer.out`): drop → Reconnecting → leave and return → Live → drop again → **0 new sockets after 20 s, status "Live", newest ball label "2.2" → "2.2" 6 s later (feed frozen)**.
  - Unit test A in `unit/store-edge.test.ts` reproduces the same thing.
  - The code-review skill reported it independently.

**2. Two sockets for one match, and the old one leaks after the page is left**
- Where: `apps/web/src/stores/live-match.ts:76-82` (`start`), `:108-118` (`connect`), `:175-178` (`handleOnline`).
- What happens: `start()` awaits `loadSnapshot()` and then calls `connect()` with no check that this start is still the current one. Acquire → release → acquire while the snapshot is in flight creates two sockets. This happens on a quick away-and-back on a slow network, in StrictMode in dev, or when an `online` event arrives during backoff. `this.ws` is overwritten, so socket A's `onclose` exits early (`this.ws !== ws`) and A is never closed. A keeps calling `handle()`, so every event reaches the listeners twice (doubled invalidations), and its ping interval leaks.
- Root cause: no start generation or abort guard, and `connect()` does not close or check an existing `this.ws`.
- Fix:
  - Keep a `startId` counter. In `start()`, after the `await`, return if `id !== this.startId || this.closed`.
  - In `connect()`, if `this.ws` is set, close it first or return.
  - In `handleOnline`, clear any pending `reconnectTimer` before connecting.
- Evidence:
  - Browser (`pw/ws-race.out`, reproduced before and after the backend restart): `{"open":2,"made":3}` back on the match, then `{"open":1}` on `/login` with no match route mounted.
  - Unit test B reproduces it.
  - The code-review skill reported it as well.

**3. Large layout shift when the match centre loads (desktop CLS 0.78–0.86, mobile 0.25)**
- Where:
  - `apps/web/src/features/scoreboard/ScoreHero.tsx:36-54` (skeleton) and `:142-144` (Crease filled from the scorecard query)
  - `apps/web/src/features/predictions/PredictionCard.tsx:69-70` (one 44 px skeleton for a card that ends up 170 px tall)
  - `apps/web/src/features/summaries/InningsSummaries.tsx:9` (returns `null`, then inserts a 350 px card)
- What happens: the hero skeleton is 206 px tall and the final hero is 319 px, because the crease box (batters, bowler, this over) only fills once `/scorecard` returns. The whole page below moves down 113 px. The sidebar shifts in the same way. Lighthouse puts desktop perf at 75 largely because of CLS 0.862.
- Root cause: skeletons do not have the final size of what replaces them, and late-arriving cards are inserted into the flow. This breaks the skill's rule "reserve the space before the content arrives".
- Fix:
  - Make the ScoreHero skeleton the same shape as the final hero, including the crease box (fixed rows for 2 batters, 1 bowler and the over chips), or give the crease a `min-block-size`.
  - Give PredictionCard a skeleton of its final height.
  - Render InningsSummaries below the fold, or reserve its space once the query resolves.
- Evidence: Lighthouse layout-shift culprits listed in Measurements; `pw/vitals.out` (0.1943 and 0.5448 shifts at 210 ms and 261 ms); `pw/cls-film.out` (hero 206 → 288 → 319 px).

**4. API and socket addresses are relative, so a static deploy elsewhere (the planned Vercel setup) cannot reach the backend**
- Where: `apps/web/src/lib/api.ts:32` (`fetch(\`/api${path}\`)`), `apps/web/src/stores/live-match.ts:117` (`${location.host}/ws`).
- What happens: same-origin works today because the Express server serves the SPA. A static Vercel deploy of `apps/web` would send `/api/*` to Vercel and get 404s, and the socket to `wss://<app>.vercel.app/ws`, which Vercel cannot proxy as a long-lived WebSocket. The UI would sit on "Couldn't load the match" and "Reconnecting".
- Root cause: no configurable API or WS base URL.
- Fix:
  - Add `VITE_API_URL` and `VITE_WS_URL` (defaulting to same-origin) and use them in `api()` and `connect()`.
  - Host the API and WebSocket server on a platform that supports long-lived sockets, and allow the Vercel origin in CORS, the CSP `connect-src` and the WS origin check.
  - Alternatively, keep same-origin deploys.
- Evidence: code (also raised by the code-review skill). Rated P1 only for the planned deploy; this is not a defect in the current same-origin setup.

### P2

**5. What happens during an outage, other than balls, is never recovered: chat, commentary, predictions, summaries**
- Where: `apps/web/src/hooks/useLiveMatch.ts:42-45` (`hello` invalidates only `match`), `apps/web/src/hooks/queries.ts:55-60` (chat `staleTime: Infinity`), `apps/web/src/stores/live-match.ts:116` (replay is `since=lastSeq`, so a ball whose commentary was pending is not replayed).
- Root cause: only balls are replayed. Socket-only updates are not reconciled after a reconnect.
- Fix:
  - On a `hello` that follows a reconnect, invalidate `chat`, `myPredictions`, `leaderboard`, `summaries` and `scorecard`.
  - Refetch balls whose `commentaryStatus === 'pending'` (`GET /balls?since=<oldest pending - 1>`), or ask the server to include commentary updates in the replay.
- Evidence:
  - `pw/outage.out`: a chat message posted (201) by another client during a 25 s outage was **still not visible 24 s after reconnect**.
  - `pw/commentary-gap.out`: went offline right after seq 679 (commentary pending). 15 s after reconnect the server had `ready ai "Yash Patil bowls a dot ball to Tejas Solanki."`, but the client row still showed **"Commentary on its way"**.

**6. The scorecard is refetched on every ball, on every match route**
- Where: `apps/web/src/hooks/useLiveMatch.ts:21-22`. It is observed by `ScoreHero.tsx:32`, which is mounted on every match route, including `/predict` and `/ask` where the crease is hidden on mobile.
- Root cause: `invalidateQueries` on every `ball` message.
- Impact: 1 request per ball per viewer, about 0.4 requests per second per fan, which multiplies across the fan base. A reconnect replay of N balls fires N requests and cancels N−1 of them.
- Fix:
  - Push scorecard deltas over the socket, or derive the crease (batters, bowler, over) from the ball stream.
  - Otherwise, throttle invalidation (for example once per over or every 10 s), and skip it while the replay is running (between `hello` with `replayFrom` and `replay_complete`).
- Evidence: 12 of 12 scorecard GETs in 30 s on every route measured; 15 requests and 12 aborted for a 13-ball replay (`pw/per-ball*.out`, `pw/outage.out`).

**7. Each ball re-renders about 250–270 components on the match centre while changing about 24 DOM nodes**
- Where:
  - `apps/web/src/features/commentary/BallFeed.tsx:47-48,102` (every `BallRow` and `BallChip` re-renders and is not memoised)
  - `apps/web/src/stores/live-match.ts:62-65` (every `set()` notifies every subscriber)
  - `apps/web/src/hooks/useLiveMatch.ts:8-11` (subscribers take the whole `LiveState`, so `ConnectionStatus` re-renders on every ball and `ScoreHero` on every commentary line)
- Root cause: no selector-based subscription and no memo boundary on rows. Each ball causes about 4 commits: the ball, the scorecard response, the commentary line, and the `useNow` tick.
- Fix:
  - Wrap `BallRow` in `memo` and pass `fresh` as a boolean (already the case). Rows keep stable `ball` references, so only the new row and the previously fresh row re-render.
  - Add a selector hook, `useLiveMatchSelector(id, s => s.status)`, using `useSyncExternalStoreWithSelector` or a small equality check.
  - Optionally cap the feed's DOM with `content-visibility: auto` on over groups.
- Evidence: 268 renders per ball on the feed tab against 62 on the scorecard tab (Measurements table). Mutation records per ball are about 24. Measured with the fake DevTools commit hook described above, not React Profiler.

**8. Replayed balls are treated as live: one render per ball, plus flashes and screen-reader announcements of old events**
- Where: `apps/web/src/stores/live-match.ts:196` (`freshSeq: ball.seq` and one `set()` per replayed ball), `apps/web/src/features/scoreboard/LiveAnnouncer.tsx`.
- Root cause: no distinction between replay and live.
- Fix: between `hello.replayFrom != null` and `replay_complete`, buffer the balls, apply them in a single `set()`, and do not set `freshSeq`.
- Evidence: code-verified. A 13-ball replay produced 13 separate scorecard invalidations (finding 6). Raised by the code-review skill.

**9. A failed first snapshot is never retried, so the feed can stay on its skeleton**
- Where: `apps/web/src/stores/live-match.ts:103-105` and `:122`.
- Root cause: the `catch` block sets `error`, then `ws.onopen` clears `error` while `loaded` stays false. The socket also connects without `since` (line 116), so no history arrives. `BallFeed` shows its skeleton while `!loaded && !error`, and the alert copy promises "It will retry automatically", which never happens.
- Fix: retry `loadSnapshot` with backoff (or on every `hello` while `!loaded`), and do not clear `error` until a snapshot succeeds.
- Evidence: code-verified, from the code-review skill. Not reproduced in the browser.

**10. Coming back after a long time shows a silent hole in the ball-by-ball feed**
- Where: `apps/web/src/stores/live-match.ts:101` and `:219-224` (`mergeBalls`).
- Root cause: the registry keeps the old `LiveMatch` (and its balls) after `stop()`. On return, the new 180-ball snapshot is merged with the old balls even when the two ranges do not touch, so the feed jumps from over N to over N+50 with no marker. The stale balls are also shown before the snapshot arrives.
- Fix: in `loadSnapshot`, drop the kept balls when `snapshot[0].seq > kept.at(-1).seq + 1`. Clear `balls` in `stop()`, or mark them stale.
- Evidence: code-verified, from the code-review skill.

**11. Chat measures layout in a scroll handler and sets state on every scroll event**
- Where: `apps/web/src/features/chat/ChatPanel.tsx:40-46`.
- Root cause: reads `scrollHeight`, `scrollTop` and `clientHeight` and calls `setAtBottom` per event. The frontend-ui-engineering skill rates this P1 ("a scroll listener that measures"). I rated it P2 under the brief's definitions because the list is small.
- Fix: put an `IntersectionObserver` on a sentinel `<li>` at the end of the list and use `atBottom = entry.isIntersecting`.
- Evidence: code.

**12. Once chat holds 200 messages, it stops auto-scrolling and stops counting unseen messages**
- Where: `apps/web/src/features/chat/ChatPanel.tsx:29-38`, `apps/web/src/hooks/useLiveMatch.ts:25-27` (`.slice(-200)`).
- Root cause: `added = messages.length - prevCount`, which stays 0 once the cache is capped.
- Fix: track the id of the newest message, not the array length.
- Evidence: code-verified, from the code-review skill.

**13. Pressing Enter to confirm an IME candidate sends a half-typed chat message**
- Where: `apps/web/src/features/chat/ChatPanel.tsx:171-176`.
- Root cause: no `e.nativeEvent.isComposing` check. This matters for Hindi and other transliteration input, which is likely for this audience.
- Fix: `if (e.nativeEvent.isComposing || e.keyCode === 229) return;`
- Evidence: code-verified, from the code-review skill.

**14. Assets and API responses are served uncompressed, and everything ships in one 446 KB bundle**
- Where: server static and API middleware (backend); `apps/web/src/main.tsx` (every route imported eagerly; only DesignSystem is lazy); `apps/web/vite.config.ts` (`sourcemap: true`).
- Impact: mobile Lighthouse perf 55, FCP 3.5 s, LCP 4.8 s, `uses-text-compression` est. 426 KiB, `unused-javascript` est. 216 KiB. The 180-ball snapshot is about 102 KB.
- Root cause: no gzip or brotli on Express; no route-level code splitting.
- Fix:
  - Enable `compression` (or precompressed brotli via `vite-plugin-compression` plus static serving).
  - `lazy()` the AuthPage, Ask, Leaderboard and Chat views.
  - Trim the snapshot (`limit=60`, page older balls on demand).
  - Set `build.sourcemap: 'hidden'`.
- Evidence: curl headers and the Lighthouse runs in Measurements.

**15. The prediction countdown is a polite live region that updates on every ball**
- Where: `apps/web/src/features/predictions/PredictionCard.tsx:101-103`.
- Root cause: `aria-live="polite"` on "Locks in about Ns…", which changes every 2.5 s. This undoes `LiveAnnouncer`'s policy of announcing only important events.
- Fix: remove `aria-live` there and announce only when the window opens or locks.
- Evidence: code.

**16. Route render errors bypass the app's error boundary**
- Where: `apps/web/src/main.tsx:20-49` (no `errorElement`), `apps/web/src/app/ErrorBoundary.tsx`.
- Root cause: React Router data routers catch render errors in route elements with their own default error element ("Unexpected Application Error!"). The custom boundary only covers errors outside the router. A single bad ball payload in one card takes down the whole page, including the scoreboard.
- Fix:
  - Add `errorElement` on the root and match routes.
  - Wrap each feature card (feed, scorecard, chat, ask, predictions) in a small boundary with a retry, so one card failing does not blank the match centre.
- Evidence: code.

**17. The feed inserts new rows above the reading position and is not virtualised**
- Where: `apps/web/src/features/commentary/BallFeed.tsx:80-106`.
- Root cause: newest-first prepend with no anchoring. On mobile, every ball shifts the visible feed (CLS entries of 0.002–0.13 per ball, `pw/vitals.out`). There is no virtualisation or `content-visibility` for up to 360 rows.
- Fix: add `overflow-anchor` with an anchor node, or, when the reader has scrolled into the feed, show a "N new balls" pill instead of inserting. Add `content-visibility: auto; contain-intrinsic-size` on over groups.
- Evidence: PerformanceObserver shifts with `LI.grid…` sources during play.

### P3

18. **Partial over shows a wrong total.** `apps/web/src/features/commentary/BallFeed.tsx:38,47`: when the slice cuts through an over, the oldest group is still marked `complete` and sums only the balls that survived ("Over 12 · 3 runs" when the over went for 13). Fix: hide the total when the group lacks its first delivery (`deliveryInOver !== 1`), or slice on over boundaries. (Code-verified, from code-review.)

19. **Leaderboard key does not include the user.** `apps/web/src/hooks/queries.ts:38`: the key is `'auth' | 'anon'`, so after switching accounts within 30 s the previous user's "You" row is shown. Fix: key on `token` or the user id.

20. **Server seq going backwards freezes the feed.** `apps/web/src/stores/live-match.ts:190` together with the ignored `hello.serverSeq`: if the server's seq goes backwards (DB reset), every ball is dropped as a duplicate. Fix: on `hello` with `serverSeq < lastSeq`, reset and re-snapshot. (Code-review, not reproduced.)

21. **Possible endless reconnect loop on an unfillable gap.** `apps/web/src/stores/live-match.ts:191`: a gap the server cannot fill (pruned balls, no `replay_truncated`) would reconnect forever. `replay_complete` is ignored. (Code-review, server behaviour not verified.)

22. **The hero's "LIVE" chip is hardcoded.** (The header `ConnectionStatus` badge is correct.) `apps/web/src/features/scoreboard/ScoreHero.tsx:83-85`: it shows "LIVE" even while Offline or Reconnecting. Fix: drive it from `status`, or label it as match status.

23. **PredictionCard is mounted while hidden on mobile.** `apps/web/src/routes/views.tsx:51-53`: in the hidden `lg:block` aside it still fetches `predictions/me` and re-renders on every ball on mobile. Fix: render the aside only at `lg` (container or media query hook at page level), or lazy-mount it.

24. **Duplicate match-summary fetches at load.** `GET /api/matches/demo` runs 3–4 times (`useMatch`, `loadSnapshot`, then the `hello` invalidation). Fix: have the store read through `queryClient.fetchQuery(keys.match(id))`, and skip the `hello` invalidation on the first connect.

25. **Hook hygiene.**
    - `PredictionCard.tsx:28` names a local `window`, shadowing the global.
    - `:53-55` resets the mutation in an effect with `eslint-disable` (move it to a `key={windowKey}` on the form).
    - `ChatPanel.tsx:125-135` depends on the `useMutation` result object, which is a new object each render, so the interval is torn down and recreated every 250 ms tick (depend on `send.reset`).
    - `ScorecardView.tsx:21-23` syncs state in an effect on every refetch (derive in render).
    - `live-match.ts:139` mutates the published state object (`this.state.lastEventAt = …`); keep it in a private field.

26. **Names on generic `<span>`s.** `BallChip.tsx:18-19`, the on-strike `*` in `ScoreHero.tsx:173` and `ScorecardView.tsx:96`, and the bowler figures in `ScoreHero.tsx:193` put `aria-label` on generic spans, where ARIA 1.2 prohibits naming. Screen readers may read "W" or "*" instead. axe via Lighthouse did not flag it. Fix: add visually hidden text, or `role="img"`.

27. **Animation details.** `BallFeed.tsx:126-127`: `animate-enter` and `animate-flash` both set `animation`, so a boundary or wicket row gets only one of them. The flash animates `background-color` (not transform or opacity). Fix: combine them into one keyframe set, or flash a pseudo-element's opacity.

28. **Tokens.**
    - Raw palette colour `text-white` in Button, ErrorBoundary, AppShell, ChatPanel and ScoreHero.
    - Arbitrary sizes: `text-[0.9375rem]` (×8), `text-[2.25rem]`, `text-[1.0625rem]`.
    - Hex stroke `#F6F5F1` in `Wordmark.tsx:9`.
    - No dark theme, although the skill requires every surface to read in light and dark.
    - Fix: add `--color-on-ink` and `--text-body` tokens, and a dark token set.

29. **i18n.** All strings are hardcoded. Plurals use `=== 1` (`cricket.ts:18-21`, `BallFeed.tsx:94`, `ChatPanel.tsx:83`). `toLocaleTimeString([], …)` has no explicit locale. This is acceptable for an English-only competition build. Fix: use `Intl.PluralRules` and an explicit locale.

30. **Dead code and dependencies.**
    - `components/ui/VisuallyHidden.tsx` is never imported.
    - Dev dependencies `@testing-library/react` and `@testing-library/user-event` are never imported (only `jest-dom` is used).
    - `@krikbuzz/shared` is a devDependency but is imported at runtime (`BUCKETS`, `requiredRunRate`); it works only because Vite bundles it.
    - `docs/FRONTEND_INTEGRATION.md:81` refers to `apps/web/src/hooks/useMatchSocket.ts`, which does not exist.
    - `@radix-ui/react-tabs` brings about 21 KB of Radix for a two-tab switch that could be a `SegmentedControl`.

31. **Duplicate React keys possible.** `InningsSummaries.tsx:26` keys highlights by their text. Fix: use the index combined with the text.

32. **Source maps are served publicly.** `vite.config.ts:16` (`sourcemap: true`); the `.map` returns 200. Fix: use `'hidden'` or don't deploy the maps.

33. **`/robots.txt` returns the SPA's index.html** (Lighthouse SEO 91, "16 errors"). Fix: add `public/robots.txt`.

34. **Design quality (frontend-design skill).** The UI is clean and consistent, but it leans on several generic tells:
    - a warm off-white canvas (`#f6f5f1`) with every section in an identical rounded card with the same soft shadow (the "SaaS card kit");
    - tracked ALL-CAPS micro-labels on nearly every block ("AT THE CREASE", "RUN RATE", "TRY ASKING", "FALL OF WICKETS");
    - middle-dot meta strings everywhere ("Game 2 · 1st innings", "Inn 1 · Over 5");
    - the two-tone "first word strong, rest muted" heading on every card ("Fan *chat*", "Ask *the match*").

    Nothing is broken. Fix: let the score and over strip carry the identity (one bold element), vary card hierarchy (the feed does not need the same chrome as the sidebar), and drop most uppercase labels in favour of sentence-case headings.

### Not verified / limitations

- Not walked in WebKit or Firefox.
- No real screen-reader pass; accessibility findings are from code plus Lighthouse/axe.
- No React Profiler; renders were counted with the commit-hook method described above.
- The memory check ran 2 minutes, as agreed, not 3.
- Findings 9, 10, 12, 13 and 18–21 come from code reading (several raised by the code-review skill) and were not reproduced at runtime.
