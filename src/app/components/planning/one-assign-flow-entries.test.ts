import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

// One assign flow (2026-10-31): the schedule dialog is gone, and every "שיבוץ" opens the flow.
test('the schedule dialog is gone: the Library, the athletes, the workouts screen and older workouts open the flow', () => {
  assert.equal(existsSync(resolve('src/app/components/planning/ScheduleWorkoutDialog.tsx')), false);
  for (const file of ['screens/PlanningTemplates.tsx', 'screens/PlanningAthletes.tsx', 'screens/PlanningAssignments.tsx', 'components/planning/LegacyPlannedSection.tsx']) {
    const source = read(`src/app/${file}`);
    assert.doesNotMatch(source, /ScheduleWorkoutDialog/, file);
    assert.match(source, /navigate\((buildAssignFlowPath|assignPathFromLibrary)\(/, file);
  }
});

test('the athletes list and the workouts screen open the flow at בחירה, and closing it comes back', () => {
  const roster = read('src/app/screens/PlanningAthletes.tsx');
  // The selected athletes, or the peek's one athlete.
  assert.match(roster, /navigate\(buildAssignFlowPath\(\{ athleteIds: selectedList, from: 'athletes' \}\)\)/);
  // The peek's (or a row's) one athlete: the flow comes back to the screen as it was, the peek still open.
  assert.match(roster, /navigate\(buildAssignFlowPath\(\{ athleteId, from: 'athletes', back: rosterBack\(searchParams\.toString\(\)\)\.to \}\)\)/);
  assert.match(read('src/app/components/coach-board/CoachBoard.tsx'), /if \(idx > 0\) navigate\(-1\); else navigate\(assignPreset\.back, \{ replace: true \}\);/);
  assert.match(read('src/app/components/coach-board/CoachBoard.tsx'), /else if \(assignPreset\?\.from === 'athletes'\) navigate\('\/planning\/athletes'\);/);
  // The filtered athlete, and the picked day on the week view.
  const scheduled = read('src/app/screens/PlanningAssignments.tsx');
  assert.match(scheduled, /navigate\(buildAssignFlowPath\(\{ week: weekStart, athleteId, date: activeView === 'athletes' \? selectedDate : undefined \}\)\)/);
});

test('older planned workouts live at the bottom of the Library; "שיבוץ" copies one into the Library and opens the flow', () => {
  const legacy = read('src/app/components/planning/LegacyPlannedSection.tsx');
  assert.match(legacy, /const saved = await createWorkoutTemplate\(\{/);
  assert.match(legacy, /if \(assign\) navigate\(buildAssignFlowPath\(\{ templateId: saved\.templateId, from: 'library' \}\)\);/);
  assert.match(legacy, /onClick=\{\(\) => void saveToLibrary\(planned, true\)\}\s+data-testid="legacy-planned-assign"/);
  // Like the copy, only a block workout (the editor builds blocks).
  assert.match(legacy, /\{isBlockWorkout\(planned\.steps\) \? \(\s*<>\s*<button/);
  // No schedule form or preview of its own.
  assert.equal(legacy.includes('previewPlannedWorkoutAssignments'), false);
  assert.equal(legacy.includes('postSchedule'), false);
  assert.equal(legacy.includes('scheduleTemplateId'), false);
  // The old screen and its route are gone: the path redirects to the Library.
  assert.equal(existsSync(resolve('src/app/screens/PlanningPlannedWorkouts.tsx')), false);
  assert.match(read('src/app/screens/PlanningTemplates.tsx'), /<LegacyPlannedSection/);
});
