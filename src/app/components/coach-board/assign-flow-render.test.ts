import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('one assign flow in 4 steps: a Library workout opens at "עריכה", a board day "+" opens at "בחירה" and names the athlete and day', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { AssignFlow } = await server.ssrLoadModule('/src/app/components/coach-board/AssignFlow.tsx');
    const template = {
      templateId: 't1', name: 'Easy 8K', workoutType: 'Easy', code: 'ESY · 8K@E', steps: [{ stepType: 'Run', durationType: 'Distance', durationValue: 8000, intensity: 'Active' }],
    };
    const base = {
      owner: { clubId: 'c', coachEmail: 'coach@x' },
      weekStart: '2026-10-25',
      today: '2026-10-25',
      onWeekChange: () => {},
      athletes: [{ athleteId: 'a1', name: 'Dana', email: 'd@x' }, { athleteId: 'a2', name: 'Noa', email: 'n@x' }],
      groups: [],
      assignments: [],
      onAssignmentsChange: () => {},
      templates: [template],
      folders: [],
      pace: { anchors: null },
      onUsed: () => {},
      weekPlan: () => null,
      notify: () => {},
      onClose: () => {},
      layout: 'page',
    };

    const none = { templateId: '', cellKey: '', newType: '', athleteId: '', date: '', from: '' };
    const flow = renderToStaticMarkup(createElement(AssignFlow, { ...base, preset: { ...none, templateId: 't1' } }));
    assert.doesNotMatch(flow, /data-testid="family-browser"/);
    // בחירה · עריכה · ספורטאים · תאריך, the Library workout open at "עריכה" for everyone checked next.
    for (const label of ['Choice', 'Edit', 'Athletes', 'Date']) assert.match(flow, new RegExp(`<b>${label}</b>`));
    assert.match(flow, /<li class="g-af-step is-current">(?:(?!<\/li>)[\s\S])*?<b>Edit<\/b>/);
    assert.match(flow, /data-testid="assign-flow-edit-step"/);
    assert.match(flow, /data-testid="assign-flow-scope">For everyone you check in the next step</);
    assert.doesNotMatch(flow, /data-testid="assign-flow-for"/);
    // No history yet: "חזרה" exits, so there is no ✕ beside it.
    assert.doesNotMatch(flow, /data-testid="assign-flow-close"/);
    assert.match(flow, /data-testid="assign-flow-back"/);

    // A board day "+": the athlete and day are named, the coach starts at "בחירה" and cannot skip ahead.
    const direct = renderToStaticMarkup(createElement(AssignFlow, { ...base, preset: { ...none, athleteId: 'a2', date: '2026-10-27' } }));
    assert.match(direct, /data-testid="assign-flow-for"/);
    assert.match(direct, /<li class="g-af-step is-current">(?:(?!<\/li>)[\s\S])*?<b>Choice<\/b>/);
    assert.match(direct, /class="g-af-pick-for[^"]*">Choose a workout for Noa/);
    assert.match(direct, /disabled=""[^>]*data-testid="assign-flow-step-2"/);
    assert.doesNotMatch(direct, /data-testid="assign-flow-next"/);
  } finally {
    await server.close();
  }
});
