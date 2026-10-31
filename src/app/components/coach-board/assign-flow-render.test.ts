import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('the assign flow has no workout browser: it opens on the athletes with its workout, a board day "+" names the day and saves at once', async () => {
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
      onUsed: () => {},
      weekPlan: () => null,
      onPickWorkout: () => {},
      notify: () => {},
      onClose: () => {},
      layout: 'page',
    };

    const flow = renderToStaticMarkup(createElement(AssignFlow, { ...base, preset: { templateId: 't1', cellKey: '', athleteId: '', date: '' } }));
    assert.doesNotMatch(flow, /data-testid="family-browser"/);
    assert.match(flow, /<li class="g-af-step is-current">[\s\S]*?Athletes/);
    assert.match(flow, /Date/);
    assert.doesNotMatch(flow, /data-testid="assign-flow-for"/);

    const direct = renderToStaticMarkup(createElement(AssignFlow, { ...base, preset: { templateId: 't1', cellKey: '', athleteId: 'a2', date: '2026-10-27' } }));
    assert.match(direct, /data-testid="assign-flow-for"/);
    // No date step: the athlete's day is already chosen.
    assert.doesNotMatch(direct, /<b>Date<\/b>/);
  } finally {
    await server.close();
  }
});
