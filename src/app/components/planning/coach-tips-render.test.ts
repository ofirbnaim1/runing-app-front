import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

const tips = [
  { title: 'Volume cap', body: 'I pace volume up to 8% of the weekly km.', warn: true },
  { title: 'Rest', body: 'Jog recovery about equal to the rep time.' },
  { title: ' ', body: '' },
];

test('coach tips render in the library preview and the editor, warn items marked, empty tips skipped', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { CoachTipsPreview, CoachTipsPanel } = await server.ssrLoadModule('/src/app/components/planning/CoachTips.tsx');
    const { TemplatePreviewContent } = await server.ssrLoadModule('/src/app/components/planning/TemplatePreview.tsx');

    const preview = renderToStaticMarkup(createElement(CoachTipsPreview, { tips }));
    assert.match(preview, /data-testid="template-coach-tips"/);
    assert.equal((preview.match(/<li/g) ?? []).length, 2);
    assert.equal((preview.match(/data-warn="true"/g) ?? []).length, 1);
    assert.match(preview, /bg-partial/);

    const panel = renderToStaticMarkup(createElement(CoachTipsPanel, { tips }));
    assert.match(panel, /data-testid="builder-coach-tips"/);
    assert.equal((panel.match(/<details/g) ?? []).length, 2);
    assert.match(panel, /Jog recovery about equal/);
    assert.doesNotMatch(panel, /<textarea|<input/);

    assert.equal(renderToStaticMarkup(createElement(CoachTipsPreview, { tips: [] })), '');
    assert.equal(renderToStaticMarkup(createElement(CoachTipsPanel, {})), '');

    const template = {
      templateId: 't1', name: 'Track Tue', notes: '', steps: [], coachTips: tips, updatedAt: '2026-10-01',
    };
    assert.match(renderToStaticMarkup(createElement(TemplatePreviewContent, { template })), /Volume cap/);
  } finally {
    await server.close();
  }
});

test('the library editor shows the stored tips and no save path sends coachTips', () => {
  const screen = read('src/app/screens/PlanningTemplates.tsx');
  assert.match(screen, /coachTips=\{editing\?\.coachTips\}/);
  // Omitting the field keeps the stored tips on update; sending [] would clear them.
  assert.doesNotMatch(screen.replace('coachTips={editing?.coachTips}', ''), /coachTips/);
  assert.match(read('src/app/components/planning/WorkoutBuilderDialog.tsx'), /<CoachTipsPanel tips=\{coachTips\} \/>/);
});
