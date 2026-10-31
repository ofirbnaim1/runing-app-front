# Regressions the robot guards

Every bug an athlete or the coach reports gets a robot test in the same fix (rule since 2026-10-30).
Add a row here with the test that would have caught it.

| Date | Bug | Test |
| --- | --- | --- |
| 2026-10-26 | Blank app after a deploy (the edge served HTML as the entry script) | `prod.spec.ts` (assets content-type, painted root) |
| 2026-10-26 | Deploy did not land on production | `prod.spec.ts` (build id vs `QA_EXPECTED_SHA`) |
| 2026-10-28 | English status words ("done") on Hebrew screens | `checks.ts` LEAKS, every screen |
| 2026-10-28 | "ריצה חופשית" / "ריצת Garmin" / "מתאמנים" / "נרצו" wording | `checks.ts` BANNED_TERMS, every screen |
| 2026-10-29 | Run chart drag stuck / vanished after toggling a series | `flows.spec.ts` run chart |
| 2026-10-29 | Calendar day with two runs: "3 workouts", double tags | `flows.spec.ts` calendar day |
| 2026-10-29 | Coach told "only the coach or athlete can reply" on a run chat | `flows.spec.ts` + `e2e.spec.ts` chat both ways |
| 2026-10-30 | Coach push opened the run with "חסר הקשר של ספורטאי/ת" | `deeplinks.spec.ts` coach pushes |
| 2026-10-30 | Month calendar ran backwards by itself | `clock.spec.ts` month start / end |
| 2026-10-30 | Week km on Home, Progress and the coach screen disagreed | `consistency.spec.ts` |
| 2026-10-30 | Page title hidden under the phone's top edge | `checks.ts` header-clipped, every phone screen |
| 2026-10-30 | Toast said "sent to Garmin" for an athlete with no watch | backend `GarminConnected` + `e2e.spec.ts` schedule for Maya |
| 2026-10-30 | No unread badge on the coach nav | `e2e.spec.ts` coach gets the signal |
| 2026-10-30 | New athlete with no runs got a 2×27 km week proposal (R1) | `journeys.spec.ts` proposal ≤25 km, run ≤16 km + `week-proposal.test.ts` |
| 2026-10-30 | Athlete name cut with "…" on the proposal and the board (R2) | `varieties.spec.ts` name-truncated = fail + `club-name-fit.test.ts` |
| 2026-10-30 | Home asked for an unsent Garmin draft and got 404 (Saturday night / month end, R3) | `clock.spec.ts` + backend `WorkoutReadServiceTests` draft hidden |
| 2026-10-30 | R1 again: 54 km on the new athlete = e2e leftovers (he stayed checked, cleanup cancelled one row); also guards a proposal with no history | `journeys.spec.ts` proposal + `week-proposal.test.ts` firstWeekAutofill |
| 2026-10-30 | R2 again: long first name cut in the coach Today attendance grid | `varieties.spec.ts` /planning + `club-name-fit.test.ts` |
| 2026-10-30 | Away days missing on the coach's athlete week (R4) | `varieties.spec.ts` away chip + `athlete-view-render.test.ts` |
| 2026-10-30 | Long athlete name cut with "…" on coach screens | `varieties.spec.ts` |
| 2026-10-30 | Garmin payload: name cut, Strides, pace as text, step limits | backend `Golden/GarminPayloadGoldenTests.cs` |
| 2026-10-23 | Lap pace rounded to 10 m, step ended by the lap button, running after the plan | backend `Golden/GoldenRunsTests.cs` |
| 2026-10-30 | Athlete's scheduled workout showed "Not Found" in English (HTTP reason phrase as the error) | `client-error-code.test.ts` + `checks.ts` raw HTTP error leak + `fullchain.spec.ts` |
| 2026-10-31 | Bottom nav moved while scrolling (home-screen app and Safari) | `flows.spec.ts` bottom nav stays put + `fixed-chrome-ui.test.ts` dockShift |
| 2026-10-30 | Full chain: coach assigns → athlete sees → run → "בוצע" + plan vs actual → coach "לבדיקה" → "נבדק" → athlete sees "נבדק" | `fullchain.spec.ts` |
| 2026-10-31 | Leaving the Library mid-edit (assign flow, another tab, back) lost the workout | `flows.spec.ts` library draft + `library-draft.test.ts` |
| 2026-10-31 | Desktop had a separate שיבוץ tab; assigning now starts in the Library (old links redirect) | `flows.spec.ts` old assign link + `e2e.spec.ts` assign from the Library + `assign-flow-render.test.ts` |
| 2026-10-31 | Board: tapping a proposed key session showed only km/pace, no structure, paces table or builder | `coach-board-ui.test.ts` proposed key session + `week-proposal.test.ts` builder version |
| 2026-10-31 | Desktop coach board needed sideways scroll to see all seven days | `board-no-hscroll.test.ts` |
| 2026-10-31 | Coach's athlete profile showed only part of the paces the athlete sees (threshold, Easy/Medium/Fast, all paces) | `consistency.spec.ts` paces and bests |
| 2026-10-31 | Approved 10K race did not update the athlete's 10K record (Yuval) | backend `RaceMetricProposalTests` ApprovingAFasterRace |
| 2026-10-31 | Pace chosen by word (מהיר/בינוני/קל) had no @ in the workout code: FRTK·7×(3m/90s) instead of 7×(3m@fast/90s) | `workout-code.test.ts` pace chosen by word |
| 2026-10-31 | Rule: every capability on the phone exists on the computer and the other way round | `parity.spec.ts` (warn per gap, every screen: tabs, menus, peek/board/Library drills incl. an athlete without Garmin, width-hidden columns, hover-only text, a button the other side shows only as text: "סטטוס" was a payments column header on the computer) |
| 2026-10-31 | Phone board ⋯ had no "התכנית מוכנה"; desktop row menu had no סטטוס / תזמון / שליחת תזכורת (P1, P2, P3, P15) | `parity.spec.ts` parity fixes stay P1/P2/P3/P15 |
| 2026-10-31 | Phone athletes: no "בחירת כל הספורטאים המוצגים", its own four sorts; desktop sorted only by column headers (P16, P17) | `parity.spec.ts` parity fixes stay P16/P17 + `coachGlass.test.ts` |
| 2026-10-31 | Health declarations had no Refresh on the phone (P23) | `parity.spec.ts` parity fixes stay P23 |
| 2026-10-31 | Board: phone had no athlete search, done-run laps table or last-week echo; desktop had no per-day N of M; phone pick dropped other days (P4, P5, P6, P19, P21) | `parity.spec.ts` coach-board / coach-assignments + `coach-board-ui.test.ts` |
| 2026-10-31 | Phone builder had no athlete VDOT paces or convert-to-VDOT bar (P7) | `parity.spec.ts` coach-assignments drill |
| 2026-10-31 | Athletes: status notes, VDOT/goal/done/payment facts and the reason's direct action on one side only (P8, P9, P10) | `parity.spec.ts` coach-athletes peek and row-menu drills |
| 2026-10-31 | Phone athlete view had no week numbers / last chat / next goal cards (P11) | `parity.spec.ts` coach-athlete-view-noa |
| 2026-10-31 | Desktop Library had no rep-length / group chips; roster filter and RPE label worded differently per side (P12, P18, P27) | `parity.spec.ts` coach-library / coach-athletes + `coach-inbox-ui.test.ts` |
| 2026-10-31 | Run page lap columns and a failed send to the watch shown on one side only (P13, P14) | `parity.spec.ts` athlete-run-planned / athlete-home |
| 2026-10-31 | Compare rep paces and goal A/B/C meaning only on hover (P26) | `parity.spec.ts` hover-only check + `workout-comparison-source.test.ts` |
| 2026-10-31 | System management: "רק את/ה רואה את זה" hidden on the phone (P25) | manual: the owner screen has no QA seed |
| 2026-10-31 | Phone Groups tab had "קבוצה חדשה" only after the list loaded (desktop: top bar) | `parity.spec.ts` coach-athletes tabs |
| 2026-10-31 | Finished run never reached the coach's Today: the watch wrote the workout twice in the FIT and processing failed on the repeated step | backend `Golden/Runs/fit-workout_written_twice` + `GarminFitParserWorkoutStepAuditTests` WorkoutWrittenTwice + mapper RepeatedStepIndex |
