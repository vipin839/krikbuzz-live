# Requirements check

Checked on 22, 23 and 26 Dec 2026 against the Round 2 brief. "Live" means tried on https://krikbuzz-live.azurewebsites.net;
"tests" means automated tests or a local run of the production build.

## Scored areas (100 points)
| Area | Points | Built | Proof | Still open |
|---|---:|---|---|---|
| Auth and roles (M1) | 10 | bcrypt, signed tokens, `fan`/`admin` checked on the server | Live: wrong password 401, simulate 401 without login, 403 as fan, 201 as admin | – |
| Live feed and data (M2) | 12 | every delivery stored with an increasing `seq`; overs count legal balls only | Live: 34,788 balls in a row, none missing or duplicated; 8 full innings recomputed from 944 balls, no difference in runs, wickets, overs or run rate | the live link keeps balls for 24 hours |
| Realtime (M3) | 20 | one WebSocket hub; replay from the database, then live | Live: all runs with 50 clients on 23 and 26 Dec passed, slowest ball 689 ms; test machine: 19,000 clients, slowest 292 ms; every reconnecting client got its missed balls in order | a release pauses the match for about 8 s; 50 fans asking for the whole day at once is about 1 GB, more than one test machine can read in time |
| Predictions (M4) | 15 | locked at the over's first ball, one per fan per over, 10 / 3 / 0 points | Live: 201, duplicate 409, past over 409, bad bucket 400; races in tests | – |
| Fan chat (M5) | 10 | 5 messages per 10 s, rules + AI moderation, 422 | Live: clean 201, abusive 422; mild English and Hinglish insults 422 | unusual wording can pass when no AI model is available |
| AI (M6) | 18 | every ball is sent with a library line, a live AI line may replace it; Ask answers from stored data and is checked for invented numbers and names | Ask live: right answers, honest refusals; budget, second model and new refusals in tests | **live AI writes some balls only**, and only while someone is watching; the others get a line AI wrote in advance (free quota) |
| Engineering + product quality (M7) | 15 | contract, unit, race and load tests; README, ARCHITECTURE | CI on every push; [responsive](RESPONSIVE_TEST_REPORT.md) and [accessibility](ACCESSIBILITY_REPORT.md) reports | Safari, Firefox and a real screen reader not tried |

## Contract
All required routes, `/ws?matchId=&since=`, the `demo` match and the bucket names `0-5`, `6-10`, `11+` are unchanged
and answered live. Balls come every 2.9 s since 27 Dec (2.5 s before; limit 3 s). In the first 3,889 balls on Azure there were
5 longer gaps, all during setup or a release: 7, 53, 8, 9 and 8 s.

## Good to have and bonus
| Item | State |
|---|---|
| G1 Two instances with Redis | works in tests with two servers; the live link runs one |
| G2 Innings summary, 3 highlights | live; AI wording for games somebody watched, an automatic summary otherwise |
| Offline scorecard (installable app) | built; checked in a real browser: offline reload, honest "saved at" note, recovery |
| Push for wickets | live; the owner received alerts on a phone on 23 Dec |
| Voice Ask | live; the owner used it by voice on a phone on 23 Dec |

## Submission checklist
| Item | State |
|---|---|
| Public repo, started after 21 Dec | yes |
| Commits across the 5 days | 21, 22, 23, 26 and 27 Dec |
| No secrets in the repo or its history | history searched for key and connection-string patterns: none |
| Live link in an incognito window | works in a fresh browser without login |
| README: setup, `.env.example`, test logins, feature status, AI usage log | yes |
| ARCHITECTURE: diagram, data model, trade-offs | yes |
| Link stays up until 31 Jan | always-on server on Azure student credit |
