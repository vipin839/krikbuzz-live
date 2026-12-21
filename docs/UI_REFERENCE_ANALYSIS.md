# UI reference analysis and design system

Written 21 Dec 2026, before any UI code, from the five references supplied by the project owner.
The references are inspiration only. Krikbuzz Live copies no branding, logo, photograph or
proprietary illustration from them, and nothing betting-related.

## 1. What was supplied

| # | Reference | What it is |
|---|---|---|
| R1 | "Bambet" screenshot | Sports-betting home page: left sport list, top tabs, match cards, odds table, right bet slip |
| R2 | "flooks" screenshot | Football dashboard: icon rail, league card, live match cards, games table, league table |
| R3 | "Valuebet" screenshot | Tipster dashboard: profile sidebar, hero match card, games list, balance chart, notifications |
| R4 | Screen recording (43 s) | "Pallet Ross" art-marketplace landing page, scrolled top to bottom |
| R5 | Animation (20 s) | Official ICC Men's Cricket World Cup 2023 logo reveal |

## 2. Common design language (what the references agree on)

- **Light, neutral canvas, white surfaces.** R1–R4 all sit on a pale grey/off-white page with white cards,
  hairline borders and very soft shadows. R4 is the calmest: generous whitespace, almost no chrome.
- **Two-tone headings.** R2 "League **Games**", R3 "Football **Games**", R4 "Trusted by the **best**": one bold
  word in charcoal, the rest light grey. Clear hierarchy without colour.
- **Horizontal primary navigation with an underline for the active item** (R1 "Sports", R2 "SPORTS").
- **Match rows**: two team names stacked, scores right-aligned in their own column, a small red LIVE badge
  and a muted time/meta line (R1 "Live Now", R2 cards, R3 list).
- **Pill segmented controls** for small choices (R1 time filter All / 1h / 3h / 12h).
- **Three-zone desktop layout**: navigation, main content, a narrower right rail with a secondary task
  (R1 bet slip, R2 league table, R3 notifications).
- **Tables with light separators**, small grey uppercase column labels, numbers right-aligned.
- **One accent colour used sparingly** for the primary action (R1 orange, R2 yellow, R3 blue).
- **Large radius cards (12–16 px)** and dark pill buttons for the main call to action (R4).

## 3. Per-reference notes

| Ref | Worth adapting | Not copied |
|---|---|---|
| R1 | Right rail for a secondary task (→ predictions); segmented pill control (→ prediction buckets); "Live Now" row grammar | Odds grids, bonuses, promo banners, casino, dense left sport tree |
| R2 | Two-tone section titles; right-rail table (→ leaderboard); calm table rows with tinted alternate rows | Saturated yellow, club crests, photo cards, icon-only rail without labels |
| R3 | Hero match card with the two sides either side of the centre; muted metadata; list rows as cards | Pink full-bleed backgrounds, sponsor shirts, avatars of real people, balance/ROI widgets |
| R4 | Off-white canvas, whitespace, restrained type scale, dark pill primary button, gentle scroll reveals | Floating collage of artwork, marketing hero copy, oversized display type for data |
| R5 | Idea of a short, single wordmark reveal on first paint | The trophy mark, ICC/World Cup branding, magenta/indigo pattern, any of its artwork |

## 4. Krikbuzz Live visual direction

**"A quiet scorebook."** Calm and light, like a well-printed scorecard: the score is the loudest thing on the
screen, everything else is set in charcoal and slate on warm white, and colour only carries meaning
(live, wicket, boundary, warning). Comfortable to leave open for a whole match.

- Warm off-white page, white cards, hairline borders, almost no shadow.
- One accent: a muted emerald, for live state and primary actions.
- Semantic colours appear only on small chips (wicket, four, six, extras) and always with text or a symbol,
  never colour alone.
- Numbers use tabular figures everywhere so a ticking score does not jitter.

## 5. Design tokens (`apps/web/src/styles/tokens.css`)

All values live in one place as CSS custom properties, exposed to Tailwind through `@theme`.

