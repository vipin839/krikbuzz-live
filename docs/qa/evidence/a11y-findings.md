> Raw reviewer report (audit agent, read-only). Paths under /tmp/... refer to screenshots and scripts kept in the session scratchpad, not in this repo. Fix status: see the matching docs/*_AUDIT / *_REPORT / *_REVIEW file.

# Krikbuzz Live — accessibility & responsive audit (WCAG 2.2 AA)

Audit only: nothing in `/home/user/krikbuzz-live` was edited, the server was not restarted. App under test: http://localhost:8080 (Vite build served by the API, Chromium 158 via Playwright 1.63, axe-core via @axe-core/playwright). Date: 2026-12-21.
Side effects on the local app's data: one chat message ("Keyboard test line one / line two") was posted to match `demo` by the demo fan; two Ask questions; one rejected login. Nothing else was written.

Scripts and raw outputs: `/tmp/claude-0/s/044556068005/scratchpad/qa/a11y/` (`axe.js`, `responsive.js`, `measure.js`, `manual.js`, `live.js`, `motion_targets.js`, `contrast.js`; JSON in `out/`, screenshots in `out/shots/`).

## Skills

| Skill | Available | Loaded | Instructions applied | Limitations |
|---|---|---|---|---|
| `ui-consistency:accessibility` | yes | yes (+ its `contrast.md`, opened when the contrast part sent me there) | Seven subjects reported separately (contrast, focus, keyboard reach/order, field↔label, text alternatives, target size, structure). Order of every check: (1) family first — focus indicator is set once, globally, in `styles/index.css:21-25` (`:focus-visible` 2 px accent outline, 1 file); inputs replace it with border+ring in 3 files (`TextField.tsx`, `ChatPanel.tsx`, `AskPanel.tsx`); fields: the shared `TextField` is used by 2 pages (`AuthPage`, `DesignSystem`), chat and ask write their own input with an `sr-only` label; target sizes: Button sm 36 / md 44 px, Chip 24 px, tabs 48 px, bottom tabs 56 px. (2) Project's own rule: `docs/UI_REFERENCE_ANALYSIS.md` §5 claims AA contrast ("all ≥ 4.5:1"), recorded as the project's threshold for contrast. (3) Everywhere else WCAG 2.2 AA, named by the owner as the standard used. Contrast computed as pairs with the WCAG relative-luminance formula, semi-transparent surfaces composited. Only one colour scheme exists (0 `dark:` / `prefers-color-scheme` rules), so one scheme was checked. | The skill says "read with your own tools; no script". The task required scripted browser measurement, so runtime behaviour (focus, live regions, overflow) was measured with Playwright and judged by me; source reading was done with grep/cat. Screen-reader output was not heard with a real AT; it is inferred from the Chromium accessibility tree / Playwright aria snapshot. |
| `ui-ux-behaves:ui-ux-passive` | yes | yes | Applied its Accessibility rules to the score announcer, connection status, chat, Ask answers and prediction countdown: polite for status ✓, assertive only for errors ✓ (`Alert` danger = role=alert), messages never take focus ✓, region exists before the text (Ask: partly ✗, F18), not over-chatty (countdown ✗, F10), loading announced (`SkeletonGroup` role=status, but no `aria-busy` and the Ask one has no text, F18), reduced motion ✓; plus `status.offline` / `status.stale` (F19). | Its responsive toast rule was not applicable (the app has no toasts). |

Cost: 31 project files opened (all of `apps/web/src`, `index.html`, `package.json`, `docs/UI_REFERENCE_ANALYSIS.md`, `.env` key names, `apps/api/src/server.ts`/`env.ts` lines), ~25 searches.

## Automated results (axe-core 4.x, tags wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa)

32 scans = 8 routes × {390×844, 1440×900} × {logged out, logged in}. Each page was loaded, skeletons waited out, then 2.5 s of live play before scanning.

| Route | 390×844 out | 390×844 in | 1440×900 out | 1440×900 in |
|---|---|---|---|---|
| /match/demo | 0 rules / 0 nodes; incomplete: aria-prohibited-attr×52 | 0 rules / 0 nodes; incomplete: aria-prohibited-attr×53 | 1 rules / 3 nodes (color-contrast); incomplete: aria-prohibited-attr×55 | 1 rules / 3 nodes (color-contrast); incomplete: aria-prohibited-attr×51 |
| /match/demo/predict | 0 rules / 0 nodes; incomplete: color-contrast×5 | 1 rules / 3 nodes (color-contrast); incomplete: color-contrast×5 | 0 rules / 0 nodes; incomplete: aria-prohibited-attr×3 | 1 rules / 3 nodes (color-contrast); incomplete: aria-prohibited-attr×4 |
| /match/demo/leaderboard | 0 rules / 0 nodes; incomplete: color-contrast×5 | 1 rules / 3 nodes (color-contrast); incomplete: color-contrast×5 | 0 rules / 0 nodes; incomplete: aria-prohibited-attr×4 | 1 rules / 3 nodes (color-contrast); incomplete: aria-prohibited-attr×6 |
| /match/demo/chat | 0 rules / 0 nodes; incomplete: color-contrast×5 | 0 rules / 0 nodes; incomplete: color-contrast×5 | 0 rules / 0 nodes; incomplete: aria-prohibited-attr×5 | 0 rules / 0 nodes; incomplete: aria-prohibited-attr×7 |
| /match/demo/ask | 0 rules / 0 nodes; incomplete: color-contrast×5 | 0 rules / 0 nodes; incomplete: color-contrast×5 | 0 rules / 0 nodes; incomplete: aria-prohibited-attr×6 | 0 rules / 0 nodes; incomplete: aria-prohibited-attr×8 |
| /login | 0 rules / 0 nodes; incomplete: 0 | 0 rules / 0 nodes; incomplete: 0 | 0 rules / 0 nodes; incomplete: 0 | 0 rules / 0 nodes; incomplete: 0 |
| /signup | 0 rules / 0 nodes; incomplete: 0 | 0 rules / 0 nodes; incomplete: 0 | 0 rules / 0 nodes; incomplete: 0 | 0 rules / 0 nodes; incomplete: 0 |
| /design-system | 1 rules / 2 nodes (color-contrast); incomplete: aria-prohibited-attr×8 | 1 rules / 2 nodes (color-contrast); incomplete: aria-prohibited-attr×8 | 1 rules / 2 nodes (color-contrast); incomplete: aria-prohibited-attr×8 | 1 rules / 2 nodes (color-contrast); incomplete: aria-prohibited-attr×8 |

**Violation nodes (deduplicated):**

| Route / viewport / auth | Rule | Selector | Measured |
|---|---|---|---|
| /design-system 390x844 out | color-contrast (serious) | `#_r_0_-0-5 > .font-normal.text-muted.text-2xs` | Element has insufficient color contrast of 4.34 (foreground color: #6a716d, background color: #f0efea, font size: 9.0pt (12px), font weight: normal). Expected contrast ra |
| /design-system 390x844 out | color-contrast (serious) | `#_r_0_-11\+ > .font-normal.text-muted.text-2xs` | Element has insufficient color contrast of 4.34 (foreground color: #6a716d, background color: #f0efea, font size: 9.0pt (12px), font weight: normal). Expected contrast ra |
| /match/demo 1440x900 out | color-contrast (serious) | `.animate-enter.grid-cols-\[2\.75rem_auto_minmax\(0\,1fr\)\].py-2\.5 > .pt-1\.5.tnum.font-medium` | Element has insufficient color contrast of 3.66 (foreground color: #818783, background color: #ffffff, font size: 10.5pt (14px), font weight: normal). Expected contrast r |
| /match/demo 1440x900 out | color-contrast (serious) | `.animate-enter.grid-cols-\[2\.75rem_auto_minmax\(0\,1fr\)\].py-2\.5 > .bg-warning-soft[title="1 leg bye"][aria-label="1 leg bye"]` | Element has insufficient color contrast of 3.88 (foreground color: #9c7330, background color: #fcf3e1, font size: 10.5pt (14px), font weight: normal). Expected contrast r |
| /match/demo 1440x900 out | color-contrast (serious) | `.animate-enter.grid-cols-\[2\.75rem_auto_minmax\(0\,1fr\)\].py-2\.5 > .pt-1.min-w-0 > p:nth-child(1)` | Element has insufficient color contrast of 3.66 (foreground color: #818783, background color: #ffffff, font size: 9.0pt (12px), font weight: normal). Expected contrast ra |
| /match/demo/predict 390x844 in | color-contrast (serious) | `#_r_0_-0-5 > .font-normal.text-2xs.text-muted` | Element has insufficient color contrast of 4.34 (foreground color: #6a716d, background color: #f0efea, font size: 9.0pt (12px), font weight: normal). Expected contrast ra |
| /match/demo/predict 390x844 in | color-contrast (serious) | `#_r_0_-6-10 > .font-normal.text-2xs.text-muted` | Element has insufficient color contrast of 4.34 (foreground color: #6a716d, background color: #f0efea, font size: 9.0pt (12px), font weight: normal). Expected contrast ra |
| /match/demo/predict 390x844 in | color-contrast (serious) | `#_r_0_-11\+ > .font-normal.text-2xs.text-muted` | Element has insufficient color contrast of 4.34 (foreground color: #6a716d, background color: #f0efea, font size: 9.0pt (12px), font weight: normal). Expected contrast ra |

Notes on the automated results:
- **Real violation:** `color-contrast` #6a716d on #f0efea = **4.34:1** (axe) / 4.35:1 (my computation) — the `SegmentedControl` hint text ("quiet over", "steady", "big over"). Appears wherever the prediction form is rendered (predict route, leaderboard rail, Live rail at ≥ lg, design system). → F4.
- **Artefact, not a finding:** the 3 `color-contrast` nodes on `/match/demo` 1440 **logged out** (#818783 on white 3.66:1, #9c7330 on #fcf3e1 3.88:1) are the newest ball row captured mid-way through its 280 ms `animate-enter` fade (colours are blended with the background). A re-scan with `reducedMotion: 'reduce'` (3 runs) reported no `color-contrast` violation. (The 3 nodes on `/match/demo` 1440 logged in are the real F4 hint pair in the rail.)
- **Re-scan under reduced motion** reported `scrollable-region-focusable` on the chat list `ol.max-h-[min(60dvh,32rem)]` once the chat had enough messages to scroll (19 messages, scrollHeight 1322 > clientHeight 512). → F17.
- **Incomplete `aria-prohibited-attr`** (51–55 nodes on Live): `aria-label` on generic `<span>`s (ball chips, on-strike asterisk, bowler figures). Verified by hand → F9.
- **Incomplete `color-contrast`** at 390 (5 nodes): bottom-tab links, axe could not resolve the translucent `bg-surface/95` + backdrop blur. Computed by hand: muted on surface/95 over canvas 5.00:1, accent 5.69:1 — pass.
- Error states (signup errors, Ask answers, chat) are not in the scanned DOM; they were checked by the manual scripts below.

### Contrast pairs (computed, WCAG formula) and the doc's claims (`docs/UI_REFERENCE_ANALYSIS.md` §5)

| Pair (foreground on surface) | Measured | Doc claim | Verdict |
|---|---|---|---|
| ink #1b1f1d on surface #fff | 16.66 | 16.7 | ✓ |
| ink-2 #4a514d on surface | 8.15 | 8.2 | ✓ |
| muted #6a716d on surface | 5.01 | 5.0 | ✓ |
| muted on canvas #f6f5f1 | 4.59 | 4.6 | ✓ (margin 0.09) |
| **muted on subtle #f0efea** | **4.35** | not stated | **✗ < 4.5** (F4) |
| muted on subtle/70 over white (Crease labels) | 4.55 | – | ✓ (margin 0.05) |
| muted on subtle/60 over white (table header) | 4.59 | – | ✓ |
| accent #1e7457 on surface / canvas | 5.69 / 5.22 | 5.7 | ✓ |
| white on accent | 5.69 | 5.7 | ✓ |
| accent-strong on accent-soft (accent chip, live pill) | 6.93 | "accent 4.8" (that is accent on accent-soft = 4.84) | ✓ |
| danger / info / warning on their soft tint | 5.58 / 5.65 / 5.28 | 5.6 / 5.7 / 5.3 | ✓ |
| danger / warning / info on surface | 6.54 / 5.92 / 6.61 | 6.5 / 5.9 / 6.6 | ✓ |
| white on ink (primary button, own chat bubble) | 16.66 | – | ✓ |
| white on line-strong (disabled primary button) | 1.54 | – | exempt (disabled), recorded |
| NON-TEXT focus outline accent vs surface / canvas | 5.69 / 5.22 | – | ✓ ≥ 3 |
| **NON-TEXT input border line-strong #d3d0c6 vs surface / canvas** | **1.54 / 1.41** | – | **✗ < 3** (F6) |
| **NON-TEXT selected segment (surface) vs track (subtle)** | **1.15** | – | **✗ < 3** (F7) |
| **Active vs inactive bottom tab (accent vs muted)** | **1.14** between states | – | **colour-only state** (F8) |
| NON-TEXT card border line vs surface | 1.28 | – | not required (cards are not controls) |


## Manual-in-browser results (scripted with Playwright, judged by me)

**Keyboard traversal** (logged in, 390×844 and 1440×900, every route, Tab until focus leaves the document, then 3× Shift+Tab): no keyboard trap on any route; Shift+Tab reverses correctly; order follows reading order (skip link → wordmark → [primary nav ≥ md] → sign out → main content → [rail] → bottom tabs < md). Every stop had a visible indicator (2 px accent outline, or accent border + ring on inputs) **except the Radix tab panel** (`div[role=tabpanel]`, tabindex 0) on `/match/demo` at both widths → F3. Sample focus screenshots: `out/shots/focus-390-live-*.png`, `out/shots/focus-1440-live-*.png`, `focus-chat-textarea.png`, `focus-password-toggle.png`, `focus-radio-*.png`, `tabpanel-focus-no-indicator-390.png`.

| Check | Result |
|---|---|
| Skip link | First Tab stop at both widths, visible (fixed, ink pill, 107×23 at 8,8, outline 2 px accent); Enter → `location.hash=#content`, focus on `main#content`; next Tab lands on the first control in main ("Ball by ball" tab). ✓ |
| Radix tabs (Ball by ball / Scorecard) | Roving tabindex (0/−1) ✓; ArrowRight/ArrowLeft/Home/End move focus and select (automatic activation) ✓; selection kept across 10 s of live updates ✓. Panel focus has no indicator ✗ (F3). |
| Prediction bucket radiogroup | `role=radiogroup` "Runs in over 14", 3 radios 105×44; only one tab stop ✓; ArrowRight moves focus+check and wraps (11+ → 0-5) ✓; ArrowLeft ✓; Space on checked radio no change ✓; Tab leaves to "Lock in prediction" ✓. Help text `#predict-help` not associated (F23). |
| Chat Enter to send | Shift+Enter inserts newline (value "Keyboard test line one\nline two") ✓; Enter sends (list 2 → 3 items), field cleared, focus stays in textarea ✓. New messages are not announced (F17). |
| Password show/hide | Reachable by Tab, 44×44; Space toggles `type` password↔text, `aria-pressed` false↔true, label "Show password"↔"Hide password" (double state, F12); focus stays on the button ✓. |
| Login with wrong password (keyboard on submit button) | `role=alert` "Email or password is incorrect" ✓, but focus drops to `<body>` (F13). Enter from the password field keeps focus in the field ✓. |
| Signup invalid submit (empty, then "A" / "not-an-email" / "123") | Focus moves to first invalid field `#auth-name` ✓; every field `aria-invalid=true` ✓; `aria-describedby` includes `-error` with the message ✓ ("Enter at least 2 characters.", "Enter a valid email address.", "Use at least 8 characters."); typing clears that field's error ✓; labels via `<label for>` ✓; autocomplete nickname/email/new-password ✓ (1.3.5). But `aria-describedby` still points at the removed hint id (`MISSING(auth-name-hint)`, `MISSING(auth-password-hint)`) → F11. Error text danger #b3261e 12 px on white 6.54:1 ✓; field border turns danger (6.54:1) so invalid state is not colour-only (text present) ✓. Screenshot `out/shots/signup-invalid-390.png`. |
| Target size 2.5.8 at 390 | 7–20 interactive targets per route, logged in and out: smallest 28×28 (wordmark). Only sub-24 targets: inline links "Sign in" (45×17, chat), "Create an account" (123×17, login), "Sign in" (signup) — inline in a sentence, exempt, and they also pass the 24 px spacing test. ✓ |
| Reduced motion | Without preference: `animate-live` 2 s × infinite (2 nodes), `animate-enter` 280 ms. With `reducedMotion: 'reduce'`: live dot animation-iteration-count 1, all animation/transition durations 0.01 ms, `getAnimations()` only 0.01 ms `enter` ✓. JS `scrollTo({behavior:'smooth'})` is not covered (F21). |
| Reflow 320 (1.4.10) | 320×640 and 320×720, all routes, in and out: no horizontal page overflow, no element past the edge, tables scroll inside their card ✓. |
| Text spacing (1.4.12) | Override `line-height 1.5; letter-spacing .12em; word-spacing .16em; p margin-bottom 2em` at 320×640, 390×844, 1440×900: no clipped or spilled text on the 7 product routes ✓. `/design-system` at 320: page overflows 8 px (`code` "apps/web/src/styles/tokens.css" 310 px wide) → F22. |
| Zoom 200 % (640×450 CSS) | No overflow/clipping on any route ✓; focus obscured on predict ("0-5 quiet over" under the tab bar) ✗ (F2). |
| Zoom 400 % (320×225 CSS) | No overflow/clipping ✓; sticky header 57 px + tab bar 57 px = 114 of 225 px fixed (51 %), 111 px left for content (F20); focus obscured on ask ("What's the run rate?", "How many runs are needed?") ✗ (F2). Screenshot `out/shots/zoom400-320x225-ask-tab5.png`. |

**Headings / landmarks / title / language** (all routes, 390 and 1440, in and out): `lang="en"` ✓; exactly one `h1` per route ✓ (match name on match routes, "Welcome back" / "Join the stands" / "Design system"); landmarks: `header`, `nav "Primary"` (≥ md), `main`, `nav "Match sections"` (< md), named `section`s, `aside`s **inside main**; no `footer`. `document.title` is "Krikbuzz Live" on every route (F5). Heading outline on Live: `h1 match › h2 At the crease › h3 Over 13 › h3 Over 13 · in progress › h3 Over 12 …` — the feed's over headings sit under "At the crease" because the Ball-by-ball card has no heading (F16).

**Live regions — announcements counted over 30 s** (MutationObserver on every `aria-live` / `role=status|alert|log` region, deduplicated text changes):

| Page | Region | Announcements / 30 s | Samples |
|---|---|---|---|
| /match/demo 1440 logged in | `LiveAnnouncer` (sr-only, polite, atomic) | 3 | "End of over 1. Konkan Cyclones 5 for 1 after 1.0 overs." · "2.3: Four. …" |
| | **Prediction countdown** `span[aria-live=polite]` | **13** | "Locks in about 5s (when over 2 starts)", "…3s", "…0s", "…13s (when over 3 starts)" … every ball |
| /match/demo 390 logged out | `LiveAnnouncer` | 2 | "End of over 3…", "3.6: Wicket, Kabir Rao caught. …" |
| /match/demo/predict 390 logged in | countdown / announcer | **11** / 2 | as above |
| /match/demo/chat 390 logged in | announcer | 3 | chat list itself: 0 (no live region) |
| /match/demo/ask 390 logged in, 2 questions | announcer / Q&A `ol[aria-live=polite]` | 2 / 3 | Q&A region was created *with* the first question (0.7 s) and the first answer arrived 5 s later, so it was announced; "Finding the answer" status has no text content |
| /match/demo 1440, context set offline 12 s | `ConnectionStatus` role=status polite | 2 ("Offline", "Live") | on reconnect the announcer received 2 texts in the same tick ("9.4: Four…", "End of over 10…") — the first is overwritten |

Verdict: the score announcer is well-judged (2–3 per 30 s, only wickets, boundaries, over ends); the prediction countdown is over-chatty (F10).
## Responsive matrix

25 viewports × 8 routes × {logged in, logged out} = 400 page loads, each with layout measurement and a full Tab walk.

**Pass rate: 378/400 cells (94.5 %)** — logged in 189/200, logged out 189/200. Every FAIL is a single cause: *focusObscured* (a focused control entirely hidden behind the fixed bottom tab bar, WCAG 2.4.11). No cell had page-level horizontal overflow, an element past the right edge, clipped text or text spilling out of its box.

Pass criteria per cell: documentElement.scrollWidth − clientWidth = 0; no visible element whose right edge exceeds the viewport outside a scroll/clip container; no element with own text where scrollWidth > clientWidth and overflow hidden/clip without text-overflow: ellipsis (clipped) or with overflow visible (spill); after scrolling to the end, last main content ends above the bottom tab bar; while Tab-walking every stop, no focused element whose sampled 5×5 grid of points is 100 % covered by the sticky header / fixed tab bar with ≤ 2 % geometrically visible. Ellipsis truncation is recorded (trunc) but not a fail.

### Grid (in = logged in / out = logged out)

| Viewport | live | predict | leaderboard | chat | ask | login | signup | design-system |
|---|---|---|---|---|---|---|---|---|
| 320x640 | PASS | PASS | PASS | PASS | **F/F** | PASS | PASS | PASS |
| 320x720 | **F/F** | PASS | PASS | **F/F** | **F/F** | PASS | PASS | PASS |
| 360x740 | **F/F** | PASS | **P/F** | PASS | **F/F** | PASS | PASS | PASS |
| 360x800 | PASS | PASS | **F/P** | PASS | **F/F** | PASS | PASS | PASS |
| 375x812 | PASS | PASS | PASS | PASS | **F/F** | PASS | PASS | PASS |
| 390x844 | PASS | PASS | PASS | PASS | **F/F** | PASS | PASS | PASS |
| 393x873 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 414x896 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 430x932 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 640x360 | PASS | PASS | PASS | PASS | **F/F** | PASS | PASS | PASS |
| 667x375 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 844x390 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 932x430 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 600x800 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 768x1024 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 820x1180 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 1024x768 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 1280x720 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 1280x800 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 1366x768 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 1440x900 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 1536x864 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 1600x900 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 1920x1080 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| 2560x1440 | PASS | PASS | PASS | PASS | PASS | PASS | PASS | PASS |

P/F = in/out where they differ or either fails. Position-dependent: which control lands under the bar depends on live data (score card height changes between innings: chase adds Target/Required rate/To win rows), so a given cell can flip between runs; the root cause is constant.

### Measured numbers (logged in; logged-out result in last column)

| Viewport | Route | doc overflow px | elements past right edge | clipped text | text spill | ellipsis-truncated | focus stops | focus fully obscured | focus mostly obscured (0 sampled pts visible, >2 % geom.) | end-of-page overlap with tab bar px | header h | tab bar h | main width px | widest <p> px | Result in | Result out |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 320x640 | live | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 0 | 57 | 57 | 320 | 294 | PASS | PASS |
| 320x640 | predict | 0 | 0 | 0 | 0 | 3 | 9 | 0 | 0 | 0 | 57 | 57 | 320 | 294 | PASS | PASS |
| 320x640 | leaderboard | 0 | 0 | 0 | 0 | 3 | 9 | 0 | 0 | 0 | 57 | 57 | 320 | 294 | PASS | PASS |
| 320x640 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 57 | 57 | 320 | 270 | PASS | PASS |
| 320x640 | ask | 0 | 0 | 0 | 0 | 0 | 15 | 1: button "How many wickets have fallen" (604–640) | 1 | 0 | 57 | 57 | 320 | 262 | FAIL | FAIL: "How many wickets have fa" |
| 320x640 | login | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 57 | – | 320 | 246 | PASS | PASS |
| 320x640 | signup | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 57 | – | 320 | 246 | PASS | PASS |
| 320x640 | design-system | 0 | 0 | 0 | 0 | 1 | 14 | 0 | 0 | n/a | 57 | – | 320 | 296 | PASS | PASS |
| 320x720 | live | 0 | 0 | 0 | 0 | 0 | 11 | 1: button "Ball by ball" (671–719) | 0 | 0 | 57 | 57 | 320 | 294 | FAIL | FAIL: "Ball by ball" |
| 320x720 | predict | 0 | 0 | 0 | 0 | 3 | 9 | 0 | 0 | 0 | 57 | 57 | 320 | 294 | PASS | PASS |
| 320x720 | leaderboard | 0 | 0 | 0 | 0 | 3 | 9 | 0 | 0 | 0 | 57 | 57 | 320 | 294 | PASS | PASS |
| 320x720 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 1: textarea "Say something about the matc" (664–709) | 0 | 0 | 57 | 57 | 320 | 270 | FAIL | FAIL: "Sign in" |
| 320x720 | ask | 0 | 0 | 0 | 0 | 0 | 15 | 2: button "What's the run rate?" (666–702); button "What happened in the last ov" (684–720) | 0 | 0 | 57 | 57 | 320 | 262 | FAIL | FAIL: "What's the run rate?"; "What happened in the las" |
| 320x720 | login | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 57 | – | 320 | 246 | PASS | PASS |
| 320x720 | signup | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 57 | – | 320 | 246 | PASS | PASS |
| 320x720 | design-system | 0 | 0 | 0 | 0 | 1 | 14 | 0 | 0 | n/a | 57 | – | 320 | 296 | PASS | PASS |
| 360x740 | live | 0 | 0 | 0 | 0 | 0 | 11 | 1: button "Ball by ball" (683–731) | 0 | 0 | 57 | 57 | 360 | 334 | FAIL | FAIL: "Ball by ball" |
| 360x740 | predict | 0 | 0 | 0 | 0 | 3 | 9 | 0 | 0 | 0 | 57 | 57 | 360 | 334 | PASS | PASS |
| 360x740 | leaderboard | 0 | 0 | 0 | 0 | 3 | 9 | 0 | 0 | 0 | 57 | 57 | 360 | 334 | PASS | FAIL: "Sign in to predict" |
| 360x740 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 57 | 57 | 360 | 310 | PASS | PASS |
| 360x740 | ask | 0 | 0 | 0 | 0 | 0 | 15 | 1: button "Who's on strike?" (704–740) | 1 | 0 | 57 | 57 | 360 | 302 | FAIL | FAIL: "Who's on strike?" |
| 360x740 | login | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 57 | – | 360 | 286 | PASS | PASS |
| 360x740 | signup | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 57 | – | 360 | 286 | PASS | PASS |
| 360x740 | design-system | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 57 | – | 360 | 336 | PASS | PASS |
| 360x800 | live | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 0 | 57 | 57 | 360 | 334 | PASS | PASS |
| 360x800 | predict | 0 | 0 | 0 | 0 | 3 | 9 | 0 | 0 | 0 | 57 | 57 | 360 | 334 | PASS | PASS |
| 360x800 | leaderboard | 0 | 0 | 0 | 0 | 3 | 9 | 1: button "0-5 quiet over" (752–796) | 0 | 0 | 57 | 57 | 360 | 334 | FAIL | PASS |
| 360x800 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 57 | 57 | 360 | 310 | PASS | PASS |
| 360x800 | ask | 0 | 0 | 0 | 0 | 0 | 15 | 1: button "How many runs are needed?" (764–800) | 0 | 0 | 57 | 57 | 360 | 302 | FAIL | FAIL: "How many runs are needed" |
| 360x800 | login | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 57 | – | 360 | 286 | PASS | PASS |
| 360x800 | signup | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 57 | – | 360 | 286 | PASS | PASS |
| 360x800 | design-system | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 57 | – | 360 | 336 | PASS | PASS |
| 375x812 | live | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 0 | 57 | 57 | 375 | 317 | PASS | PASS |
| 375x812 | predict | 0 | 0 | 0 | 0 | 3 | 9 | 0 | 0 | 0 | 57 | 57 | 375 | 349 | PASS | PASS |
| 375x812 | leaderboard | 0 | 0 | 0 | 0 | 3 | 9 | 0 | 1 | 0 | 57 | 57 | 375 | 349 | PASS | PASS |
| 375x812 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 57 | 57 | 375 | 325 | PASS | PASS |
| 375x812 | ask | 0 | 0 | 0 | 0 | 0 | 15 | 1: button "How many runs are needed?" (770–806) | 0 | 0 | 57 | 57 | 375 | 317 | FAIL | FAIL: "How many runs are needed" |
| 375x812 | login | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 57 | – | 375 | 301 | PASS | PASS |
| 375x812 | signup | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 57 | – | 375 | 301 | PASS | PASS |
| 375x812 | design-system | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 57 | – | 375 | 351 | PASS | PASS |
| 390x844 | live | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 1 | 0 | 57 | 57 | 390 | 332 | PASS | PASS |
| 390x844 | predict | 0 | 0 | 0 | 0 | 3 | 9 | 0 | 0 | 0 | 57 | 57 | 390 | 364 | PASS | PASS |
| 390x844 | leaderboard | 0 | 0 | 0 | 0 | 3 | 9 | 0 | 0 | 0 | 57 | 57 | 390 | 364 | PASS | PASS |
| 390x844 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 57 | 57 | 390 | 340 | PASS | PASS |
| 390x844 | ask | 0 | 0 | 0 | 0 | 0 | 15 | 1: button "Who's on strike?" (802–838) | 0 | 0 | 57 | 57 | 390 | 332 | FAIL | FAIL: "Who's on strike?" |
| 390x844 | login | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 57 | – | 390 | 316 | PASS | PASS |
| 390x844 | signup | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 57 | – | 390 | 316 | PASS | PASS |
| 390x844 | design-system | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 57 | – | 390 | 366 | PASS | PASS |
| 393x873 | live | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 0 | 57 | 57 | 393 | 335 | PASS | PASS |
| 393x873 | predict | 0 | 0 | 0 | 0 | 3 | 9 | 0 | 0 | 0 | 57 | 57 | 393 | 367 | PASS | PASS |
| 393x873 | leaderboard | 0 | 0 | 0 | 0 | 3 | 9 | 0 | 0 | 0 | 57 | 57 | 393 | 367 | PASS | PASS |
| 393x873 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 57 | 57 | 393 | 343 | PASS | PASS |
| 393x873 | ask | 0 | 0 | 0 | 0 | 0 | 15 | 0 | 0 | 0 | 57 | 57 | 393 | 335 | PASS | PASS |
| 393x873 | login | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 57 | – | 393 | 319 | PASS | PASS |
| 393x873 | signup | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 57 | – | 393 | 319 | PASS | PASS |
| 393x873 | design-system | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 57 | – | 393 | 369 | PASS | PASS |
| 414x896 | live | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 0 | 57 | 57 | 414 | 356 | PASS | PASS |
| 414x896 | predict | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 57 | 57 | 414 | 388 | PASS | PASS |
| 414x896 | leaderboard | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 57 | 57 | 414 | 388 | PASS | PASS |
| 414x896 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 57 | 57 | 414 | 364 | PASS | PASS |
| 414x896 | ask | 0 | 0 | 0 | 0 | 0 | 15 | 0 | 0 | 0 | 57 | 57 | 414 | 356 | PASS | PASS |
| 414x896 | login | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 57 | – | 414 | 340 | PASS | PASS |
| 414x896 | signup | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 57 | – | 414 | 340 | PASS | PASS |
| 414x896 | design-system | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 57 | – | 414 | 390 | PASS | PASS |
| 430x932 | live | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 0 | 57 | 57 | 430 | 372 | PASS | PASS |
| 430x932 | predict | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 57 | 57 | 430 | 404 | PASS | PASS |
| 430x932 | leaderboard | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 57 | 57 | 430 | 404 | PASS | PASS |
| 430x932 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 57 | 57 | 430 | 380 | PASS | PASS |
| 430x932 | ask | 0 | 0 | 0 | 0 | 0 | 15 | 0 | 0 | 0 | 57 | 57 | 430 | 372 | PASS | PASS |
| 430x932 | login | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 57 | – | 430 | 356 | PASS | PASS |
| 430x932 | signup | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 57 | – | 430 | 356 | PASS | PASS |
| 430x932 | design-system | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 57 | – | 430 | 406 | PASS | PASS |
| 640x360 | live | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 0 | 65 | 57 | 640 | 550 | PASS | PASS |
| 640x360 | predict | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 65 | 57 | 640 | 590 | PASS | PASS |
| 640x360 | leaderboard | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 65 | 57 | 640 | 590 | PASS | PASS |
| 640x360 | chat | 0 | 0 | 0 | 0 | 0 | 10 | 0 | 1 | 0 | 65 | 57 | 640 | 566 | PASS | PASS |
| 640x360 | ask | 0 | 0 | 0 | 0 | 0 | 15 | 1: input "e.g. Who has taken the most " (302–346) | 0 | 0 | 65 | 57 | 640 | 550 | FAIL | FAIL: "e.g. Who has taken the m" |
| 640x360 | login | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 65 | – | 640 | 382 | PASS | PASS |
| 640x360 | signup | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 65 | – | 640 | 382 | PASS | PASS |
| 640x360 | design-system | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 65 | – | 640 | 592 | PASS | PASS |
| 667x375 | live | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 0 | 65 | 57 | 667 | 577 | PASS | PASS |
| 667x375 | predict | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 65 | 57 | 667 | 617 | PASS | PASS |
| 667x375 | leaderboard | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 65 | 57 | 667 | 617 | PASS | PASS |
| 667x375 | chat | 0 | 0 | 0 | 0 | 0 | 10 | 0 | 1 | 0 | 65 | 57 | 667 | 593 | PASS | PASS |
| 667x375 | ask | 0 | 0 | 0 | 0 | 0 | 15 | 0 | 0 | 0 | 65 | 57 | 667 | 577 | PASS | PASS |
| 667x375 | login | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 65 | – | 667 | 382 | PASS | PASS |
| 667x375 | signup | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 65 | – | 667 | 382 | PASS | PASS |
| 667x375 | design-system | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 65 | – | 667 | 619 | PASS | PASS |
| 844x390 | live | 0 | 0 | 0 | 0 | 1 | 10 | 0 | 0 | n/a | 65 | – | 844 | 754 | PASS | PASS |
| 844x390 | predict | 0 | 0 | 0 | 0 | 1 | 8 | 0 | 0 | n/a | 65 | – | 844 | 794 | PASS | PASS |
| 844x390 | leaderboard | 0 | 0 | 0 | 0 | 1 | 8 | 0 | 0 | n/a | 65 | – | 844 | 794 | PASS | PASS |
| 844x390 | chat | 0 | 0 | 0 | 0 | 1 | 8 | 0 | 0 | n/a | 65 | – | 844 | 646 | PASS | PASS |
| 844x390 | ask | 0 | 0 | 0 | 0 | 1 | 14 | 0 | 0 | n/a | 65 | – | 844 | 754 | PASS | PASS |
| 844x390 | login | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | n/a | 65 | – | 844 | 382 | PASS | PASS |
| 844x390 | signup | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 844 | 382 | PASS | PASS |
| 844x390 | design-system | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | n/a | 65 | – | 844 | 754 | PASS | PASS |
| 932x430 | live | 0 | 0 | 0 | 0 | 0 | 10 | 0 | 0 | n/a | 65 | – | 932 | 842 | PASS | PASS |
| 932x430 | predict | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 65 | – | 932 | 882 | PASS | PASS |
| 932x430 | leaderboard | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 65 | – | 932 | 882 | PASS | PASS |
| 932x430 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 65 | – | 932 | 646 | PASS | PASS |
| 932x430 | ask | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 65 | – | 932 | 842 | PASS | PASS |
| 932x430 | login | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | n/a | 65 | – | 932 | 382 | PASS | PASS |
| 932x430 | signup | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 932 | 382 | PASS | PASS |
| 932x430 | design-system | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | n/a | 65 | – | 932 | 842 | PASS | PASS |
| 600x800 | live | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 0 | 57 | 57 | 600 | 542 | PASS | PASS |
| 600x800 | predict | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 57 | 57 | 600 | 574 | PASS | PASS |
| 600x800 | leaderboard | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 57 | 57 | 600 | 574 | PASS | PASS |
| 600x800 | chat | 0 | 0 | 0 | 0 | 0 | 10 | 0 | 0 | 0 | 57 | 57 | 600 | 550 | PASS | PASS |
| 600x800 | ask | 0 | 0 | 0 | 0 | 0 | 15 | 0 | 0 | 0 | 57 | 57 | 600 | 542 | PASS | PASS |
| 600x800 | login | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 57 | – | 600 | 398 | PASS | PASS |
| 600x800 | signup | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 57 | – | 600 | 398 | PASS | PASS |
| 600x800 | design-system | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 57 | – | 600 | 576 | PASS | PASS |
| 768x1024 | live | 0 | 0 | 0 | 0 | 1 | 10 | 0 | 0 | n/a | 65 | – | 768 | 678 | PASS | PASS |
| 768x1024 | predict | 0 | 0 | 0 | 0 | 1 | 8 | 0 | 0 | n/a | 65 | – | 768 | 718 | PASS | PASS |
| 768x1024 | leaderboard | 0 | 0 | 0 | 0 | 1 | 8 | 0 | 0 | n/a | 65 | – | 768 | 718 | PASS | PASS |
| 768x1024 | chat | 0 | 0 | 0 | 0 | 1 | 9 | 0 | 0 | n/a | 65 | – | 768 | 646 | PASS | PASS |
| 768x1024 | ask | 0 | 0 | 0 | 0 | 1 | 14 | 0 | 0 | n/a | 65 | – | 768 | 678 | PASS | PASS |
| 768x1024 | login | 0 | 0 | 0 | 0 | 1 | 12 | 0 | 0 | n/a | 65 | – | 768 | 382 | PASS | PASS |
| 768x1024 | signup | 0 | 0 | 0 | 0 | 1 | 13 | 0 | 0 | n/a | 65 | – | 768 | 382 | PASS | PASS |
| 768x1024 | design-system | 0 | 0 | 0 | 0 | 1 | 18 | 0 | 0 | n/a | 65 | – | 768 | 678 | PASS | PASS |
| 820x1180 | live | 0 | 0 | 0 | 0 | 1 | 10 | 0 | 0 | n/a | 65 | – | 820 | 730 | PASS | PASS |
| 820x1180 | predict | 0 | 0 | 0 | 0 | 1 | 8 | 0 | 0 | n/a | 65 | – | 820 | 770 | PASS | PASS |
| 820x1180 | leaderboard | 0 | 0 | 0 | 0 | 1 | 8 | 0 | 0 | n/a | 65 | – | 820 | 770 | PASS | PASS |
| 820x1180 | chat | 0 | 0 | 0 | 0 | 1 | 9 | 0 | 0 | n/a | 65 | – | 820 | 646 | PASS | PASS |
| 820x1180 | ask | 0 | 0 | 0 | 0 | 1 | 14 | 0 | 0 | n/a | 65 | – | 820 | 730 | PASS | PASS |
| 820x1180 | login | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | n/a | 65 | – | 820 | 382 | PASS | PASS |
| 820x1180 | signup | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 820 | 382 | PASS | PASS |
| 820x1180 | design-system | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | n/a | 65 | – | 820 | 730 | PASS | PASS |
| 1024x768 | live | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | n/a | 65 | – | 1024 | 570 | PASS | PASS |
| 1024x768 | predict | 0 | 0 | 0 | 0 | 3 | 7 | 0 | 0 | n/a | 65 | – | 1024 | 570 | PASS | PASS |
| 1024x768 | leaderboard | 0 | 0 | 0 | 0 | 0 | 7 | 0 | 0 | n/a | 65 | – | 1024 | 610 | PASS | PASS |
| 1024x768 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 65 | – | 1024 | 646 | PASS | PASS |
| 1024x768 | ask | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 65 | – | 1024 | 570 | PASS | PASS |
| 1024x768 | login | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | n/a | 65 | – | 1024 | 382 | PASS | PASS |
| 1024x768 | signup | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1024 | 382 | PASS | PASS |
| 1024x768 | design-system | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | n/a | 65 | – | 1024 | 672 | PASS | PASS |
| 1280x720 | live | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1280 | 846 | PASS | PASS |
| 1280x720 | predict | 0 | 0 | 0 | 0 | 3 | 8 | 0 | 0 | n/a | 65 | – | 1280 | 806 | PASS | PASS |
| 1280x720 | leaderboard | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 65 | – | 1280 | 846 | PASS | PASS |
| 1280x720 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 65 | – | 1280 | 798 | PASS | PASS |
| 1280x720 | ask | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 65 | – | 1280 | 806 | PASS | PASS |
| 1280x720 | login | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | n/a | 65 | – | 1280 | 382 | PASS | PASS |
| 1280x720 | signup | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1280 | 382 | PASS | PASS |
| 1280x720 | design-system | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | n/a | 65 | – | 1280 | 672 | PASS | PASS |
| 1280x800 | live | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1280 | 846 | PASS | PASS |
| 1280x800 | predict | 0 | 0 | 0 | 0 | 3 | 8 | 0 | 0 | n/a | 65 | – | 1280 | 806 | PASS | PASS |
| 1280x800 | leaderboard | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 65 | – | 1280 | 846 | PASS | PASS |
| 1280x800 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 65 | – | 1280 | 798 | PASS | PASS |
| 1280x800 | ask | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 65 | – | 1280 | 806 | PASS | PASS |
| 1280x800 | login | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | n/a | 65 | – | 1280 | 382 | PASS | PASS |
| 1280x800 | signup | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1280 | 382 | PASS | PASS |
| 1280x800 | design-system | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | n/a | 65 | – | 1280 | 672 | PASS | PASS |
| 1366x768 | live | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1320 | 886 | PASS | PASS |
| 1366x768 | predict | 0 | 0 | 0 | 0 | 3 | 8 | 0 | 0 | n/a | 65 | – | 1320 | 846 | PASS | PASS |
| 1366x768 | leaderboard | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 65 | – | 1320 | 886 | PASS | PASS |
| 1366x768 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 65 | – | 1320 | 646 | PASS | PASS |
| 1366x768 | ask | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 65 | – | 1320 | 846 | PASS | PASS |
| 1366x768 | login | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | n/a | 65 | – | 1320 | 382 | PASS | PASS |
| 1366x768 | signup | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1320 | 382 | PASS | PASS |
| 1366x768 | design-system | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | n/a | 65 | – | 1320 | 672 | PASS | PASS |
| 1440x900 | live | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1320 | 886 | PASS | PASS |
| 1440x900 | predict | 0 | 0 | 0 | 0 | 3 | 8 | 0 | 0 | n/a | 65 | – | 1320 | 846 | PASS | PASS |
| 1440x900 | leaderboard | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 65 | – | 1320 | 886 | PASS | PASS |
| 1440x900 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 65 | – | 1320 | 646 | PASS | PASS |
| 1440x900 | ask | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 65 | – | 1320 | 846 | PASS | PASS |
| 1440x900 | login | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | n/a | 65 | – | 1320 | 382 | PASS | PASS |
| 1440x900 | signup | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1320 | 382 | PASS | PASS |
| 1440x900 | design-system | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | n/a | 65 | – | 1320 | 672 | PASS | PASS |
| 1536x864 | live | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1320 | 886 | PASS | PASS |
| 1536x864 | predict | 0 | 0 | 0 | 0 | 3 | 8 | 0 | 0 | n/a | 65 | – | 1320 | 846 | PASS | PASS |
| 1536x864 | leaderboard | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 65 | – | 1320 | 886 | PASS | PASS |
| 1536x864 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 65 | – | 1320 | 646 | PASS | PASS |
| 1536x864 | ask | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 65 | – | 1320 | 846 | PASS | PASS |
| 1536x864 | login | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | n/a | 65 | – | 1320 | 382 | PASS | PASS |
| 1536x864 | signup | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1320 | 382 | PASS | PASS |
| 1536x864 | design-system | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | n/a | 65 | – | 1320 | 672 | PASS | PASS |
| 1600x900 | live | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1320 | 886 | PASS | PASS |
| 1600x900 | predict | 0 | 0 | 0 | 0 | 3 | 8 | 0 | 0 | n/a | 65 | – | 1320 | 846 | PASS | PASS |
| 1600x900 | leaderboard | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 65 | – | 1320 | 886 | PASS | PASS |
| 1600x900 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 65 | – | 1320 | 646 | PASS | PASS |
| 1600x900 | ask | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 65 | – | 1320 | 846 | PASS | PASS |
| 1600x900 | login | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | n/a | 65 | – | 1320 | 382 | PASS | PASS |
| 1600x900 | signup | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1320 | 382 | PASS | PASS |
| 1600x900 | design-system | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | n/a | 65 | – | 1320 | 672 | PASS | PASS |
| 1920x1080 | live | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1320 | 886 | PASS | PASS |
| 1920x1080 | predict | 0 | 0 | 0 | 0 | 3 | 8 | 0 | 0 | n/a | 65 | – | 1320 | 846 | PASS | PASS |
| 1920x1080 | leaderboard | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 65 | – | 1320 | 886 | PASS | PASS |
| 1920x1080 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 65 | – | 1320 | 646 | PASS | PASS |
| 1920x1080 | ask | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 65 | – | 1320 | 846 | PASS | PASS |
| 1920x1080 | login | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | n/a | 65 | – | 1320 | 382 | PASS | PASS |
| 1920x1080 | signup | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1320 | 382 | PASS | PASS |
| 1920x1080 | design-system | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | n/a | 65 | – | 1320 | 672 | PASS | PASS |
| 2560x1440 | live | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1320 | 886 | PASS | PASS |
| 2560x1440 | predict | 0 | 0 | 0 | 0 | 3 | 8 | 0 | 0 | n/a | 65 | – | 1320 | 846 | PASS | PASS |
| 2560x1440 | leaderboard | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | n/a | 65 | – | 1320 | 886 | PASS | PASS |
| 2560x1440 | chat | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | n/a | 65 | – | 1320 | 646 | PASS | PASS |
| 2560x1440 | ask | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | n/a | 65 | – | 1320 | 846 | PASS | PASS |
| 2560x1440 | login | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | n/a | 65 | – | 1320 | 382 | PASS | PASS |
| 2560x1440 | signup | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | n/a | 65 | – | 1320 | 382 | PASS | PASS |
| 2560x1440 | design-system | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | n/a | 65 | – | 1320 | 672 | PASS | PASS |

**Wide screens:** at 1440, 1536, 1600, 1920 and 2560 px `main` is capped at 1320 px (content box 1272 px) and centred (left offset 60 / 108 / 140 / 300 / 620 px) ✓ as the doc's 1320 px cap says. The widest paragraph is 886 px (ball commentary in the Live main column) — about 115–120 characters per line at 15 px; readable, but over the ~80-character comfort width (WCAG 1.4.8 is AAA, not required; recorded only).
**Ellipsis truncation (not a fail, see F14/F15):** leaderboard names ("Journey Fan" 83 px of text in 60–77 px at 320–390), header user name ("Demo Fan" in 30 px at 768×1024, 45 px at 820×1180, 53 px at 844×390), `/design-system` "Type" heading at 320.
**Bottom tab bar vs end of page:** at every phone/tablet width the last content ends above the bar (e.g. 390×844: last content bottom 718, bar top 787) — `pb-24` on `main` is enough ✓.

## Findings

Severity: P1 blocks a user or fails a mandatory requirement; P2 WCAG 2.2 AA failure or important usability; P3 minor. Counts: **P1 1 · P2 9 · P3 13**.

### F1 — P1 — Documented demo account cannot sign in (not a WCAG criterion; blocks the user)
- **Where:** `/login`, `POST /api/auth/login`; `/home/user/krikbuzz-live/.env:27` (`DEMO_FAN_PASSWORD=KrikbuzzFan#2026`), API started as `tsx --env-file=../../.env src/server.ts`; seeded at `apps/api/src/server.ts:14-15`.
- **Description:** the documented credentials fan@krikbuzz.live / KrikbuzzFan#2026 return HTTP 401 `{"error":{"code":"INVALID_CREDENTIALS"}}`. The same email with password `KrikbuzzFan` returns a token.
- **Root cause:** Node's `--env-file` parser treats an unquoted `#` as the start of a comment, so the account was upserted with the password truncated to `KrikbuzzFan`.
- **Fix:** quote the value — `DEMO_FAN_PASSWORD="KrikbuzzFan#2026"` — and restart the API (the startup `upsertAccount` then resets the password). Optionally add a startup check that warns when a `DEMO_*` value contains `#` unquoted.
- **Evidence:** curl output in this session; all logged-in testing here used the truncated password.

### F2 — P2 — Focused controls hidden behind the fixed bottom tab bar — WCAG 2.4.11 Focus Not Obscured (Minimum)
- **Where:** every route with the bottom tab bar (< 768 px): 22 of 400 matrix cells — ask at 320×640, 320×720, 360×740, 360×800, 375×812, 390×844, 640×360; live at 320×720, 360×740; chat 320×720; leaderboard 360×740/360×800; also zoom 640×450 predict and 320×225 ask. Selectors seen fully hidden: Ask suggestion buttons ("Who's on strike?" 802–838 at 390×844), `#ask-input` (800–844 at 390×844), `[role=tab] "Ball by ball"` (671–719 at 320×720), chat `textarea`, `a "Sign in"`, `a "Sign in to predict"`, `[role=radio] "0-5 quiet over"`. 10 more cells had a control with 0 sampled points visible and only 3–14 % geometrically visible.
- **Root cause:** `nav[aria-label="Match sections"]` is `fixed bottom-0 z-30 h-14` (`components/layout/AppShell.tsx:92`) and the header is `sticky top-0` (`AppShell.tsx:41`), but the document sets no `scroll-padding`, so when Tab scrolls the next control into view the browser stops as soon as it touches the viewport's bottom edge — under the bar. Which control lands there depends on the scoreboard's height (it grows in a chase), so the failing cell moves between runs.
- **Fix:** in `apps/web/src/styles/index.css` `@layer base`: `html { scroll-padding-top: 4.5rem; } @media (width < 48rem) { html { scroll-padding-bottom: calc(3.5rem + env(safe-area-inset-bottom) + 0.5rem); } }` (3.5rem = the bar's `h-14`; 4.5rem ≥ header `h-14`/`sm:h-16` + gap). Re-run `responsive.js` to confirm 0 obscured.
- **Evidence:** `out/responsive-in.json`, `out/responsive-out.json` (`obscured` arrays); screenshots `out/shots/obscured-390x844-ask.png` (Ask input focused, entirely under the bar), `out/shots/zoom400-320x225-ask-tab5.png`.

### F3 — P2 — Ball-by-ball / Scorecard tab panel takes focus with no visible indicator — WCAG 2.4.7 Focus Visible
- **Where:** `/match/demo`, all widths; `div[role=tabpanel]#radix-…-content-feed` (and `-content-scorecard`), `routes/views.tsx:41` and `:44` (`className="focus-visible:outline-none"`).
- **Description:** Radix gives the panel `tabindex=0`; it is the Tab stop after the tab list. Computed style on focus: no outline, no box-shadow. Because the panel is 3 489–6 070 px tall (measured), focusing it also scrolls the page into the middle of the feed with nothing marking where focus is (screenshot).
- **Root cause:** the global `:focus-visible` outline (`styles/index.css:21-25`) is removed on the panel and not replaced.
- **Fix:** replace `focus-visible:outline-none` with an inset indicator that matches the family: `focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2 rounded-b-md` (accent 5.69:1 on surface). Alternatively pass `tabIndex={-1}` to `Tabs.Content` when the panel starts with a focusable control (the feed has "Show earlier deliveries"; the scorecard has the innings `SegmentedControl`), but the inset outline is the smaller change.
- **Evidence:** `out/manual.json` → `keyboard["390x844 /match/demo"].noIndicator`, same for 1440; `out/shots/tabpanel-focus-no-indicator-390.png`, `out/shots/focus-1440-live-08-div-*.png`.

### F4 — P2 — Muted text on the subtle surface is 4.35:1 — WCAG 1.4.3 Contrast (Minimum)
- **Where:** `components/ui/SegmentedControl.tsx:64` (`text-2xs text-muted` hint inside unselected options on the `bg-subtle` track: "quiet over", "steady", "big over") — `/match/demo/predict`, `/match/demo/leaderboard` rail, `/match/demo` rail ≥ 1024, `/design-system`; `features/ask/AskPanel.tsx:85` (answer provenance "From match data · … · as of ball N", `text-2xs text-muted` inside `bg-subtle` bubble).
- **Measured:** #6a716d on #f0efea = 4.35:1 (axe: 4.34:1, 12 px normal) < 4.5:1. The pair is absent from the doc's §5 table, whose claims are otherwise correct.
- **Fix:** use `text-ink-2` (7.08:1 on subtle) for both, or keep `text-muted` only on `surface`. Add "muted on subtle 4.35 — not for text" to §5.
- **Evidence:** `out/axe.json` (`#_r_0_-0-5 > .text-2xs`), `out/shots/segmented-hint-contrast-390.png`, `contrast.js` output.

### F5 — P2 — Every route has the same page title — WCAG 2.4.2 Page Titled
- **Where:** all 8 routes report `document.title === "Krikbuzz Live"`; `apps/web/index.html:9`; no code sets a title (0 hits for `document.title`/`<title` in `src`).
- **Description:** screen-reader and tab-switching users cannot tell Live, Predict, Leaderboard, Chat, Ask, Sign in and Sign up apart; route changes in this SPA are also not announced.
- **Fix:** React 19 is in use (`package.json`: react ^19.3.1), so each route component can render `<title>` directly, e.g. in `LiveView`: `<title>{`Live · ${match.name} · Krikbuzz Live`}</title>`; `PredictView` "Predict the next over · …", `LeaderboardView` "Leaderboard · …", `ChatView` "Fan chat · …", `AskView` "Ask the match · …", `AuthPage` "Sign in · Krikbuzz Live" / "Create an account · Krikbuzz Live", `NotFound` "Page not found · Krikbuzz Live".
- **Evidence:** `out/manual.json` → `structure[*].title`.

### F6 — P2 — Text-field borders are 1.54:1 against the field and card — WCAG 1.4.11 Non-text Contrast
- **Where:** `components/ui/TextField.tsx:33` (`border-line-strong`, /login, /signup, /design-system), `features/chat/ChatPanel.tsx:179` (message textarea), `features/ask/AskPanel.tsx:122` (question input); same token on the Ask suggestion buttons `AskPanel.tsx:70` and the secondary `Button`.
- **Measured:** line-strong #d3d0c6 vs surface #fff 1.54:1, vs canvas 1.41:1. The inputs have a white fill on a white card, so the border is the only thing that shows where the field is.
- **Fix:** give input borders a ≥ 3:1 colour. With existing tokens: `border-muted` (5.01:1). If that looks too heavy, add one token to `styles/tokens.css`, e.g. `--color-line-input: #858a86` (3.51:1 on white, 3.22 on canvas, 3.05 on subtle) and use `border-line-input` in the three inputs (focus keeps `border-accent`).
- **Evidence:** `contrast.js` output; `out/shots/input-border-1.54-390.png`.

### F7 — P2 — Selected option of the segmented control differs from the track by 1.15:1 — WCAG 1.4.11 Non-text Contrast (state)
- **Where:** `components/ui/SegmentedControl.tsx:59` (`selected ? 'bg-surface text-ink shadow-raised' : 'text-ink-2'`) — prediction buckets and the scorecard innings switch.
- **Measured:** selected fill #fff vs track #f0efea 1.15:1; text ink vs ink-2 2.04:1; the only other cue is a soft shadow. A user who cannot see the fill change cannot tell which bucket is checked before pressing "Lock in prediction".
- **Fix:** mark the selected option with a ≥ 3:1 cue from existing tokens, e.g. `selected ? 'bg-surface text-ink shadow-raised ring-2 ring-accent'` (accent vs subtle 4.94:1), or the dark-pill pattern the family uses for primary state (`bg-ink text-white`); optionally a `CheckCircle2` icon (already used in `PredictionCard.tsx`).
- **Evidence:** `contrast.js`; `out/shots/focus-radio-after-arrow.png`.

### F8 — P2 — Current bottom tab is shown by colour only — WCAG 1.4.1 Use of Color
- **Where:** `components/layout/AppShell.tsx:100` (`isActive ? 'text-accent' : 'text-muted'`), all match routes < 768 px.
- **Measured:** accent #1e7457 vs muted #6a716d = 1.14:1 between the two states; same icon, same weight, no indicator. (`aria-current="page"` is set, so screen readers are fine.) The desktop primary nav does it right with an underline (`AppShell.tsx:54`).
- **Fix:** reuse the desktop pattern: add `relative … after:absolute after:inset-x-5 after:top-0 after:h-0.5 after:rounded-full after:bg-accent` and `font-semibold` to the active tab, or an `bg-accent-soft` pill behind the icon.
- **Evidence:** `out/shots/focus-390-live-06-a-Live.png`, `out/shots/obscured-390x844-ask.png` (Ask active, only green).

### F9 — P2 — Meaning held in `aria-label` on plain `<span>`s is not read — WCAG 1.3.1 / 4.1.2 (and 1.1.1 for the ball symbols)
- **Where:** `features/scoreboard/BallChip.tsx:19` (every ball chip: symbol "0", "1lb", "wd", "W" with `aria-label` "Dot ball", "1 leg bye"…), `features/scoreboard/ScoreHero.tsx:173` (on-strike `*` with `aria-label="on strike"`), `ScoreHero.tsx:193` (bowler figures `aria-label="1.4 overs, 11 runs, 0 wickets"`), `features/scorecard/ScorecardView.tsx:96` (on-strike `*`).
- **Measured:** axe `aria-prohibited-attr` (incomplete) on 51–55 nodes on `/match/demo`. Playwright aria snapshot of the scoreboard reads: `listitem: "0"`, `"1"`, `"4"`, `listitem: Ayaan Sheikh* 7 (5)`, `paragraph: Bowling Yash Patil 1.4-11-0` — the labels are not part of the content. `aria-label` is prohibited on role `generic`, and screen readers in reading mode read the text instead.
- **Fix:** keep the visual symbol and add text with the project's `VisuallyHidden` component: `<span aria-hidden>{symbol}</span><VisuallyHidden>{ballOutcome(ball)}</VisuallyHidden>` in `BallChip`; `<span aria-hidden className="ml-1 text-accent">*</span><VisuallyHidden>, on strike</VisuallyHidden>`; bowler figures `<span aria-hidden>1.4-11-0</span><VisuallyHidden>1.4 overs, 11 runs, 0 wickets</VisuallyHidden>`. (`role="img"` + `aria-label` also works for the chip.)
- **Evidence:** `out/axe.json` (incomplete), aria snapshot printed by `tree.js`.

### F10 — P2 — Prediction countdown announces every ball (11–13 times in 30 s) — ui-ux-passive "live region with fitting urgency"; WCAG 4.1.3 is met but the region is over-chatty
- **Where:** `features/predictions/PredictionCard.tsx:101-102` (`<span aria-live="polite">Locks in about {secondsLeft}s …</span>`); `/match/demo/predict`, `/match/demo/leaderboard` rail, `/match/demo` rail ≥ 1024, logged in.
- **Measured:** 13 announcements in 30 s on `/match/demo` 1440, 11 on `/match/demo/predict` 390, on top of the score announcer's 2–3. A screen-reader user hears "Locks in about 13s…", "…10s…", "…8s…" every 2.5 s, which competes with the score announcer and any reading.
- **Fix:** remove `aria-live` from the countdown text; announce only the state changes through the existing `LiveAnnouncer` pattern or a single polite region: "Predictions for over N are open", once "Over N locks in 5 seconds", and "Over N locked". Keep the visible countdown.
- **Evidence:** `out/live.json` → `live-1440-in`, `predict-390-in`.

### F11 — P3 — Error state keeps a reference to the removed hint — WCAG 1.3.1 / 4.1.2 (robustness)
- **Where:** `components/ui/TextField.tsx:17` builds `aria-describedby` from `hint` even when `error` is set, while `:50` renders the hint only when `!error`.
- **Measured:** after invalid submit on `/signup`: `#auth-name aria-describedby="auth-name-hint auth-name-error"` → `auth-name-hint` missing; same for `#auth-password`.
- **Fix:** `const described = [hint && !error ? \`${inputId}-hint\` : null, error ? \`${inputId}-error\` : null]…` (or keep rendering the hint and describe both).
- **Evidence:** `out/manual.json` → `signup.afterEmpty`, `signup.afterBad`.

### F12 — P3 — Password toggle changes its name and its pressed state together — WCAG 4.1.2 (clarity)
- **Where:** `components/ui/TextField.tsx:42-43`.
- **Measured:** after Space: `aria-label="Hide password"`, `aria-pressed="true"` → read as "Hide password, toggle button, pressed", which reads as the opposite of the state.
- **Fix:** keep a constant label `aria-label="Show password"` with `aria-pressed={shown}`, or drop `aria-pressed` and keep the changing label.
- **Evidence:** `out/manual.json` → `passwordToggle`.

### F13 — P3 — Focus is lost to `<body>` after a failed sign-in via the button — WCAG 2.4.3 Focus Order
- **Where:** `components/ui/Button.tsx:33` (`disabled={disabled || loading}`), used by `features/auth/AuthPage.tsx`.
- **Measured:** Tab to "Sign in", Enter with a wrong password → `role=alert` text shown, `document.activeElement` = `BODY`. The button became `disabled` while focused.
- **Fix:** while `loading`, use `aria-disabled="true"` + ignore clicks instead of the `disabled` attribute (keeps focus), or in `AuthPage` move focus to the first field / the alert on error as it already does for validation errors.
- **Evidence:** `out/motion_targets.json` → `loginFocus`.

### F14 — P3 — Leaderboard names are cut on every phone width, full name only in `title`
- **Where:** `features/leaderboard/Leaderboard.tsx:78` (`<span className="truncate" title={r.name}>`); `/match/demo/leaderboard`, `/match/demo/predict` at 320–390 (and 360–414).
- **Measured:** "Journey Fan" needs 83 px; available 60 (320), 69 (360), 73 (375), 77 (390). `title` is not reachable by touch or keyboard.
- **Fix:** allow two lines instead of truncating (`line-clamp-2 [overflow-wrap:anywhere]`), or reduce the Hits column below `sm` (`hidden sm:table-cell` as the scorecard already does for SR/4s/6s).
- **Evidence:** `out/responsive-in.json` (`truncated`), `out/shots/leaderboard-truncation-390.png`.

### F15 — P3 — Header at 768–1023 px: nav labels wrap to two lines and the user name shrinks to "D…"
- **Where:** `components/layout/AppShell.tsx:68` (name shown from `sm:flex`) and the primary nav links (`:48`), 768×1024, 820×1180, 844×390.
- **Measured:** "Demo Fan" (67 px) in 30 px at 768×1024, 45 px at 820×1180, 53 px at 844×390; "Match centre" and "Ask the match" wrap (screenshot).
- **Fix:** show the name from `lg:` instead of `sm:`, and add `whitespace-nowrap` to the nav links.
- **Evidence:** `out/shots/header-768-truncated-name.png`.

### F16 — P3 — Heading and landmark structure gaps — WCAG 1.3.1 / 2.4.6 (minor)
- **Where:** `routes/views.tsx:22-24` (Ball-by-ball card has `aria-label="Match details"` on both the `section` and the `Tabs.List`, but no heading); `views.tsx:51,67,81,104` (`aside` inside `main`); `views.tsx:104-105` (`aside "Innings summaries"` wraps `section "Innings summaries"`).
- **Measured:** Live outline `h1 › h2 At the crease › h3 Over 13 › h3 Over 13 · in progress › h3 Over 12 …` — the feed's 10 over headings are nested under "At the crease"; `/match/demo/ask` exposes two landmarks named "Innings summaries".
- **Fix:** add `<h2 id="details-title" className="sr-only">Match details</h2>` (`VisuallyHidden` only renders a `span`) at the top of the card and point the section's `aria-labelledby` at it; drop the `aria-label` from the `aside` where the inner section is already named.
- **Evidence:** `out/manual.json` → `structure`.

### F17 — P3 — Chat log: new messages are not announced and the scroller has no tab stop of its own
- **Where:** `features/chat/ChatPanel.tsx:67` (`<ol … overflow-y-auto aria-label="Chat messages">`, no `role=log`, no `tabIndex`).
- **Measured:** the list is not inside any live region (0 chat announcements recorded in the 30 s window); axe `scrollable-region-focusable` on this `ol` (reduced-motion re-scan, 19 messages, scrollHeight 1322 > 512). In Chromium 158 the list is reached by Tab only because of the browser's own "focusable scrollers" behaviour; Safari does not do that.
- **Fix:** `role="log" aria-live="polite" aria-relevant="additions" tabIndex={0}` on the `ol` (the global focus outline then shows), and keep the existing "N new messages" button.
- **Evidence:** `out/live.json` → `chat-390-in`; `axe_rm.js` output; `scroller.js` output.

### F18 — P3 — Ask: live region appears with the first question; "Finding the answer" has no text
- **Where:** `features/ask/AskPanel.tsx:78` (the `ol aria-live` is only rendered when `turns.length > 0`); `:93` `SkeletonGroup label="Finding the answer"` (role=status with only `aria-label`, no text).
- **Measured:** region created at 0.7 s together with the question; the first answer (5.7 s) was announced, but a fast answer could be missed; the loading status is never spoken.
- **Fix:** render the `ol` (or a dedicated sr-only polite region) always, even when empty; put `<VisuallyHidden>Finding the answer…</VisuallyHidden>` inside the skeleton and set `aria-busy` on the list while pending.
- **Evidence:** `out/live.json` → `ask`.

### F19 — P3 — Offline / reconnect: only the header pill changes; no "data may be stale" note; burst after reconnect loses an announcement
- **Where:** `components/layout/ConnectionStatus.tsx`; `features/scoreboard/LiveAnnouncer.tsx`.
- **Measured:** context offline 12 s: pill "Offline" (polite, announced once ✓), no in-page notice (0 alerts), the score card kept showing the last score without saying it is stale; on reconnect two announcer texts in the same tick, the first ("9.4: Four…") overwritten by "End of over 10…". `docs/UI_REFERENCE_ANALYSIS.md` §6 promises "a reconnecting notice that keeps the last data".
- **Fix:** when status is `reconnecting`/`offline`, show the existing `Alert tone="warning"` under the scoreboard: "Connection lost — showing the score as of over X. Reconnecting automatically." In `LiveAnnouncer`, when more than one ball arrives at once, announce a single summary ("Back live. …").
- **Evidence:** `out/live.json` → `offline`.

### F20 — P3 — At 400 % zoom (320×225) and landscape phones, fixed chrome takes half the screen
- **Where:** `AppShell.tsx:41` (sticky header 57 px) + `:92` (fixed tab bar 57 px).
- **Measured:** 114 of 225 px (51 %) at 320×225; 122 of 360 px at 640×360. Contributes to F2.
- **Fix:** on short viewports let the header scroll away and hide the tab bar, e.g. `[@media(max-height:30rem)]:static` on the header and `[@media(max-height:30rem)]:hidden` on the bar (the primary nav or an in-page link list then covers navigation).
- **Evidence:** `out/zoom.json`, `out/shots/zoom400-320x225-ask.png`.

### F21 — P3 — Motion details
- **Where:** `features/chat/ChatPanel.tsx:77` `scrollTo({ behavior: 'smooth' })` — the CSS reduced-motion override does not affect JS-requested smooth scroll; `components/ui/LiveDot.tsx` pulse runs infinitely when no preference is set (2 instances, 2 s period) — consider WCAG 2.2.2 (a pulsing indicator in parallel with content, no pause control).
- **Fix:** `behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'`; limit the pulse to a few iterations (`animation-iteration-count: 3`) or make it static.
- **Evidence:** `out/motion_targets.json`.

### F22 — P3 — `/design-system` page: text-spacing overflow and a clipped score sample
- **Where:** `routes/DesignSystem.tsx` (code path `apps/web/src/styles/tokens.css` in `code.rounded.bg-subtle.px-1`; `span.min-w-0.truncate.text-ink.text-score "187/4"`).
- **Measured:** with the 1.4.12 overrides at 320: page overflow 8 px (code element 310 px wide, right edge 322). Without overrides, the score sample is vertically clipped (scrollHeight 49 > clientHeight 44) at all 25 viewports.
- **Fix:** `[overflow-wrap:anywhere]` on the `code`; `leading-tight` (or `py-0.5`) on the truncated score sample.
- **Evidence:** `out/textspacing.json`, `out/responsive-in.json` (`vclipped`).

### F23 — P3 — Prediction help text is not tied to the radiogroup
- **Where:** `features/predictions/PredictionCard.tsx:96` (`<p id="predict-help">` — referenced by nothing); `SegmentedControl` has no `describedBy` prop.
- **Fix:** add an optional `describedBy` prop to `SegmentedControl` that sets `aria-describedby` on the `radiogroup`, and pass `"predict-help"`.
- **Evidence:** `out/manual.json` → `radiogroup.g.describedby = null`.

## Not evaluated

- Contrast: every pair whose surface is the translucent header/tab bar was composited against canvas only (content scrolling underneath can change it). Charts: none exist.
- Focus: Safari/Firefox focus rings and focusable-scroller behaviour were not run (Chromium only).
- Live regions: counted as DOM text changes; real speech output of NVDA/JAWS/VoiceOver/TalkBack was not heard.
- Keyboard: the "N new messages" jump button and error/retry buttons only appear in states that did not occur during the run; their code was read (they use the shared `Button`/global outline) but not exercised.
- Touch: pointer gestures and orientation lock (1.3.4) were not tested beyond the landscape viewports in the matrix (no orientation lock was seen).
- Only the WCAG 2.2 AA criteria named above were checked; its other criteria were not, so this report is not a conformance statement.
