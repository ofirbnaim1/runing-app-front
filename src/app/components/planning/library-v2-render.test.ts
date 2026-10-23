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

test('the folder rail lists All, the coach\'s own folders and No folder, with counts', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { LibraryFolderRail } = await server.ssrLoadModule('/src/app/components/planning/LibraryFolderRail.tsx');
    const render = (selected: string, counts: Record<string, number> = { all: 5, f1: 2, f2: 2, unfiled: 1 }) => renderToStaticMarkup(createElement(LibraryFolderRail, {
      folders: [{ folderId: 'f1', name: 'Track club' }, { folderId: 'f2', name: 'Base' }],
      counts,
      selected,
      onSelect: () => {},
      onCreate: () => {},
      onRename: () => {},
      onDelete: () => {},
    }));

    const markup = render('all');
    assert.match(markup, /data-testid="library-folder-rail"/);
    // All + Base + Track club + No folder. No built-in type folders, no "empty types" toggle.
    assert.equal((markup.match(/data-folder-id="/g) || []).length, 1 + 2 + 1);
    assert.doesNotMatch(markup, /sys:/);
    assert.doesNotMatch(markup, /empty types/);
    assert.match(markup, /aria-pressed="true" data-folder-id="all"/);
    // Custom folders are listed by name.
    assert.match(markup, /data-folder-id="f2"[^>]*>[^]*?Base[^]*?data-folder-id="f1"[^>]*>[^]*?Track club/);
    assert.match(markup, /No folder/);
    // "No folder" hides when nothing is unfiled, unless it is the open folder.
    assert.doesNotMatch(render('all', { all: 4, f1: 2, f2: 2 }), /No folder/);
    assert.match(render('unfiled', { all: 4, f1: 2, f2: 2 }), /aria-pressed="true" data-folder-id="unfiled"/);
    // Phones scroll the rail sideways; chips are 44px tall.
    assert.match(markup, /class="g-chips g-glass[ "]/);
    assert.match(markup, /class="g-chip h-11 shrink-0[ "]/);
    // On desktop the same rail is a vertical list beside the cards.
    assert.match(markup, /lg:flex-col/);
    // Rename / delete only show for an open custom folder.
    assert.doesNotMatch(markup, /Rename folder/);

    const custom = render('f1');
    assert.match(custom, /Rename folder/);
    assert.match(custom, /Delete folder/);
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
  assert.match(details, /<WorkoutCodeChip code=\{workout\.code\} \/>/);
  assert.match(details, /workout\.isCustomized \? <CustomizedBadge \/> : null/);
  assert.match(details, /t\('Edit for this workout'\)/);
  assert.match(details, /t\('About this workout'\)/);
  // Editing is a coach action: the athlete never gets the button.
  assert.match(details, /const canEdit = !isAthlete && canEditAssignmentContent\(workout\)/);

  const dialog = read('src/app/components/planning/ScheduleWorkoutDialog.tsx');
  assert.match(dialog, /<WorkoutCodeChip code=\{source\.code\} \/>/);

  const library = read('src/app/screens/PlanningTemplates.tsx');
  const card = read('src/app/components/planning/LibraryWorkoutCard.tsx');
  assert.match(card, /const code = liveWorkoutCode\(template\);/);
  assert.match(card, /<WorkoutCodeChip code=\{code\} \/>/);
  assert.match(card, /<RaceTag code=\{code\} \/>/);
  assert.match(card, /<CodeReadingLine code=\{code\} workoutType=\{template\.workoutType\} \/>/);
  assert.match(library, /<LibraryTypeChips/);
  assert.match(library, /<TypePrefixesSheet/);
  assert.match(library, /<LibraryFolderRail/);
  assert.match(library, /filterAndSortLibrary\(sortedTemplates, query, sort, \{ folderId: activeFolder, customFolderIds \}\)/);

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

test('the type chips filter by prefix and the card shows code, type tag, profile and one schedule action', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { LibraryTypeChips } = await server.ssrLoadModule('/src/app/components/planning/LibraryTypeChips.tsx');
    const chips = renderToStaticMarkup(createElement(LibraryTypeChips, {
      types: ['intervals', 'long', 'hills'], counts: { intervals: 2, long: 1 }, total: 3, selected: 'intervals', onSelect: () => {}, onManage: () => {},
    }));
    assert.match(chips, /aria-pressed="true" data-type="intervals"/);
    assert.match(chips, /data-type="long"/);
    // A type with no workouts is not offered; the gear opens the prefix setup.
    assert.doesNotMatch(chips, /data-type="hills"/);
    assert.match(chips, /data-testid="library-manage-types"/);

    const { LibraryWorkoutCard } = await server.ssrLoadModule('/src/app/components/planning/LibraryWorkoutCard.tsx');
    const template = { templateId: 't1', name: 'Track Tue', code: 'INTV·5×(1.5K+90s)·~8.9KM', notes: '', description: '', folderId: '', workoutType: 'intervals', updatedAt: '2026-10-01', steps: [] };
    const card = renderToStaticMarkup(createElement(LibraryWorkoutCard, {
      template, typeLabel: 'Intervals', actionsEnabled: true, onSchedule: () => {}, onEdit: () => {}, onMove: () => {}, onDuplicate: () => {}, onDelete: () => {},
    }));
    assert.match(card, /data-testid="library-card"/);
    assert.match(card, /<bdi dir="ltr">INTV·5×\(1\.5K\+90s\)·~8\.9KM<\/bdi>/);
    // The card action is the purple link in the corner, not a second accent button.
    assert.match(card, /data-testid="library-card-details"/);
    assert.match(card, /data-testid="library-card-type">Intervals</);
    assert.equal((card.match(/g-btn-accent/g) || []).length, 1);
  } finally {
    await server.close();
  }
});
