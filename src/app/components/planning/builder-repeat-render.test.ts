import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { createDefaultRepeatBlock } from './repeat-block.ts';

const starter = {
  stepKey: 'starter',
  stepType: 'run',
  advancementType: 'automatic',
  durationKind: 'time',
  durationValue: 60,
  durationUnit: 'seconds',
  plannedNotes: '',
  repeatCount: null,
  children: [],
};

test('a repeat block is edited inline: count, run distance and recovery', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { BasicWorkoutStepEditor } = await server.ssrLoadModule('/src/app/components/planning/BasicWorkoutStepEditor.tsx');
    const markup = renderToStaticMarkup(createElement(BasicWorkoutStepEditor, {
      steps: [createDefaultRepeatBlock()],
      onChange: () => {},
    }));

    assert.match(markup, /data-testid="repeat-quick-editor"/);
    assert.match(markup, /<input[^>]*aria-label="Repeats, step 1" value="6"\/>/);
    assert.match(markup, /<input[^>]*aria-label="Run distance \(m\), step 1" value="800"\/>/);
    assert.match(markup, /<input[^>]*aria-label="Recovery distance \(m\), step 1" value="400"\/>/);
    assert.match(markup, />m run</);
    assert.match(markup, />m recovery</);
    // Inline fields use the 44px field height.
    assert.equal((markup.match(/<input[^>]*class="g-input h-11[^"]*w-\[(4|5)\.5rem\]/g) || []).length, 3);
    // The block header reads like the session; the old separate count field is gone.
    assert.match(markup, /6 × \(800 m run \+ 400 m recovery\)/);
    assert.doesNotMatch(markup, />Repeat count</);
    assert.match(markup, />Add repeat block</);
  } finally {
    await server.close();
  }
});

test('the builder summary marks totals that leave steps out with ≈', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { WorkoutSummaryPanel, formatWorkoutMeta } = await server.ssrLoadModule('/src/app/components/planning/WorkoutStructureBar.tsx');
    const block = createDefaultRepeatBlock();

    const exact = renderToStaticMarkup(createElement(WorkoutSummaryPanel, { steps: [block] }));
    assert.match(exact, />7\.2<span class="g-unit ms-1">km<\/span>/);
    assert.doesNotMatch(exact, /≈/);

    const partial = renderToStaticMarkup(createElement(WorkoutSummaryPanel, { steps: [starter, block] }));
    // Like the workout code, the timed starter step counts at an estimated pace.
    const distance = Number(partial.match(/data-approximate="true">≈ (\d+\.\d)<span class="g-unit ms-1">km<\/span>/)?.[1]);
    assert.ok(distance > 7.2);
    assert.match(partial, /Timed steps count in the distance at an estimated pace, as in the workout code\./);
    assert.match(partial, /≈ means some steps have no pace yet, so they are left out of that total\./);

    assert.match(formatWorkoutMeta([block]), /^7\.2\d?\s+km · 12 steps$/);
    assert.match(formatWorkoutMeta([starter, block]), /^≈ 7\.2\d?\s+km · ≈ \S+ · 13 steps$/);
  } finally {
    await server.close();
  }
});
