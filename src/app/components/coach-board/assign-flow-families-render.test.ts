import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('the assign flow: step 1 is the families browser; an easy-run cell from the Library opens step 2 as a board run', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { AssignFlow } = await server.ssrLoadModule('/src/app/components/coach-board/AssignFlow.tsx');
    const forms = await server.ssrLoadModule('/src/app/components/planning/workout-catalog-forms.ts');
    const catalog = await server.ssrLoadModule('/src/app/components/planning/workout-catalog.ts');
    const base = {
      owner: { clubId: 'c', coachEmail: 'coach@x' },
      weekStart: '2026-10-25',
      today: '2026-10-25',
      onWeekChange: () => {},
      athletes: [{ athleteId: 'a1', name: 'Dana', email: 'd@x' }, { athleteId: 'a2', name: 'Noa', email: 'n@x' }],
      groups: [],
      assignments: [],
      onAssignmentsChange: () => {},
      templates: [],
      folders: [],
      favorites: new Set<string>(),
      onUsed: () => {},
      weekPlan: () => null,
      onNewWorkout: () => {},
      notify: () => {},
      onClose: () => {},
      layout: 'page',
    };

    const first = renderToStaticMarkup(createElement(AssignFlow, base));
    assert.match(first, /data-testid="family-browser"/);
    assert.match(first, /data-testid="assign-new-workout"/);

    const easy = forms.catalogForm('esy-dist');
    assert.ok(easy?.boardOnly);
    const key = catalog.cellKey(easy, {});
    const preset = { templateId: '', cellKey: key, athleteId: 'a2', date: '2026-10-27' };
    const second = renderToStaticMarkup(createElement(AssignFlow, { ...base, preset }));
    assert.doesNotMatch(second, /data-testid="family-browser"/);
    assert.match(second, new RegExp(catalog.catalogCell(easy, {}).code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  } finally {
    await server.close();
  }
});
