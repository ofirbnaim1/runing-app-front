import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('the coach preview renders Run-only pace', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { RunAveragePace } = await server.ssrLoadModule('/src/app/components/planning/RunAveragePace.tsx');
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
  } finally {
    await server.close();
  }
});

test('both scheduling entry points and pre-scheduling previews use the shared metric', () => {
  const read = (name: string) => readFileSync(resolve('src/app/screens', name), 'utf8');
  const templates = read('PlanningTemplates.tsx');
  // The Library builder (shared with the per-athlete edit) shows the same metric.
  const builder = readFileSync(resolve('src/app/components/planning/WorkoutBuilderDialog.tsx'), 'utf8');
  assert.match(builder, /<RunAveragePace steps=\{value.steps\}/);
  assert.match(templates, /<WorkoutBuilderDialog/);
  // Scheduling previews all go through the one assign flow (Library, Scheduled workouts, Athletes): its review step
  // estimates the workout for each athlete.
  const review = readFileSync(resolve('src/app/components/coach-board/AssignFlowReview.tsx'), 'utf8');
  assert.match(review, /const estimate = estimateWorkoutForAthlete\(steps, context\);/);
  for (const source of [templates, read('PlanningAssignments.tsx')]) {
    assert.doesNotMatch(source, /ScheduleWorkoutDialog/);
    assert.match(source, /navigate\((buildAssignFlowPath|assignPathFromLibrary)\(/);
    assert.doesNotMatch(source, /<AthleteEstimateBreakdown/);
  }
});
