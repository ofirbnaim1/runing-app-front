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
| 2026-10-30 | Full chain: coach assigns → athlete sees → run → "בוצע" + plan vs actual → coach "לבדיקה" → "נבדק" → athlete sees "נבדק" | `fullchain.spec.ts` |
| 2026-10-31 | Leaving the Library mid-edit (assign flow, another tab, back) lost the workout | `flows.spec.ts` library draft + `library-draft.test.ts` |
| 2026-10-31 | Desktop had a separate שיבוץ tab; assigning now starts in the Library (old links redirect) | `flows.spec.ts` old assign link + `e2e.spec.ts` assign from the Library + `assign-flow-render.test.ts` |
| 2026-10-31 | Board: tapping a proposed key session showed only km/pace, no structure, paces table or builder | `coach-board-ui.test.ts` proposed key session + `week-proposal.test.ts` builder version |
| 2026-10-31 | Desktop coach board needed sideways scroll to see all seven days | `board-no-hscroll.test.ts` |
| 2026-10-31 | Coach's athlete profile showed only part of the paces the athlete sees (threshold, Easy/Medium/Fast, all paces) | `consistency.spec.ts` paces and bests |
| 2026-10-31 | Approved 10K race did not update the athlete's 10K record (Yuval) | backend `RaceMetricProposalTests` ApprovingAFasterRace |
| 2026-10-31 | Pace chosen by word (מהיר/בינוני/קל) had no @ in the workout code: FRTK·7×(3m/90s) instead of 7×(3m@fast/90s) | `workout-code.test.ts` pace chosen by word |
| 2026-10-31 | Assign flow: the tile code was cut at its "@" ("THR 3×(2K") | `assign-flow.test.ts` chipTag brackets + `assign-edit.spec.ts` |
| 2026-10-31 | Assign flow: a set added to one athlete's version was missing from their card and from the table columns | `assign-edit.spec.ts` own extra set |
| 2026-10-31 | Assign flow: leaving for a tab and coming Back started the assign again (step 2, edits, days and notes gone) | `assign-flow-draft.test.ts` + `assign-edit.spec.ts` Back keeps the edits |
| 2026-10-31 | Assign summary (phone): long athlete names cut with "…" | `assign-edit.spec.ts` summary names in full |
| 2026-10-31 | "Edit for this workout" from a push link named the athlete by e-mail ("עודכן עבור qa.maya@…") | `assign-edit.spec.ts` edit moves the day and names the athlete |