| Token | Value | Use |
|---|---|---|
| `--color-canvas` | `#F6F5F1` | page background |
| `--color-surface` | `#FFFFFF` | cards |
| `--color-subtle` | `#F0EFEA` | table stripes, inactive pills, skeletons |
| `--color-line` | `#E5E3DC` | borders, separators |
| `--color-line-strong` | `#D3D0C6` | input borders |
| `--color-ink` | `#1B1F1D` | primary text (16.7:1 on white) |
| `--color-ink-2` | `#4A514D` | secondary text (8.2:1) |
| `--color-muted` | `#6A716D` | meta text (5.0:1 on white, 4.6:1 on canvas: AA) |
| `--color-accent` | `#1E7457` | primary actions, links, live (5.7:1; white on it 5.7:1) |
| `--color-accent-strong` | `#165A43` | hover/pressed |
| `--color-accent-soft` | `#E2F0E9` | selected pill, six chip |
| `--color-live` | `#1F8A4C` | live dot |
| `--color-danger` | `#B3261E` | wicket, errors (6.5:1) |
| `--color-danger-soft` | `#FBE9E7` | wicket chip / error alert |
| `--color-warning` | `#8A5A0B` | warnings, extras text (5.9:1) |
| `--color-warning-soft` | `#FBF1DC` | extras chip / warning alert |
| `--color-info` | `#2A5F96` | four chip text, info (6.6:1) |
| `--color-info-soft` | `#E6EEF7` | four chip |
| (chips) | | text on its soft tint: accent 4.8, danger 5.6, info 5.7, warning 5.3 — all ≥ 4.5:1 |
| Radius | `sm 8px`, `md 12px`, `lg 16px`, `pill 999px` | inputs / cards / hero / chips |
| Shadow | `card: 0 1px 2px rgb(27 31 29 / .04)`; `raised: 0 1px 2px …/.05, 0 12px 32px -16px …/.18` | cards / popovers |
| Spacing | Tailwind 4 px scale; cards pad 16 (mobile) / 20 (desktop); grid gap 16 / 24 | |
| Type | Inter Variable (self-hosted); scale 12 / 13 / 14 / 16 / 20 / 28 / 44 (score) | `tnum` on all numbers |
| Motion | `fast 150ms`, `base 200ms`, `slow 280ms`, ease `cubic-bezier(.2,.7,.2,1)` | all transitions; none under `prefers-reduced-motion` |
| Breakpoints | `sm 640`, `md 768`, `lg 1024`, `xl 1280`, `2xl 1440`; content max-width 1320 | |

## 6. Page shape (agreed from the written brief)

The brief names every region, its content and its states, so it is the design; the tree below is it,
read top to bottom, then left to right.

```
App shell                               <div> min-h-dvh, canvas
  Skip link                             <a> "Skip to content"
  Header                                <header>, sticky, white
    Wordmark                            <a> to /  (own mark: a ball with a seam)
    Primary nav (≥ md)                  <nav aria-label="Primary"> Match centre · Predictions · Leaderboard · Ask the match
    Connection status                   <span role="status"> Connecting / Live / Reconnecting / Offline
    Account                             <a> Sign in   |   name + Sign out <button>
  Main                                  <main id="content">, max-w 1320
    Match header + scoreboard           <section aria-labelledby>  (every match route)
      LIVE badge · game n · innings     chips
      Batting side score (dominant)     <p> 44px tnum,  "runs/wickets"  overs  CRR  (RRR, target in a chase)
      Bowling side line                 first-innings total in a chase, else "yet to bat"
      Crease                            striker*, non-striker, bowler with figures
      This over                         ball chips of the current over
      Last updated                      <time>
    Route view
      /match/demo        Live:   [Feed | Scorecard] segmented  +  rail: Prediction card, Chat (≥ lg)
      /match/demo/predict          Prediction card + My predictions  +  rail: Leaderboard
      /match/demo/leaderboard      Leaderboard (full)  +  rail: Prediction card
      /match/demo/chat   (mobile tab; desktop shows chat in the Live rail)
      /match/demo/ask              Ask the match  +  rail: Innings summaries
  Bottom tab bar (< md)                 <nav aria-label="Match sections"> Live · Predict · Chat · Ask · Ranks
  /login, /signup                        centred card form, password toggle
```

States for every region: skeleton while loading (shaped like the content), empty text that says what will
appear, error alert with a Retry button, and for live data a reconnecting notice that keeps the last data.

## 7. Responsive strategy
- **< 640:** one column; compact header (wordmark, status dot, account); bottom tab bar; score 36px;
  scorecard hides SR / 4s / 6s columns behind the essential R and B; chat fills the view height.
- **640–1023:** one wide column with two-column inner grids (prediction + leaderboard side by side).
- **1024–1279:** main + 340 px rail.
- **≥ 1280:** main + 360 px rail; content capped at 1320 px so lines stay readable on wide monitors.
- Grid children get `min-w-0`; names truncate with a full-name `title`; tables scroll inside their card,
  never the page.

## 8. Component kit (`apps/web/src/components/ui`)
Button (primary / secondary / ghost), Card + CardHeader (two-tone title), Chip (neutral / accent / info /
warning / danger), SegmentedControl (radio group), TextField (label, hint, error), Alert (info / warning /
danger), Skeleton, EmptyState, Spinner, LiveDot, VisuallyHidden. Everything else is built from these.

## 9. Decisions recorded after the QA loop (21 Dec)
Findings from `ui-consistency:verifying` where code and this document disagreed, settled as follows:
- **Body text is 15 px** (`text-[0.9375rem]` for body, buttons and inputs); the type scale is
  12 / 13 / 14 / **15** / 16 / 20 / 28 / 44.
- **Primary action = the dark ink pill** (R4's dark CTA). The emerald accent is reserved for live state, selection,
  focus and links, so it keeps meaning. `buttonClass()` gives router links the same look.
- **Form-control borders use `--color-line-input` #858A86** (3.5:1, WCAG 1.4.11); `line-strong` stays for decoration.
- **Ball chips use soft tints** for six (accent-soft) and wicket (danger-soft), as specified in §5.
- **No translucency**: header and tab bar are solid surfaces.
- **Muted text is not used on `subtle` backgrounds** (4.35:1); use `ink-2` there.
- **Section names are the same at every width**: Live · Predict · Ask · Leaders (+ Chat as its own tab below `lg`).
