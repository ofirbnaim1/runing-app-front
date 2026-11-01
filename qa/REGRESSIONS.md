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
| 2026-10-31 | Board: the paces table spilled out of the proposed key session card (desktop) / scrolled sideways (phone) | `board-pick.spec.ts` card fits |
| 2026-10-31 | Board: the suggestions panel ("הצעות", desktop and phone) did not open the key session paces card | `board-pick.spec.ts` suggestions panel |
| 2026-10-31 | Board: back from another page landed on today's week, with the card closed and the coach's builder version lost; saving in the builder closed the card | `board-pick.spec.ts` reload + back + עריכה |
| 2026-10-31 | Board: a proposed session code (e.g. `INTV·16×(400@5K+90s)~17.3KM`) ran over the next days | `board-pick.spec.ts` code inside chip |
| 2026-10-31 | Board card: החלפת אימון / שכפול opened other screens (old picker, copy dialog) instead of the one assign flow; a replace could add a second workout on the day, and closing lost the card | `card-actions.spec.ts` replace + duplicate |
| 2026-10-31 | Board: several picked cells ("שיבוץ ל־N") and the cell menu opened a picker sheet, a command palette or a brush instead of the one assign flow | `board-select.spec.ts` picked cells + cell menu |
| 2026-10-31 | Assign flow: leaving it mid-edit (another tab, then back) opened the Library workout without the coach's change | `flows.spec.ts` left mid-edit |
| 2026-10-31 | Board: the side panel dragged a Library workout onto a day (or Enter assigned it), and the families tab's "שיבוץ" dropped the picked athletes; now both open the one assign flow at עריכה with the picked athletes and day | `board-select.spec.ts` side panel |
| 2026-10-31 | "שיבוץ אימון" on the athletes list, the workouts list and the Library opened a separate schedule dialog (other steps, other words, "תזמון"); now each opens the one assign flow and its "חזרה" returns to where it was opened | `assign-entries.spec.ts` athletes + workouts list + Library |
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
| 2026-10-31 | Finished run saved without its plan score: the watch wrote the workout twice in the FIT and processing failed on the repeated step (re-delivery then skipped the score) | backend `Golden/Runs/fit-workout_written_twice` + `GarminFitParserWorkoutStepAuditTests` WorkoutWrittenTwice + mapper RepeatedStepIndex + `PushNotificationTests` RedeliveryFillsCompliance (back #133, #134) |
| 2026-10-31 | Assign flow structure strip + step-3 card line read "4:33 דק'/ק"מ/ק"מ" (per-km unit twice) | `structure-strip-render.test.ts` + `flows.spec.ts` library draft |
| 2026-10-31 | Assign flow on the phone: a workout picked low in the list opened עריכה scrolled to the middle of the editor | `assign-entries.spec.ts` picked low opens at top |
| 2026-10-31 | Board card "עריכה" named an unchanged workout by another code than the card ("TMPO·3×(2K@T+2m)·~12.5KM" vs "THR · 3×(2K@T/2m)") | `card-actions.spec.ts` card edit code + `assign-flow-edit-cell.test.ts` |
| 2026-10-31 | Phone assign stepper: "ספורטאים" did not fit its step (cut under the "4 תאריך" pill at 360px) | `assign-entries.spec.ts` stepper fits at 320–390px |
| 2026-10-31 | Desktop "עריכת אימון" opened with the warm-up tip ("חימום 20m · 5:57/ק"מ") over the scope line: the dialog focused the strip's first chapter | `card-actions.spec.ts` card edit, no tip on opening |
| 2026-10-31 | Coach athletes "יעד קרוב" showed only the old profile goal ("—" for athletes whose goals are calendar races, while the reason column named the race) | `consistency.spec.ts` nearest goal vs goals timeline |
| 2026-10-31 | Paces table (assign flow / board lens / cards) showed a 30s 'בינוני' recovery as '30s · ריצה קלה' and a 'מהיר' set as a Daniels pace (3:50); the athlete page showed paces for targets by feel too | `assign-parts-feel-render.test.ts` + `scheduled-step-rows.test.ts` by feel + `workout-blocks.test.ts` recovery by feel reopens |
| 2026-10-31 | Add-goal sheet: buttons felt dead, a pick jumped to the next row, a flick threw the athlete out (vaul dragged from anywhere + rows auto-folded) | `flows.spec.ts` add-goal sheet + `foundation-components.test.ts` handle-only sheet + `goal-time-picker-ui.test.ts` no auto-fold |
| 2026-10-31 | Paces table (assign flow / board lens / cards) showed only the first run of a sequence (PROG 3×(2K@M+2K@HM+2K@T+3m) read "3×2.00 ק"מ@M") and a total without the jog recoveries (23.4 vs the server's 25.6 km) | `assign-parts-sequence-render.test.ts` + `assign-stages.test.ts` sequence + `athlete-estimate.test.ts` jog at easy pace |
| 2026-10-31 | Hill codes hid the jog-down time (`HILL·4×(30s@fast+↓)`), so the athlete could not tell how long to recover; older saved codes now regenerate as `+90s↓` | `workout-code.test.ts` hill jog-down time + liveWorkoutCode old `+↓` + `workout-code-reading.test.ts` `+90s↓` |
| 2026-10-31 | Unplanned run missing from the coach's athlete screen (history opened on "coach workouts" only) | `journeys.spec.ts` unplanned listed + `completed-runs-ui.test.ts` |
| 2026-10-31 | Watch workout run again after its plan was done showed one 15m step instead of two rounds; laps hid their duration on the phone | backend `WorkoutPlannedVsActualMapperTests` watch repeat + golden `fit-workout_written_twice`; `journeys.spec.ts` laps duration |
| 2026-10-31 | Strides showed as a segments row; the owner wants them under the ladder beside warm-up and cool-down, never as segments | `segment-ladder.test.ts` strides never appear |
| 2026-11-01 | The Strides row under the ladder also showed distance, pace and heart rate; the owner wants only "strides" | `segment-ladder.test.ts` strides never appear |
| 2026-10-31 | Library catalog descriptions were saved as coach notes on every assigned workout (one even said 10 km on EASY·7K) and the coach could not edit them on the board | `board-workout-card.test.ts` notes edit on the card + `assign-flow-edit-cell.test.ts` notes start empty, suggestion + approve + back `CreateAssignmentsAsync_WithoutNotes_LeavesTheLibraryNotesAsASuggestion` |
| 2026-10-31 | Assign flow: the tile code was cut at its "@" ("THR 3×(2K") | `assign-flow.test.ts` chipTag brackets + `assign-edit.spec.ts` |
| 2026-10-31 | Assign flow: a set added to one athlete's version was missing from their card and from the table columns | `assign-edit.spec.ts` own version with more reps |
| 2026-10-31 | Assign flow: leaving for a tab and coming Back started the assign again (step 2, edits, days and notes gone) | `flows.spec.ts` left mid-edit (one flow keeps the edited workout) + `assign-edit.spec.ts` Back keeps the edits |
| 2026-10-31 | Assign summary (phone): long athlete names cut with "…" | `assign-edit.spec.ts` summary names in full |
| 2026-10-31 | "Edit for this workout" from a push link named the athlete by e-mail ("עודכן עבור qa.maya@…") | `assign-edit.spec.ts` edit moves the day and names the athlete |
| 2026-11-01 | Add-goal sheet (iPhone): after typing the name and closing the keyboard, ביטול and שמירה stopped responding (vaul's input repositioning left a stale height/bottom on the sheet, so taps landed off the drawn buttons) | `flows.spec.ts` add-goal sheet keyboard open/close + `foundation-components.test.ts` no vaul repositioning |
| 2026-11-01 | "The plan is ready" card/push: one text for everyone ("the workouts are already on your watch", "ready in the app", "0 quality workouts", week range reversed "נוב' 7 – 1", "מהמאמן/ת") instead of each athlete's own week | `flows.spec.ts` plan is ready (preview per athlete, note, edit, athlete Home card) + backend `PlanReadyMessageComposerTests` every dropped sentence + `plan-ready-card.test.ts` "1–7 בנובמבר" |
| 2026-11-01 | Home goal line: the ticks shrank toward the dot instead of the dot moving toward the flag, and jumped from 3 week ticks to 21 day ticks between 22 and 21 days out | `goalsTimeline.test.ts` the horizon ticks stay put (22→21 no jump, the dot moves) + back `StartDate_IsTheDayTheGoalWasSet_InClubTime` |
| 2026-11-01 | Home goal line "looked very bad": the last week was a crowded zone of small gold day ticks next to the week ticks. Now a tick per week over ten days out, and from ten days the line starts over with ten day ticks | `goalsTimeline.test.ts` from ten days out the line starts over + `flows.spec.ts` home goal line weeks then ten days |
| 2026-11-01 | Race-for-approval sheet (coach): a goal time with no distance showed no average pace ("חצי מרתון טבריה" 01:57:00, distance empty), so the coach could not judge the goal | `editSheets.test.ts` without a distance the pace follows the distance the race name implies |
| 2026-10-31 | Proposals board: the long run showed as one of the easy runs ("ארוכה · 26", easy-run target, no tag) in a lighter week / taper / race week, and after a km edit | `week-proposal.test.ts` long run never an easy run (all modes + edited km) + catalog plain long run + `week-autofill-view.test.ts` long ghost shows its code |
| 2026-11-01 | Athletes peek (phone) was hard to close (only the handle), and every sheet or page opened from it (חיזוי, סטטוס, שיבוץ, the athlete page) came back to the bare list instead of the same peek; the athlete page's "שיבוץ אימון" closed onto the board | `athletes-back.spec.ts` peek ✕ + back to the same peek + athlete page flow back, `assign-athlete-link.test.ts` back path only in-app |
| 2026-11-01 | Athletes screen stage 1: three words for one thing ("דורשים תשומת לב"/"תשומת לב"/"לטיפול"), refresh ×2, a Garmin filter chip, the phone header ⋯ hiding payments, a hint line, "טופל" lines, a row ⋯ unlike the peek and edit/select/delete in the peek | `athletes-stage1.spec.ts` header + row ⋯ order + peek actions + reason chip link, `parity.spec.ts` payments tab + select-all in the selection bar, `coachGlass.test.ts` "בהפסקה" filter |
| 2026-11-01 | Athletes screen stage 2: the computer roster had no ring, no trend and no next workout, the week arrows sat far from the week they change, the group took a column, unpaid was only in the payments tab, and the filters were lost on back from an athlete | `athletes-stage2.spec.ts` default columns + week arrows in the "השבוע" header + "הבא"/"לא מתוכנן" + phone peek "הבא" + filters kept in the link on back, `athletesScreen.test.ts` columns v2 + `formatNextWorkout`, back `NextWorkout_IsTheFirstStillToRunFromToday` |
| 2026-11-01 | Planned vs done on the athlete page took 12 calls (one per week) and the phone peek showed only 4 weeks of done km; now 13 weeks planned against done from one call, a tapped week reads its kilometres, the peek still opens without scrolling | `planned-vs-done.spec.ts` 13 bars, one call, tapped week line, peek no-scroll + `plannedVsDoneWeeks.test.ts` |
| 2026-11-01 | The goal-time wheels (race, profile goals, onboarding, forecast "זמן אחר") jumped while scrolling, fought the sheet drag and were slow to reach a time; replaced by a timer keypad on the phone and a typed field with arrows on the computer, 75 minutes cannot be confirmed | `goal-time.spec.ts` keypad 4530→0:45:30 + ⌫ + 0:75:00 refused (phone), 14500→1:45:00 + ↑/⇧↓ (computer), `durationParts.test.ts` + `goal-time-picker-ui.test.ts` |
| 2026-11-01 | iPhone: pressing ⌫ on the goal-time keypad typed 9 — the "דקות ושניות עד 59" line appeared above the open keypad mid-typing (0:00:75 on the way to 7500) and pushed every key a row down | `goal-time.spec.ts` ⌫ keeps its place through 0:00:75, `goal-time-picker-ui.test.ts` reserved message line inside the keypad |
| 2026-11-01 | The board workout card was two lists in no order with "הצגה ברשימה" in it and a chevron on the toggles, its paces table repeated the athlete's name and a "12.1 → 12.1" week line under "הקצבים של X", and the phone focused day read only "2" | `card-actions.spec.ts` one list in order + הסרה alone last + no הצגה ברשימה + no name/→ in the paces + phone focused day "d/m", `board-workout-card.test.ts` order + toggles without chevron, `assignment-board.test.ts` `dayMonth` |
| 2026-11-01 | A fartlek recovery at medium effort (FRTK·20×(1m@fast/1m)) read "1m מנוחה" beside "בינוני" in the step list, and the chart caption said "1m מנוחות"; a float now reads "1m" with its feel, only real rests say מנוחה | `float-not-rest.spec.ts` step list has בינוני and no מנוחה, `scheduled-step-rows.test.ts` feel row without Rest, `structure-motif.test.ts` `describeRests` "1m Medium" |
