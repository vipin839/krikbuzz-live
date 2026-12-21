# UI/UX audit

Reviewer: independent agent with the `ui-ux-behaves` suite, `ui-design-review`, `website-design:web-review` and
`ui-consistency:verifying` (raw report with 364 screenshots referenced:
[`qa/evidence/ux-findings.md`](qa/evidence/ux-findings.md)). Fixes in `45d2426`, `5ec1b8a`.

| # | Sev | Finding | Fix | Status |
|---|---|---|---|---|
| 1 | P1 | Chat unreachable at 768–1023 px | tab bar (with Chat) kept up to `lg` | FIXED |
| 2 | P1 | Double Enter posted twice; text typed while sending was wiped | one send in flight; clear only the sent text | FIXED |
| 3 | P2 | Scoreboard said LIVE while offline/stale; wrong facts after a chase | status chip from the connection; stale banner; first-innings total from target; result line | FIXED |
| 4 | P2 | Errors said the wrong thing or had no way out | per-region alert + Retry (feed, chat, ask, predictions, match) | PARTIAL — innings summaries stay hidden on error |
| 5 | P2 | Scoreboard height changed every over | bowler row kept ("Last over …"), fixed-height over strip, mirrored skeleton | FIXED |
| 6 | P2 | Long names broke the crease panel at 320 px | `minmax(0, …)` tracks | FIXED |
| 7 | P2 | Scorecard cut B/W columns at 320 px | `table-fixed`, fixed numeric widths | FIXED |
| 8 | P2 | Leaderboard truncated names needlessly; own row hid the name | fixed layout; "· you" tail | FIXED |
| 9 | P2 | Tab not in the URL | `?view=scorecard` | FIXED |
| 10 | P2 | Sign-in dropped the fan on Live | `from` passed from every sign-in link | FIXED |
| 11 | P2 | Header nav wrapped at 768 px | primary nav from `lg`, `whitespace-nowrap` | FIXED |
| 12 | P2 | Section below the scoreboard off-screen on short viewports | one-row compact score off the Live page (< lg); header static on short screens | FIXED |
| 13 | P2 | Phone header: bare sign-out icon, no feedback | "Sign out" text, polite "Signed out" status | FIXED |
| 14 | P2 | Prediction copy over-promised; focus lost after lock-in | "Locked in … scored when that over ends"; focus moves to the confirmation | FIXED (changing a pick is not supported by the API) |
| 15 | P2 | Ask input below the fold; history lost on navigation | input first; history kept per match; retry | FIXED |
| 16 | P2 | Tab panel focus invisible | inset accent outline | FIXED |
| 17 | P3 | Copy stutter ("over" ×7) | prediction copy rewritten | PARTIAL |
| 18 | P3 | Same destinations, different names by breakpoint | Live · Predict · Ask · Leaders (+ Chat below lg) | FIXED |
| 19 | P3 | 15 px off the documented type scale | 15 px body added to the documented scale (decision) | FIXED (doc) |
| 20 | P3 | Six/wicket chips solid, doc says soft tints | soft tints | FIXED |
| 21 | P3 | Primary button hand-written in 4 places; 3 input shapes | `buttonClass()` for links | PARTIAL — Ask input stays a pill, chat/forms use 8 px radius |
| 22 | P3 | Disabled and loading buttons identical, low contrast | distinct disabled style; loading keeps the dark pill + spinner | FIXED |
| 23 | P3 | Round skeletons rendered square | default radius only when none given | FIXED |
| 24 | P3 | Feed header noise | team code instead of last word of team | PARTIAL — "AI"/"Auto" tag kept per row (honest source labelling) |
| 25 | P3 | Chat time wrapped; textarea didn't grow | `whitespace-nowrap`; `field-sizing: content` | FIXED |
| 26 | P3 | Dates and times | date shown when not today; numeric hour | FIXED |
| 27 | P3 | System words in copy ("bucket", "ball 603") | "range", "as of over 12.3" | FIXED |
| 28 | P3 | Empty/loading treatments differ | `EmptyState` for "Your predictions" | PARTIAL |
| 29 | P3 | Leaderboard content | "Exact" column | PARTIAL — identical test names remain in local data |
| 30 | P3 | Signed-in user saw the sign-in form | redirect to `from` | FIXED |
| 31 | P3 | Wide screens: hero score column has spare width | — | OPEN — content capped at 1320 px; acceptable |
| 32 | P3 | 36 px touch targets | small buttons 40 px, suggestions 40 px | FIXED (≥ 24 px WCAG 2.5.8 everywhere) |
| 33 | P3 | Translucent blurred header/tab bar | solid surfaces | FIXED |

## Reference comparison (owner's images; UXKIN unreachable)
- **Preserved:** light canvas with white cards, two-tone headings, underline for the active nav item, right rail for
  the secondary task, pill segmented control, tables with light separators.
- **Adapted:** betting odds grids → prediction ranges; bet slip → prediction card; league table → leaderboard.
- **Not copied:** branding, photos, crests, promotions, odds, saturated accents, glass effects.
- **Still debatable:** the uniform card style and caps labels read slightly generic (frontend reviewer, item 34).
