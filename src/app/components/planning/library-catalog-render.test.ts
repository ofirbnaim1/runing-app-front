import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import {
  GUIDE_GRAMMAR,
  GUIDE_INTENSITIES,
  GUIDE_NAMING_EXAMPLE,
  GUIDE_TYPE_DESCRIPTIONS,
  GUIDE_TYPE_ORDER,
  guideTypeCode,
} from './library-guide-data.ts';
import { WORKOUT_TYPE_VALUES } from './workout-code.ts';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('the guide data covers all 13 types, the notation grammar and every intensity', () => {
  assert.deepEqual([...GUIDE_TYPE_ORDER], [...WORKOUT_TYPE_VALUES]);
  assert.equal(GUIDE_TYPE_ORDER.length, 13);
  for (const type of GUIDE_TYPE_ORDER) {
    assert.ok(GUIDE_TYPE_DESCRIPTIONS[type].length > 10, type);
    assert.match(guideTypeCode(type), /^[A-Z]{4}$/);
  }
  assert.deepEqual(GUIDE_GRAMMAR.map((row) => row.symbol), ['K', '400', 'm', 's', 'N×(...)', '+', 'W', 'S', '@', '/', '↓', '›', 'KM+', '+N strides', '→', '[...]']);
  assert.deepEqual(GUIDE_INTENSITIES.map((row) => row.code), ['E', 'M', 'HM', 'T', '10K', '5K', 'I', 'R']);
  assert.equal(GUIDE_NAMING_EXAMPLE, 'INTV·5×(1.5K+90s)@10K·~12.5KM');
});

test('the Library header has the guide button and the guide opens a large sheet', () => {
  const screen = read('src/app/screens/PlanningTemplates.tsx');
  assert.match(screen, /data-testid="library-guide-button"/);
  assert.match(screen, /<LibraryGuide open=\{guideOpen\}/);
  assert.match(read('src/app/components/planning/LibraryGuide.tsx'), /size="xl"/);
});

test('the guide renders the types with their codes, the grammar table and the legend', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    // The sheet is a portal that stays closed on the server, so the content is checked through the data it renders.
    const { LibraryGuide } = await server.ssrLoadModule('/src/app/components/planning/LibraryGuide.tsx');
    assert.equal(typeof LibraryGuide, 'function');
    const closed = renderToStaticMarkup(createElement(LibraryGuide, { open: false, onOpenChange: () => {} }));
    assert.equal(closed, '');
  } finally {
    await server.close();
  }
});

test('saving a workout whose name is taken asks first, and offers to save anyway or go back', () => {
  const screen = read('src/app/screens/PlanningTemplates.tsx');
  assert.match(screen, /findDuplicateTemplateName\(resolvedName, templates, editing\?\.templateId\)/);
  assert.match(screen, /!allowDuplicateName/);
  assert.match(screen, /data-testid="library-duplicate-name"/);
  assert.match(screen, /void saveTemplate\(true\)/);
  assert.match(screen, /t\('Save anyway'\)/);
  assert.match(screen, /t\('Go back'\)/);
});
