import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ARCHIVE_FOLDER_NAME,
  buildFamilies,
  familyCells,
  filterFamilies,
  jumpFromQuery,
  legacyTemplateIds,
  sortFamilies,
  treeCounts,
  versions,
  visibleGroups,
  type LibraryTemplate,
  type TemplateUse,
} from './library-families.ts';
import { a, catalogCell, n, s, type CatalogParams } from './workout-catalog.ts';
import { CATALOG_FORMS, catalogForm } from './workout-catalog-forms.ts';

let next = 0;
function saved(formId: string, params: CatalogParams = {}, extra: Partial<LibraryTemplate> = {}): LibraryTemplate {
  const form = catalogForm(formId);
  assert.ok(form, formId);
  const cell = catalogCell(form, params);
  next += 1;
  return { templateId: `t${next}`, name: cell.code, code: cell.code, workoutType: form.type, steps: cell.steps, ...extra };
}

const real = <F extends { catalogOnly: boolean }>(families: F[]) => families.filter((family) => !family.catalogOnly);

test('400s at 5K pace in three versions are one family on the 400 matrix', () => {
  const templates = [
    saved('int-d400', { reps: n(8), rest: s(90) }),
    saved('int-d400', { reps: n(10), rest: s(90) }),
    saved('int-d400', { reps: n(12), rest: s(60) }),
  ];
  const [family] = real(buildFamilies({ templates }));
  assert.equal(family.form?.id, 'int-d400');
  assert.equal(versions(family), 3);
  assert.deepEqual(family.repsRange, [8, 12]);
  assert.equal(family.combined.length, 0);
  assert.ok(family.members.every((member) => member.cell));
});

test('another anchor is another family on the same form', () => {
  const templates = [saved('int-d400', { pace: a('5K') }), saved('int-d400', { pace: a('10K') })];
  const families = real(buildFamilies({ templates }));
  assert.equal(families.length, 2);
  assert.deepEqual(families.map((family) => family.form?.id), ['int-d400', 'int-d400']);
});

test('a count off the axis widens the matrix (9 × 400)', () => {
  const [family] = real(buildFamilies({ templates: [saved('int-d400', { reps: n(9) })] }));
  assert.ok(family.rows.includes(n(9)));
  assert.equal(family.members.length, 1);
});

test('duplicates and missing cells inside the used range', () => {
  const templates = [
    saved('int-d400', { reps: n(6), rest: s(60) }),
    saved('int-d400', { reps: n(6), rest: s(60) }),
    saved('int-d400', { reps: n(10), rest: s(90) }),
  ];
  const [family] = real(buildFamilies({ templates }));
  const cells = familyCells(family).flat();
  assert.equal(cells.filter((cell) => cell.duplicate).length, 1);
  const missing = cells.filter((cell) => cell.missing);
  assert.ok(missing.length > 0);
  assert.ok(missing.every((cell) => cell.members.length === 0 && !cell.cell.cap));
});

test('archived workouts and the archive folder do not count', () => {
  const templates = [
    saved('int-d400', {}, { folderId: 'old' }),
    saved('int-d400', {}, { folderId: 'inside' }),
    saved('int-d800', {}, { status: 'archived' }),
  ];
  const folders = [{ folderId: 'old', name: ARCHIVE_FOLDER_NAME }, { folderId: 'inside', name: 'x', parentFolderId: 'old' }];
  assert.equal(real(buildFamilies({ templates, folders })).length, 0);
});

test('old structure: active workouts not made from a catalog cell, archived ones left out', () => {
  const cell = saved('int-d400', { reps: n(8), rest: s(90) });
  const handMade: LibraryTemplate = { ...saved('int-d400', { reps: n(8), rest: s(90) }), steps: [] };
  const other: LibraryTemplate = { templateId: 'core', name: 'Core', code: '', workoutType: 'other', steps: [] };
  const inArchive = { ...handMade, templateId: 'in-archive', folderId: 'old' };
  const archived = { ...handMade, templateId: 'archived', status: 'archived' };
  const ids = legacyTemplateIds([cell, handMade, other, inArchive, archived], [{ folderId: 'old', name: ARCHIVE_FOLDER_NAME }]);
  assert.deepEqual(ids, [handMade.templateId, other.templateId]);
});

test('catalog shapes nobody saved come as empty families, one per unused form', () => {
  const families = buildFamilies({ templates: [saved('int-d400')] });
  const ghosts = families.filter((family) => family.catalogOnly);
  assert.equal(ghosts.length, CATALOG_FORMS.length - 1);
  assert.ok(!ghosts.some((family) => family.form?.id === 'int-d400'));
});

test('usage: the last day, 90-day uses per cell, idle-60 filter and usage sort', () => {
  const busy = saved('int-d400', { reps: n(8) });
  const idle = saved('int-d1000', { reps: n(5) });
  const usage = new Map<string, TemplateUse>([
    [busy.templateId, { date: '2026-10-20', athletes: 4, uses: 9 }],
    [idle.templateId, { date: '2026-06-01', athletes: 2, uses: 0 }],
  ]);
  const families = real(buildFamilies({ templates: [idle, busy], usage }));
  const sorted = sortFamilies(families, 'usage');
  assert.equal(sorted[0].form?.id, 'int-d400');
  assert.equal(sorted[0].lastUse?.athletes, 4);
  const cell = familyCells(sorted[0], usage).flat().find((state) => state.members.length);
  assert.equal(cell?.uses, 9);
  const idleOnly = filterFamilies(families, { idle60: true }, new Date(2026, 9, 25));
  assert.deepEqual(idleOnly.map((family) => family.form?.id), ['int-d1000']);
});

