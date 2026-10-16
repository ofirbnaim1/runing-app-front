import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('coach preview and scheduled athlete summaries render Run-only pace', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { RunAveragePace } = await server.ssrLoadModule('/src/app/components/planning/RunAveragePace.tsx');
    const { AthleteEstimateBreakdown } = await server.ssrLoadModule('/src/app/components/planning/AthleteEstimateBreakdown.tsx');
    const step = (stepType = 'run', plannedNotes = '5:00', durationValue = 2) => ({
      stepKey: `${stepType}-${plannedNotes}`, stepType, plannedNotes, durationValue,
      advancementType: 'automatic', durationKind: 'distance', durationUnit: 'km', repeatCount: null, children: [],
    });
    const steps = [step(), step('run', '4:50', 3), step('run', '4:45', 9), step('warmup', '10:00', 20)];
    const preview = renderToStaticMarkup(createElement(RunAveragePace, { steps }));
    assert.match(preview, /Average Run pace:/);
    assert.match(preview, /4:48\u00a0\/km/);
    assert.match(renderToStaticMarkup(createElement(RunAveragePace, { steps: [step('cooldown')] })), /—/);
    assert.match(renderToStaticMarkup(createElement(RunAveragePace, { steps: [step('run', 'Easy')] })), /—/);
    const row = (base10kPaceSeconds: number | null, workoutSteps = steps) => createElement(AthleteEstimateBreakdown, {
      steps: workoutSteps, base10kPaceSeconds, expanded: false, onToggle: () => {},
      name: 'Example athlete', summary: '02:00:00 · 20.00 km',
    });
    const scheduled = renderToStaticMarkup(row(null));
    assert.match(scheduled, /aria-expanded="false"/);
    assert.match(scheduled, /4:48\u00a0\/km/);
    assert.doesNotMatch(scheduled, /Estimated step breakdown/);
    const group = renderToStaticMarkup(createElement('div', null,
      row(300, [step('run', 'Easy')]), row(360, [step('run', 'Easy')])));
    assert.equal((group.match(/Average Run pace:/g) || []).length, 2);
    assert.match(group, /5:00\u00a0\/km/);
    assert.match(group, /6:00\u00a0\/km/);

    const vdotStep = {
      ...step('run', 'vdot_marathon', 2), targetKind: 'vdot_marathon',
      resolvedDisplayText: 'Marathon', resolvedPaceSecondsPerKm: 275,
      resolvedHeartRateBpm: null, effortLabel: 'Marathon', isNumericComparable: true, stepEstimate: null,
    };
    const vdot = renderToStaticMarkup(createElement(AthleteEstimateBreakdown, {
      steps: [vdotStep], base10kPaceSeconds: null, expanded: true, onToggle: () => {},
      name: 'Example athlete', summary: '09:10 · 2.00 km',
    }));
    assert.match(vdot, /Marathon</);
    assert.match(vdot, />VDOT</);
    assert.match(vdot, /4:35\u00a0\/km/);
    assert.doesNotMatch(vdot, />vdot_marathon</);

    const unavailableVdot = renderToStaticMarkup(createElement(AthleteEstimateBreakdown, {
      steps: [{ ...vdotStep, resolvedPaceSecondsPerKm: null }], base10kPaceSeconds: null,
      expanded: true, onToggle: () => {}, name: 'Example athlete', summary: 'Estimate unavailable',
    }));
    assert.match(unavailableVdot, /Pace unavailable/);
  } finally {
    await server.close();
  }
});

test('both scheduling entry points and pre-scheduling previews use the shared metric', () => {
  const read = (name: string) => readFileSync(resolve('src/app/screens', name), 'utf8');
  const planned = read('PlanningPlannedWorkouts.tsx');
  const templates = read('PlanningTemplates.tsx');
  assert.match(planned, /<RunAveragePace steps=\{form.mode === 'library' && libraryBehavior === 'use_as_is'/);
  assert.match(planned, /template\.templateId === form.sourceTemplateId\)\?\.steps \?\? \[\]/);
  // The Library builder (shared with the per-athlete edit) shows the same metric.
  const builder = readFileSync(resolve('src/app/components/planning/WorkoutBuilderDialog.tsx'), 'utf8');
  assert.match(builder, /<RunAveragePace steps=\{value.steps\}/);
  assert.match(templates, /<WorkoutBuilderDialog/);
  // Scheduling previews all go through the one schedule dialog (Library, Scheduled Workouts and Planned Workouts).
  const dialog = readFileSync(resolve('src/app/components/planning/ScheduleWorkoutDialog.tsx'), 'utf8');
  assert.match(dialog, /estimateRows.map\(\(row\) => \(\s*<AthleteEstimateBreakdown/);
  assert.match(dialog, /base10kPaceSeconds=\{row.base10kPaceSeconds\}/);
  assert.match(dialog, /previewPlannedWorkoutAssignments/);
  assert.match(dialog, /previewWorkoutTemplateAssignments/);
  assert.match(dialog, /steps=\{row.steps\}/);
  for (const source of [planned, templates, read('PlanningAssignments.tsx')]) {
    assert.match(source, /<ScheduleWorkoutDialog/);
    assert.doesNotMatch(source, /<AthleteEstimateBreakdown/);
  }
});
