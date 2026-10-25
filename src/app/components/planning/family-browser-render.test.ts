import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const load = async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  const browser = await server.ssrLoadModule('/src/app/components/planning/FamilyBrowser.tsx');
  const catalog = await server.ssrLoadModule('/src/app/components/planning/workout-catalog.ts');
  const forms = await server.ssrLoadModule('/src/app/components/planning/workout-catalog-forms.ts');
  const i18n = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
  return { server, browser, catalog, forms, i18n };
};

test('the family browser: rail, cards, the open matrix with "Other", the recipe and the club pace line', async () => {
  const { server, browser, catalog, forms } = await load();
  try {
    const form = forms.catalogForm('int-d400');
    const make = (id: string, reps: number) => {
      const cell = catalog.catalogCell(form, { reps: catalog.n(reps) });
      return { templateId: id, name: cell.code, code: cell.code, workoutType: 'intervals', notes: '', steps: cell.steps };
    };
    const templates = [make('a', 8), make('b', 10), make('c', 10)];
    const usage = new Map([['a', { date: '2026-10-20', athletes: 5, uses: 7 }]]);
    const base = {
      templates,
      folders: [],
      usage,
      favorites: new Set(['a']),
      athletes: [],
      referencePace: {},
      assignLabel: 'Assign',
      onSelectionChange: () => {},
      onAssign: () => {},
    };

    const closed = renderToStaticMarkup(createElement(browser.FamilyBrowser, { ...base, selection: browser.EMPTY_SELECTION }));
    assert.equal((closed.match(/data-testid="family-card"/g) ?? []).length, 1, 'All shows the saved family only');
    assert.match(closed, /3 versions/);
    assert.match(closed, /class="g-lf-card is-stack"/);
    assert.doesNotMatch(closed, /data-testid="family-pane"/);

    const typed = renderToStaticMarkup(createElement(browser.FamilyBrowser, { ...base, selection: { ...browser.EMPTY_SELECTION, scope: 'type:intervals' } }));
    assert.ok((typed.match(/data-testid="family-card"/g) ?? []).length > 5, 'a type shows the catalog shapes too');
    assert.match(typed, /From the catalog/);

    const familyKey = 'intervals|' + form.group + '|form:int-d400|5K';
    const cellKey = catalog.cellKey(form, { reps: catalog.n(10) });
    const open = renderToStaticMarkup(createElement(browser.FamilyBrowser, { ...base, selection: { scope: 'all', familyKey, cellKey } }));
    assert.match(open, /data-testid="family-pane"/);
    assert.ok((open.match(/data-testid="family-cell"/g) ?? []).length >= form.rows.values.length * (form.cols?.values.length ?? 1));
    assert.match(open, /data-testid="other-reps"/);
    assert.match(open, /data-testid="family-recipe"/);
    assert.match(open, /2 identical workouts in this cell/);
    assert.match(open, /is-dup/);
    assert.match(open, /data-testid="family-assign"/);

    const compact = renderToStaticMarkup(createElement(browser.FamilyBrowser, { ...base, compact: true, selection: { scope: 'all', familyKey, cellKey } }));
    assert.match(compact, /class="g-lf[^"]*is-compact/);
    assert.match(compact, /data-testid="family-pane"/);
  } finally {
    await server.close();
  }
});
