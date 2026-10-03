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
    assert.match(preview, /04:48 \/km/);
    assert.match(renderToStaticMarkup(createElement(RunAveragePace, { steps: [step('cooldown')] })), /—/);
    assert.match(renderToStaticMarkup(createElement(RunAveragePace, { steps: [step('run', 'Easy')] })), /—/);
    const row = (base10kPaceSeconds: number | null, workoutSteps = steps) => createElement(AthleteEstimateBreakdown, {
      steps: workoutSteps, base10kPaceSeconds, expanded: false, onToggle: () => {},
      name: 'Example athlete', summary: '02:00:00 · 20.00 km',
    });
    const scheduled = renderToStaticMarkup(row(null));
    assert.match(scheduled, /aria-expanded="false"/);
    assert.match(scheduled, /04:48 \/km/);
    assert.doesNotMatch(scheduled, /Estimated step breakdown/);
    const group = renderToStaticMarkup(createElement('div', null,
      row(300, [step('run', 'Easy')]), row(360, [step('run', 'Easy')])));
    assert.equal((group.match(/Average Run pace:/g) || []).length, 2);
    assert.match(group, /05:00 \/km/);
    assert.match(group, /06:00 \/km/);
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
  assert.match(templates, /<RunAveragePace steps=\{form.steps\}/);
  for (const source of [planned, read('PlanningAssignments.tsx')]) {
    assert.match(source, /EstimateRows.map\(\(row\) => \(\s*<AthleteEstimateBreakdown/);
    assert.match(source, /base10kPaceSeconds=\{row.base10kPaceSeconds\}/);
  }
});
