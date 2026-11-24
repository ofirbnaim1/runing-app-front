import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('saving a Library workout stays on the Library and offers "Schedule now"', () => {
  const library = read('src/app/screens/PlanningTemplates.tsx');

  // No hand-off to Planned Workouts and no planned copy.
  assert.equal(library.includes('/planning/planned-workouts'), false);
  assert.equal(library.includes('scheduleTemplateId'), false);
  assert.equal(library.includes('createPlannedWorkout'), false);
  assert.match(library, /await loadTemplates\(\);\s*setSavedTemplate\(saved\);/);
  // Besides "Assign" (on to the assign flow), the only navigations clear one-shot router state
  // ("New workout", a board card's Edit / Duplicate).
  assert.equal(library.split('navigate(').length - library.split('navigate(assignPathFromLibrary(').length, 2);
  assert.equal(library.split('{ replace: true, state: null }').length - 1, 2);
  assert.match(library, /navigate\(`\$\{location\.pathname\}\$\{location\.search\}`, \{ replace: true, state: null \}\)/);

  // Confirmation with the action that opens the assign flow for that workout.
  assert.match(library, /data-testid="library-saved-notice"/);
  assert.match(library, /Saved “\{name\}” to your Library\./);
  assert.match(library, /onClick=\{\(\) => openSchedule\(savedTemplate\)\}>\s*<CalendarPlus aria-hidden=\"true\" \/>\s*\{t\('Schedule now'\)\}/);
  assert.match(library, /aria-label=\{t\('Dismiss'\)\} onClick=\{\(\) => setSavedTemplate\(null\)\}/);
});

test('a new Library workout saves in one step, with the summary as its preview', () => {
  const library = read('src/app/screens/PlanningTemplates.tsx');

  assert.equal(library.includes('Preview workout'), false);
  assert.equal(library.includes('Confirm and create'), false);
  const builder = read('src/app/components/planning/WorkoutBuilderDialog.tsx');
  assert.match(library, /saveLabel=\{editing \? t\('Save workout'\) : t\('Save to Library'\)\}/);
  assert.match(builder, /\{saving \? t\('Saving\.\.\.'\) : saveLabel\}/);
  assert.match(builder, /<WorkoutSummaryPanel steps=\{value\.steps\} className="lg:self-start">\s*<RunAveragePace steps=\{value\.steps\} \/>/);
});

test('every Library card opens the one assign flow at עריכה with that workout', () => {
  const library = read('src/app/screens/PlanningTemplates.tsx');

  // One way into the flow for every kind of row (saved, built-in, blank).
  assert.match(library, /const assignFromLibrary = \(source: RailSource\) => navigate\(assignPathFromLibrary\(location\.search/);
  // Computer (owner 2026-11-23): a click opens a quick look first; "Schedule workout" there opens the flow.
  // The phone and a blank "new workout" go straight to the flow.
  assert.match(library, /if \(!phone && !source\.blank && source\.steps\.length > 0\) \{ setQuickLook\(source\); return; \}\s*assignFromLibrary\(source\);/);
  assert.match(library, /<BottomSheet\s+side\s+open=\{Boolean\(quickLook\)\}/);
  assert.match(library, /data-testid="library-quick-look-assign"\s+onClick=\{\(\) => assignFromLibrary\(quickLook\)\}/);
  assert.equal(/>\s*Assign\s*</.test(library), false);
  assert.equal(library.includes('ScheduleWorkoutDialog'), false);
  // The link keeps the athlete and day the Library was opened for.
  assert.match(library, /const openSchedule = \(template: WorkoutTemplate\) => \{\s*setSavedTemplate\(null\);\s*navigate\(assignPathFromLibrary\(location\.search, \{ templateId: template\.templateId \}\)\);/);
  // Athletes and groups load with the Library (the athlete line, the families); a roster failure does not hide the list.
  assert.match(library, /Promise\.allSettled\(\[\s*getWorkoutTemplates\(clubId\),\s*getPlanningAthletes\(clubId\),\s*getPlanningGroups\(clubId\),\s*\]\)/);
  // "New workout" links open the builder.
  assert.match(library, /if \(!wantsNewLibraryWorkout\(location\.state\)\) return;\s*openCreate\(\);/);
});
