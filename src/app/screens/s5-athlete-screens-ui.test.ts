import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { buildEnteredByLine, coachFirstNameFromEmail } from '../utils/enteredBy.ts';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('S5-01 coach first name comes from the address without exposing it', () => {
  assert.equal(coachFirstNameFromEmail('dana.levi@club.co.il'), 'Dana');
  assert.equal(coachFirstNameFromEmail('  '), '');
  const line = buildEnteredByLine('dana.levi@club.co.il', '2026-10-17T07:12:00');
  assert.match(line, /Dana/);
  assert.match(line, /07:12/);
  assert.equal(line.includes('@'), false);
  assert.equal(buildEnteredByLine('', null), '');
});

test('S5-01/02 scheduled workout hides the sent card from athletes and puts the chat after the structure', () => {
  const source = read('src/app/screens/ScheduledWorkoutDetails.tsx');
  assert.match(source, /showDeliveryCard = Boolean\(delivery\) && delivery\?\.state !== 'sent'/);
  assert.equal(source.includes("t('assigned by {coach}'"), false);
  const structure = source.indexOf('id="workout-structure-title"');
  const chat = source.indexOf('<WorkoutThreadSection');
  const linked = source.indexOf('id="linked-run-title"');
  assert.ok(structure > -1 && structure < chat && chat < linked, 'structure, then chat, then the linked run');
});

test('2026-12-22 a planned workout reads as a plan: solid "Planned" tag, estimated totals at the foot of the structure', () => {
  const source = read('src/app/screens/ScheduledWorkoutDetails.tsx');
  // Athletes took the "main part average pace" card for a run they had done (owner, option ד): it is gone.
  assert.doesNotMatch(source, /Main part average pace|scheduled-summary|intensity-shares/);
  const structure = source.indexOf('id="workout-structure-title"');
  const steps = source.indexOf('<ScheduledStepList');
  const totals = source.indexOf('data-testid="scheduled-totals"');
  assert.ok(structure > -1 && structure < steps && steps < totals, 'the totals row closes the structure card, after the steps');
  assert.match(source, /t\('Estimated total'\)/);
  assert.match(source, /`~\$\{plannedKm\}`/);
  // "Planned" is the one filled tag, the other statuses keep the shared chip.
  assert.match(source, /getStatusChipSpec\(executionStatus\)\.status === 'planned'[\s\S]*?<PlannedChip/);
  assert.match(source, /bg-\[var\(--g-accent\)\]/);
});

test('S5-03 no product name in UI strings; branding comes from the club', () => {
  for (const file of ['src/app/components/share/ShareComposer.tsx', 'src/app/components/share/shareCardRender.ts', 'public/push-sw.js']) {
    assert.equal(/run\s*compare/i.test(read(file).replace(/api\/runcompare/g, '')), false, file);
  }
  const composer = read('src/app/components/share/ShareComposer.tsx');
  assert.match(composer, /crossOrigin = 'anonymous'/);
  assert.match(composer, /brand: \{ name: brandName \|\| sharerName/);
  const api = read('src/app/api/runcompare.ts');
  assert.match(api, /'\/api\/club\/branding'/);
  assert.match(api, /'\/api\/club\/branding\/logo\/upload-url'/);
  assert.match(api, /apiClient\.put<ClubBrandingDto>\('\/api\/club\/branding\/logo', \{ objectKey \}\)/);
  assert.match(api, /apiClient\.delete<ClubBrandingDto>\('\/api\/club\/branding\/logo'\)/);
  assert.match(read('src/app/components/me/MeClubSection.tsx'), /<ClubLogoCard plain \/>/);
});

// Owner 2026-12-11 (sketch 659upLcN…): the route card and its structure background gave way to layers; the structure
// of the run is now the "Structure strip" layer of the summary image.
test('S5-04 the share image can show the run structure (the structure strip layer)', () => {
  const composer = read('src/app/components/share/ShareComposer.tsx');
  assert.match(composer, /strip: 'Structure strip'/);
  assert.match(read('src/app/components/share/summaryCardRender.ts'), /const stripOn = L\.strip/);
});

test('S5-05 the folded rows of You are collapsible disclosures, all closed by default', () => {
  const card = read('src/app/components/glass/CollapsibleCard.tsx');
  assert.match(card, /aria-expanded=\{expanded\}/);
  assert.match(card, /aria-controls=\{bodyId\}/);
  const rows = [
    read('src/app/components/me/GarminSettingsCard.tsx'),
    read('src/app/components/me/MeSections.tsx'),
    read('src/app/screens/Me.tsx'),
  ].join(' ');
  assert.match(rows, /id="me-garmin"/);
  assert.match(rows, /cardId="me-account"/);
  // Heart-rate zones are always open (no disclosure), by request.
  assert.doesNotMatch(rows, /cardId="me-zones"/);
  assert.match(rows, /data-testid="me-zones"/);
  // The "What's new and guide" card was removed on request.
  assert.doesNotMatch(rows, /cardId="me-guide"/);
  // The rows are folded (the spec): none opens by default.
  assert.doesNotMatch(rows, /defaultOpen(?!=\{false\})/);
});
