import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('the plan builder renders every week with seven day cells, phase pickers and totals', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { TrainingPlanBuilder } = await server.ssrLoadModule('/src/app/components/planning/TrainingPlanBuilder.tsx');
    const state = await server.ssrLoadModule('/src/app/components/planning/training-plan-state.ts');
    const templates = [{
      templateId: 'easy', name: 'Easy 8K', notes: '', code: 'EZ · 8K', version: 1, status: 'active',
      createdAt: '', updatedAt: '',
      steps: [{ stepKey: 's', stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 8, durationUnit: 'km', plannedNotes: '', repeatCount: null, children: [] }],
    }];
    let draft = { ...state.emptyPlanDraft(), name: 'My 10K', weeks: 3 };
    draft = state.addPlanItem(draft, 1, 2, { kind: 'template', templateId: 'easy' });
    draft = state.updatePlanItem(draft, draft.items[0].itemId, { isKeySession: true });
    draft = state.addPlanItem(draft, 2, 2, { kind: 'template', templateId: 'missing' });

    const markup = renderToStaticMarkup(createElement(TrainingPlanBuilder, {
      draft, onChange: () => {}, templates, folders: [], saving: false, error: '', dirty: false,
      onSave: () => {}, onBack: () => {}, onApply: () => {},
    }));

    assert.match(markup, /data-testid="training-plan-builder"/);
    for (const week of [1, 2, 3]) {
      assert.match(markup, new RegExp(`data-testid="plan-week-${week}"`));
      for (let day = 0; day < 7; day += 1) assert.match(markup, new RegExp(`data-testid="plan-cell-${week}-${day}"`));
    }
    assert.doesNotMatch(markup, /data-testid="plan-week-4"/);
    assert.match(markup, /Easy 8K/);
    assert.match(markup, /Workout no longer in the Library/);
    assert.match(markup, /Phase of week 1/);
    assert.match(markup, /aria-expanded="true"/);
    assert.match(markup, /aria-expanded="false"/);
    assert.match(markup, /data-testid="plan-totals"/);
    // The mobile accordion keeps closed weeks hidden below lg; desktop always shows them.
    assert.match(markup, /hidden min-w-0 flex-col gap-3 lg:flex/);
    // A saved, clean plan can be applied; an unsaved one cannot yet.
    assert.doesNotMatch(markup, /Apply to athletes/);
    const saved = renderToStaticMarkup(createElement(TrainingPlanBuilder, {
      draft: { ...draft, planId: 'p1', version: 1 }, onChange: () => {}, templates, folders: [], saving: false, error: '', dirty: false,
      onSave: () => {}, onBack: () => {}, onApply: () => {},
    }));
    assert.match(saved, /Apply to athletes/);
  } finally {
    await server.close();
  }
});
