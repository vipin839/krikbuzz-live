# Responsive test report

Automated matrix (Playwright/Chromium) on the build after the QA fixes, 21 Dec 2026: **25 viewports × 8 routes ×
logged in/out = 400 cells — 400 PASS** (before the fixes: 378/400; every failure was a focused control hidden under
the fixed tab bar, WCAG 2.4.11).

Per cell the script measures: page-level horizontal overflow, elements past the right edge, clipped text without an
ellipsis, text spilling out of its box, focusable content obscured by the sticky header or the tab bar, content width.

| Group | Viewports | Result |
|---|---|---|
| Phones (portrait) | 320×640, 320×720, 360×740, 360×800, 375×812, 390×844, 393×873, 414×896, 430×932 | PASS (all routes, in/out) |
| Phones (landscape) | 640×360, 667×375, 844×390, 932×430 | PASS |
| Tablets | 600×800, 768×1024, 820×1180, 1024×768 | PASS |
| Laptops | 1280×720, 1280×800, 1366×768, 1440×900, 1536×864 | PASS |
| Desktops / wide | 1600×900, 1920×1080, 2560×1440 | PASS — content capped at 1320 px and centred |
Routes: `/match/demo`, `/match/demo/predict`, `/match/demo/leaderboard`, `/match/demo/chat`, `/match/demo/ask`,
`/login`, `/signup`, `/design-system`.

Zoom: reflow at 320 CSS px (≈ 400 %), 200 % (640×450) and text-spacing overrides showed no overflow or clipping on the
product routes (reviewer run); after the fixes the header no longer sticks on short viewports.

Content stress (reviewer, mocked API): very long team, player and fan names and long chat/answers wrap or truncate with
a `title`; no horizontal page scroll at any width. The crease-panel overflow at 320 px with long names was fixed.

Visual review: the UI/UX reviewer inspected screenshots of every route at 12 representative sizes plus 200 % zoom,
logged in and out (364 screenshots, kept in the session scratchpad, findings in UI_UX_AUDIT.md). Updated reference
shots for the README are in [`screenshots/`](screenshots/).

Not covered: WebKit/Safari, Firefox, real devices.
