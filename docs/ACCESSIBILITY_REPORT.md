# Accessibility report

Target stated by the owner: **WCAG 2.2 AA**. Reviewer: independent agent with `ui-consistency:accessibility` and
`ui-ux-behaves:ui-ux-passive` (raw: [`qa/evidence/a11y-findings.md`](qa/evidence/a11y-findings.md)).
This is an audit, not a conformance statement: no real screen reader was used (speech inferred from the accessibility
tree), and only Chromium was tested.

## Automated (axe-core, wcag2a/2aa/21aa/22aa, 8 routes × 390/1440 × logged in/out = 32 scans)
| | Before | After |
|---|---|---|
| Real violations | 1 (muted text on subtle, 4.35:1) | **0** |
| Transient | 3 contrast hits on a row mid fade-in | 1 (same cause, disappears with reduced motion) |
Lighthouse accessibility: 100 (mobile and desktop).

## Findings and fixes
| # | Sev | WCAG | Finding | Fix | Status |
|---|---|---|---|---|---|
| F1 | P1 | — | Documented test login rejected | `.env` quoting (see BACKEND_AUDIT F2) | FIXED |
| F2 | P2 | 2.4.11 | Focused controls hidden under the fixed tab bar (22 matrix cells) | `scroll-padding-top/bottom` | FIXED — matrix 400/400 |
| F3 | P2 | 2.4.7 | Tab panel focus invisible | inset accent outline | FIXED |
| F4 | P2 | 1.4.3 | Muted on subtle 4.35:1 (bucket hints, Ask source line) | `ink-2` (7.1:1) | FIXED — axe 0 |
| F5 | P2 | 2.4.2 | Every page titled "Krikbuzz Live" | per-route `<title>` | FIXED |
| F6 | P2 | 1.4.11 | Input borders 1.54:1 | `line-input` token #858A86 (3.5:1) | FIXED |
| F7 | P2 | 1.4.11 | Selected segment 1.15:1 vs track | accent ring | FIXED |
| F8 | P2 | 1.4.1 | Active bottom tab by colour only | top bar + weight | FIXED |
| F9 | P2 | 4.1.2 | `aria-label` on generic spans (ball chips, "*", figures) | `VisuallyHidden` text | FIXED |
| F10 | P2 | 4.1.3 | Countdown announced every ball | not a live region | FIXED |
| F11 | P3 | 1.3.1 | `aria-describedby` pointed at a removed hint | only rendered ids | FIXED |
| F12 | P3 | 4.1.2 | Password toggle changed name and pressed state | constant name + `aria-pressed` | FIXED |
| F13 | P3 | 2.4.3 | Focus lost after a failed sign-in | loading keeps focus (`aria-disabled`); error alert focused | FIXED |
| F14 | P3 | — | Leaderboard names cut on phones | fixed table layout | FIXED |
| F15 | P3 | — | Tablet header crowding | nav from `lg` | FIXED |
| F16 | P3 | 1.3.1 | Heading/landmark gaps | sr-only "Match details" heading; aside labels | FIXED |
| F17 | P3 | 2.1.1 / 4.1.3 | Chat log not announced; scroller not focusable | `role=log` wrapper, `tabIndex=0` | FIXED |
| F18 | P3 | 4.1.3 | Ask live region appeared late; loading had no text | always rendered; text in skeleton | FIXED |
| F19 | P3 | 4.1.3 | No stale-data notice when offline | warning alert + announcer message | FIXED |
| F20 | P3 | 1.4.10 | Fixed chrome took half the screen at 400 % zoom | header static on short viewports | PARTIAL — tab bar stays fixed (it is the navigation) |
| F21 | P3 | 2.3.3 | JS smooth scroll ignored reduced motion; endless pulse | respects `prefers-reduced-motion`; live dot static | FIXED |
| F22 | P3 | 1.4.12 | `/design-system` text-spacing overflow | wrap + padding | FIXED |
| F23 | P3 | 1.3.1 | Prediction help not tied to the group | `aria-describedby` | FIXED |

## Passed (reviewer)
Skip link; Radix tabs and the prediction radiogroup with arrow keys; Enter/Shift+Enter in chat; form error wiring and
focus on the first invalid field; no keyboard traps; target sizes ≥ 24 px; reduced motion in CSS; 2–3 score
announcements per 30 s (not chatty); reflow at 320 px and text spacing on product routes.
