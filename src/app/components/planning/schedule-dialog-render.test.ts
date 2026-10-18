import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { createDefaultRepeatBlock } from './repeat-block.ts';
import { createScheduleForm, scheduleSourceFromTemplate } from './schedule-dialog-state.ts';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

const athletes = [
  { athleteId: 'a1', displayName: 'Dana Levi', email: 'dana@example.com', base10kPaceSeconds: 300 },
  { athleteId: 'a2', displayName: 'Noa Cohen', email: 'noa@example.com', base10kPaceSeconds: null },
];
const groups = [{ groupId: 'g1', name: 'Track group', memberAthleteIds: ['a1', 'a2'], memberCount: 2 }];
const source = scheduleSourceFromTemplate({ templateId: 't1', name: '6 × 800', steps: [createDefaultRepeatBlock()] });

test('the schedule panel: day, who, preview — with the athlete from the link already chosen', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { ScheduleWorkoutPanel, ScheduleDonePanel } = await server.ssrLoadModule('/src/app/components/planning/ScheduleWorkoutDialog.tsx');
    const render = (props: Record<string, unknown>) => renderToStaticMarkup(createElement(ScheduleWorkoutPanel, {
      form: createScheduleForm({ workoutId: 't1', scheduledDate: '2026-10-16', athleteId: 'a2' }),
      onFormChange: () => {},
      source,
      athletes,
      groups,
      recipientSummary: 'Noa Cohen',
      estimateRows: [],
      expandedAthleteIds: new Set(),
      onToggleEstimate: () => {},
      today: '2026-10-15',
      ...props,
    }));

    const markup = render({});
    // Day picker: the week of the chosen day, Sunday first, the chosen day checked.
    assert.match(markup, /data-testid="day-picker"/);
    assert.match(markup, /<legend class="g-field-label mb-2">Day<\/legend>/);
    assert.match(markup, /Oct 11 – 17/);
    assert.match(markup, /role="radio" aria-checked="true" aria-label="Fri, Oct 16"/);
    assert.match(markup, /aria-label="Thu, Oct 15 \(today\)"/);
    assert.equal((markup.match(/class="flex min-h-14 /g) || []).length, 7);
    // Touch sizes: day buttons borrow the dialog padding on phones; "Schedule for" uses 44px options.
    assert.match(markup, /class="-mx-2 grid min-w-0 grid-cols-7 gap-0\.5 sm:mx-0 sm:gap-1" role="radiogroup" aria-label="Day"/);
    assert.match(markup, /role="radiogroup" aria-label="Schedule for" class="g-seg g-seg-touch self-start"/);
    // Who: one athlete mode with the preselected athlete.
    assert.match(markup, /role="combobox"[^>]*>\s*<span class="[^"]*">Noa Cohen<\/span>/);
    // Preview tile.
    assert.match(markup, /data-testid="schedule-preview"/);
    assert.match(markup, /Fri, Oct 16/);
    assert.match(markup, /Noa Cohen/);
    // No workout picker when the workout is known; the Library picker when it is not.
    assert.doesNotMatch(markup, /Choose from your Library/);
    const picker = render({ source: null, workoutOptions: [source], form: createScheduleForm({ scheduledDate: '2026-10-16' }) });
    assert.match(picker, /role="combobox"[^>]*><span class="[^"]*">Choose from your Library<\/span>/);
    assert.match(render({ form: { ...createScheduleForm({ scheduledDate: '2026-10-16' }), mode: 'group' } }), /Track group/);
    assert.match(render({ athletes: [] }), /No athletes yet\./);

    const done = renderToStaticMarkup(createElement(ScheduleDonePanel, {
      workoutName: '6 × 800', summary: 'Noa Cohen · Fri, Oct 16', sendableCount: 1, notice: null,
    }));
    assert.match(done, /data-testid="schedule-done"/);
    assert.match(done, /Noa Cohen · Fri, Oct 16/);
    assert.match(done, /Send it to Garmin now, or later from Scheduled workouts\./);
  } finally {
    await server.close();
  }
});

test('the dialog routes Library workouts to the template endpoints and old ones to planned endpoints', () => {
  const dialog = read('src/app/components/planning/ScheduleWorkoutDialog.tsx');
  assert.match(dialog, /source\.kind === 'template'/);
  assert.match(dialog, /previewWorkoutTemplateAssignments\(source\.id, payload\)/);
  assert.match(dialog, /assignWorkoutTemplate\(source\.id, payload\)/);
  assert.match(dialog, /previewPlannedWorkoutAssignments\(source\.id, payload\)/);
  assert.match(dialog, /assignPlannedWorkout\(source\.id, payload\)/);
  // Each opening starts on today (or the given day) with the given athlete.
  assert.match(dialog, /createScheduleForm\(\{\s*workoutId: source\?\.id \?\? '',\s*scheduledDate: initialDate \|\| today,\s*athleteId: initialAthleteId \?\? '',/);
  // The done step keeps the Garmin send with coach wording; no separate post-schedule dialog.
  assert.match(dialog, /'Workout scheduled\.'/);
  assert.match(dialog, /'Later'/);
  assert.match(dialog, /'Send to Garmin now'/);
  assert.match(dialog, /'Send all to Garmin'/);
  assert.match(dialog, /message: describeCoachDeliveryFailure\(response\.lastDeliveryErrorCode\)\.label/);
  assert.equal(dialog.includes('response.error ||'), false);
  assert.equal(dialog.split('<Dialog ').length - 1, 1);
});

test('older planned workouts live at the bottom of the Library and schedule through the same dialog', () => {
  const legacy = read('src/app/components/planning/LegacyPlannedSection.tsx');
  assert.match(legacy, /<ScheduleWorkoutDialog\s+open=\{Boolean\(scheduleTarget\)\}/);
  assert.match(legacy, /source=\{scheduleTarget \? scheduleSourceFromPlanned\(scheduleTarget\) : null\}/);
  // No second schedule form, no post-schedule dialog and no copy made from a Library workout.
  assert.equal(legacy.includes('previewPlannedWorkoutAssignments'), false);
  assert.equal(legacy.includes('postSchedule'), false);
  assert.equal(legacy.includes('scheduleTemplateId'), false);
  // The old screen and its route are gone: the path redirects to the Library.
  assert.equal(existsSync(resolve('src/app/screens/PlanningPlannedWorkouts.tsx')), false);
  assert.match(read('src/app/screens/PlanningTemplates.tsx'), /<LegacyPlannedSection/);
});
