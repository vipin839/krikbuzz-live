# QA skill usage

Which Claude Code skills were used in the QA loop of 21 Dec 2026, whether each actually loaded, and what it
changed. Four independent, read-only review agents ran the audits (backend, frontend, UI/UX, accessibility);
the main session fixed the findings. Raw reports: [`docs/qa/evidence/`](qa/evidence/).

Status words: **used** = loaded and its instructions applied · **failed** = invoked but did not load ·
**not applicable** = loaded or checked, nothing in this app it applies to · **not used** = available, not run (reason given).

## UI/UX behaviour (`ui-ux-behaves`)
| Skill | Status | What it drove | Files influenced |
|---|---|---|---|
| `ui-ux` | used (UX agent) | loading/empty/error per container, no horizontal scroll, 200 % zoom | every feature panel |
| `ui-ux-table` | used | scorecard + leaderboard column priority, no table overflow at 320 px | `ScorecardView.tsx`, `Leaderboard.tsx` |
| `ui-ux-form` | used | no double submit, input kept on error, visible reason for disabled submit | `ChatPanel.tsx`, `AuthPage.tsx`, `PredictionCard.tsx` |
| `ui-ux-tabs` | used | tab state in the URL (`?view=`), keyboard | `routes/views.tsx` |
| `ui-ux-passive` | used (UX + a11y agents) | offline/stale states, live regions polite and not chatty | `ScoreHero.tsx`, `LiveAnnouncer.tsx`, `PredictionCard.tsx` |
| `ui-ux-active` | used | lock-in confirmation + focus, sign-out feedback | `PredictionCard.tsx`, `AppShell.tsx` |
| `ui-ux-date` | used | chat times with date when not today | `lib/cricket.ts` (`messageTime`) |
| `ui-ux-dialog` | not applicable | the app has no dialogs (confirmed in code and UI) | — |
| `ui-ux-chart` | not applicable | no charts; key figures checked for labels and as-of time | — |
| `walkthrough` | used | 3 journeys (first-time fan, chat, ask) + returning/logged-out | findings 1, 2, 10, 14, 15 |
| `review` | used | Nielsen H1–H10 per screen | UX findings |
| `copy-check` | used | repeated words ("over" ×7) and system words ("bucket", "ball 603") | `PredictionCard.tsx`, `AskPanel.tsx` |
| `audit` | used, adapted | no project baseline file exists; checks counted ad hoc, no config written (skill says ask first) | — |

## UI consistency (`ui-consistency`)
| Skill | Status | Notes |
|---|---|---|
| `finding-patterns`, `decisions`, `design` | used (main session, before the UI was built) | no existing UI → shape agreed from the owner's written brief; tokens proposed as the single source; recorded in `docs/UI_REFERENCE_ANALYSIS.md` |
| `verifying` | used (UX agent, not the author) | pages checked against `UI_REFERENCE_ANALYSIS.md` §5–8; drift found: type scale, chip tints, hand-written primary buttons, three input shapes → fixed or documented |
| `accessibility` | used (a11y agent) | WCAG 2.2 AA as the stated target (owner asked for it); see `ACCESSIBILITY_REPORT.md` |
| `values`, `conventions` | used indirectly | opened by `finding-patterns`/`verifying` when they needed a token or a count |
| `planning`, `implementing`, `adjusting` | not used as separate steps | fixes were applied directly from the verified findings; each change re-verified in the browser |

## UI design review / website design / frontend design
| Skill | Status | Notes |
|---|---|---|
| `ui-design-review:ui-review` (= `review`) | used once (alias deduplicated) | hierarchy, generic-look, states at 375/768/1440 |
| `ui-design-review:ui-compare` (= `compare`) | used once, **limited** | the UXKIN real-product service failed to connect from this session (proxy refused the host); compared against the owner's three reference images instead |
| `ui-design-review:ui-polish` (= `polish`) | not used | polish fixes were applied by the main session from the review findings |
| `website-design:web-review` (= `review-page`) | used once | layout, line length, states |
| `website-design:web-design-system`, `landing-page` | not applicable | product UI, not a marketing site; the design system was already written |
| `frontend-design:frontend-design` | used (frontend agent) | design-quality judgement of the shipped UI only |
| `frontend-ui-engineering:frontend-ui-engineering` | used (frontend agent) | 13 rules: design-system boundary, tokens, a11y, re-renders, layout shift |
| `vercel:react-best-practices` | used, React rules only | memoised rows, deduped refetches, effect hygiene |

## Code review and backend
| Skill | Status | Notes |
|---|---|---|
| `code-review` | used twice (level high) | backend: 8 findings (3 reproduced); frontend: 13 findings (2 P1 reproduced in the browser) |
| `clean-backend:clean-backend` | used | all 7 practices checked → query timeouts, leader recovery, retry of scoring, configurable proxy trust |
| `security-review` | **failed** | errors at load: runs `git diff origin/HEAD...`, and this repository has no `origin/HEAD`. Security checks were done by hand instead (see `SECURITY_REVIEW.md`); its own checklist was **not** applied |

## Browser and other tools
| Tool | Status | Notes |
|---|---|---|
| `anthropic-skills:built-in-browser` | not available here | it drives the Claude desktop app's browser pane; this is a cloud session. Substitute: Playwright + Chromium (pre-installed), used for every visual, keyboard, responsive and journey check |
| axe-core (`@axe-core/playwright`) | used | 32 scans (8 routes × 2 sizes × logged in/out), re-run after fixes |
| Lighthouse 12 | used | before (reviewer) and after (main session) runs, see `PERFORMANCE_REPORT.md` |
| `vercel:daemons`, `vercel:vercel-functions` | used (main session) | read to answer whether Vercel can host this app; see the deployment note in `FINAL_RELEASE_AUDIT.md` |
| Vercel MCP server, Cloudflare MCP server, UXKIN | failed to connect | proxy refused their hosts in this session |