test('filters: measure, anchor and reps bucket', () => {
  const families = buildFamilies({ templates: [saved('int-d400', { reps: n(8) }), saved('int-t180', { reps: n(5) })] });
  const intervals = filterFamilies(families, { type: 'intervals', savedOnly: true, measure: 'time' });
  assert.deepEqual(intervals.map((family) => family.form?.id), ['int-t180']);
  assert.equal(filterFamilies(families, { savedOnly: true, repsBuckets: ['r8'] }).length, 1);
  assert.equal(filterFamilies(families, { savedOnly: true, anchors: ['T'] }).length, 0);
});

test('the tree counts workouts per type and hides empty sub-groups', () => {
  const families = buildFamilies({ templates: [saved('int-d400'), saved('int-d400', { reps: n(12) })] });
  const counts = treeCounts(families);
  assert.equal(counts.get('intervals')?.workouts, 2);
  const groups = visibleGroups('intervals', families);
  assert.ok(groups.length > 1);
  assert.ok(groups.every((group) => families.some((family) => family.type === 'intervals' && family.group === group)));
});

test('search jumps to the cell: "6×1k 10k" and "8x400"', () => {
  const families = buildFamilies({ templates: [saved('int-d400', { pace: a('5K') })] });
  const k = jumpFromQuery('6×1k 10k', families);
  assert.equal(k?.family.form?.id, 'int-d1000');
  assert.match(k?.cellKey ?? '', /reps=n6/);
  assert.match(k?.cellKey ?? '', /pace=a10K/);
  const four = jumpFromQuery('8x400', families);
  assert.equal(four?.family.catalogOnly, false);
  assert.match(four?.cellKey ?? '', /reps=n8/);
  assert.equal(jumpFromQuery('אינטרוולים', families), null);
});

test('a workout made from a catalog shape lands on that shape: ladders, Michigan, long runs in thirds', () => {
  ['int-ladder', 'int-michigan', 'rep-ladder', 'lng-thirds', 'frt-asc-4', 'tmp-cont-dist'].forEach((id) => {
    const [family] = real(buildFamilies({ templates: [saved(id)] }));
    assert.equal(family.form?.id, id, id);
    assert.equal(family.combined.length, 0, id);
  });
});

test('a pace adjustment is a chip of the anchored forms, not of easy runs', async () => {
  const { formChips, OFFSET_AXIS } = await import('./workout-catalog.ts');
  assert.ok(formChips(catalogForm('int-d400')!).includes(OFFSET_AXIS));
  assert.ok(!formChips(catalogForm('esy-time')!).includes(OFFSET_AXIS));
});

test('the adjustment moves only the main part, and 0 is the anchor itself', async () => {
  const { withDefaults, OFFSET_KEY } = await import('./workout-catalog.ts');
  const form = catalogForm('int-d400')!;
  const cell = catalogCell(form, { adj: 'o-5' });
  assert.match(cell.code, /@5K-5s/);
  const notes = JSON.stringify(cell.steps);
  assert.match(notes, /vdot_5k-5s|5s/);
  // The warm-up Strides stay at R.
  assert.match(notes, /"vdot_repetition"/);
  assert.equal(withDefaults(form, { adj: 'o0' })[OFFSET_KEY], undefined);
  assert.equal(catalogCell(form, { adj: 'o0' }).key, catalogCell(form).key);
});

test('a workout saved with an adjustment sits in its cell under that chip only', () => {
  const plain = saved('int-d400', { reps: n(8) });
  const faster = saved('int-d400', { reps: n(10), adj: 'o-5' });
  const families = real(buildFamilies({ templates: [plain, faster] }));
  assert.equal(families.length, 1);
  const [family] = families;
  assert.equal(versions(family), 2);
  const held = (params: CatalogParams) => familyCells(family, new Map(), params).flat().filter((state) => state.members.length).map((state) => state.members[0].template.templateId);
  assert.deepEqual(held({}), [plain.templateId]);
  assert.deepEqual(held({ adj: 'o-5' }), [faster.templateId]);
  assert.ok(!legacyTemplateIds([faster]).length);
});

test('a percent adjustment and a typed offset come from "Other"', async () => {
  const { otherToken, OFFSET_AXIS, tokenText } = await import('./workout-catalog.ts');
  assert.equal(otherToken(OFFSET_AXIS, -8, 's'), 'o-8');
  assert.equal(otherToken(OFFSET_AXIS, 95, 'percent'), 'q95');
  assert.equal(otherToken(OFFSET_AXIS, 61, 's'), null);
  assert.equal(otherToken(OFFSET_AXIS, 130, 'percent'), null);
  assert.match(catalogCell(catalogForm('int-d400')!, { adj: 'q95' }).code, /@5K95%/);
  assert.match(tokenText('o-5'), /−5/);
});

test('a distance chip drops trailing zeros: 1 km, 1.5 km, 400 m', async () => {
  const { tokenText } = await import('./workout-catalog.ts');
  assert.equal(tokenText('d1000'), '1 km');
  assert.equal(tokenText('d1500'), '1.5 km');
  assert.equal(tokenText('d400'), '400 m');
});
