import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('the code chip shows the code isolated as LTR, the customized badge marks an edited copy', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { WorkoutCodeChip, CustomizedBadge } = await server.ssrLoadModule('/src/app/components/planning/WorkoutCodeChip.tsx');
    const chip = renderToStaticMarkup(createElement(WorkoutCodeChip, { code: ' INT · 6×800 · 5K ' }));
    assert.match(chip, /data-testid="workout-code-chip"/);
    assert.match(chip, /<bdi dir="ltr">INT · 6×800 · 5K<\/bdi>/);
    assert.equal(renderToStaticMarkup(createElement(WorkoutCodeChip, { code: '  ' })), '');
    assert.equal(renderToStaticMarkup(createElement(WorkoutCodeChip, {})), '');

    const badge = renderToStaticMarkup(createElement(CustomizedBadge, {}));
    assert.match(badge, />Customized</);
    assert.match(badge, /Edited for this athlete; the library workout is unchanged/);
  } finally {
    await server.close();
  }
});

test('the per-athlete editor opens with the banner that names the athlete', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { CustomizeBanner } = await server.ssrLoadModule('/src/app/components/planning/AssignmentContentEditor.tsx');
    const markup = renderToStaticMarkup(createElement(CustomizeBanner, { athleteName: 'Dana Levi' }));
    assert.match(markup, /data-testid="customize-banner"/);
    assert.match(markup, /Changes apply only to Dana Levi’s workout — the library workout will not change\./);
  } finally {
    await server.close();
  }
});

test('the screens wire the chip, the customized badge and the edit action', () => {
  const assignments = read('src/app/screens/PlanningAssignments.tsx');
  assert.match(assignments, /<WorkoutCodeChip code=\{assignment\.code\} \/>/);
  assert.match(assignments, /assignment\.isCustomized \? <CustomizedBadge \/> : null/);
  assert.match(assignments, /t\('Edit for this workout'\)/);
  assert.match(assignments, /<AssignmentContentEditor\s+assignment=\{editTarget\}/);

  const details = read('src/app/screens/ScheduledWorkoutDetails.tsx');
  // The athlete's page shows the whole code under a short name: it wraps, never cut.
  assert.match(details, /<WorkoutCodeChip code=\{workout\.code\} wrap \/>/);
  const chip = read('src/app/components/planning/WorkoutCodeChip.tsx');
  assert.match(chip, /wrap \? breakAtJoints\(value\)/);
  assert.match(details, /workout\.isCustomized \? <CustomizedBadge \/> : null/);
  assert.match(details, /t\('Edit for this workout'\)/);
  assert.match(details, /t\('About this workout'\)/);
  // Editing is a coach action: the athlete never gets the button.
  assert.match(details, /const canEdit = !isAthlete && canEditAssignmentContent\(workout\)/);

  const library = read('src/app/screens/PlanningTemplates.tsx');
  assert.match(library, /<TypePrefixesSheet/);
  assert.match(library, /<LibraryFoldersSheet/);

  const presentation = read('src/app/components/planning/AssignedWorkoutPresentation.tsx');
  assert.equal(presentation.split("t('About this workout')").length - 1, 2);
});

test('the editor saves the library copy first, idempotently, then the athlete edit', () => {
  const editor = read('src/app/components/planning/AssignmentContentEditor.tsx');
  assert.match(editor, /libraryRequestIdRef\.current = createClientId\(\)/);
  assert.match(editor, /createWorkoutTemplate\(buildLibraryCopyPayload\(value, libraryCopy, owner, libraryRequestIdRef\.current\)\)/);
  assert.ok(editor.indexOf('createWorkoutTemplate(buildLibraryCopyPayload') < editor.indexOf('updateAssignmentContent(assignment.assignedWorkoutId'));
  assert.match(editor, /gateRef\.current\.run/);

  const builder = read('src/app/components/planning/WorkoutBuilderDialog.tsx');
  assert.match(builder, /data-testid="library-copy"/);
  assert.match(builder, /t\('Also save as a new library workout'\)/);
});

