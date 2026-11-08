import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('the roster selects athletes and acts on all of them from a bulk bar', () => {
  const roster = read('src/app/screens/PlanningAthletes.tsx');
  // A checkbox per row (table and cards) and one for everyone shown.
  assert.equal(roster.match(/aria-label=\{t\('Select \{name\}', \{ name: row\.name \}\)\}/g)?.length, 1);
  // On the phone a long press starts the selection and a tap then toggles the row.
  assert.match(read('src/app/components/coach/AthletesMobile.tsx'), /useLongPress\(onStartSelect\)/);
  assert.match(roster, /onStartSelect=\{\(athleteId\) => setSelectedIds/);
  assert.match(roster, /aria-label=\{t\('Select all athletes shown'\)\}/);
  assert.match(roster, /input\.indeterminate = headerSelection === 'some'/);
  // "n selected · Schedule workout · Add to group · Clear"
  assert.match(roster, /\{describeSelectedCount\(selectedIds\.size\)\}/);
  for (const label of ["t('Schedule workout')", "t('Add to group')", "t('Clear')"]) assert.ok(roster.includes(label), label);
  // Schedule: the one assign flow, opened on the selected athletes, or on one athlete from the phone peek.
  assert.equal(roster.includes('ScheduleWorkoutDialog'), false);
  assert.match(roster, /onClick=\{openBulkSchedule\}/);
  assert.match(roster, /buildAssignFlowPath\(\{ athleteIds: selectedList, from: 'athletes' \}\)/);
  // Add to group: the existing groups API, old groups first.
  assert.match(roster, /planAddToGroup\(groups, groupTargetId, selectedList\)/);
  assert.match(roster, /await updatePlanningGroup\(update\.groupId, \{/);
});

test('the roster speaks plainly: no S3 or backend logs', () => {
  const roster = read('src/app/screens/PlanningAthletes.tsx');
  assert.doesNotMatch(roster, /S3|backend logs|persisted image URL/);
  assert.match(roster, /title=\{t\('Athletes'\)\}/);
  assert.doesNotMatch(roster, /Planning Athletes/);
});

test('the text under an athlete name wraps instead of clipping, and "Schedule workouts" opens the scheduling screen on that athlete', () => {
  const roster = read('src/app/screens/PlanningAthletes.tsx');
  assert.doesNotMatch(roster, /<span className="g-small[^"]*truncate[^"]*">\{meta \|\| row\.email\}/);
  assert.doesNotMatch(roster, /className="g-small truncate text-partial"/);
  assert.match(roster, /<ReasonChipLink flags=\{rosterReasonFlags\(row\.flags\)\}/);
  const attention = read('src/app/utils/needsAttention.ts');
  assert.match(attention, /\/planning\/assignments\?athleteId=\$\{id\}/);
});
