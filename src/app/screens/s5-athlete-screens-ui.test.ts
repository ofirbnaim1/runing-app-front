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

test('S5-01/02 scheduled workout hides the sent card from athletes and puts the chat after the ring', () => {
  const source = read('src/app/screens/ScheduledWorkoutDetails.tsx');
  assert.match(source, /showDeliveryCard = Boolean\(delivery\) && !\(isAthlete && delivery\?\.state === 'sent'\)/);
  assert.equal(source.includes("t('assigned by {coach}'"), false);
  const ring = source.indexOf('<Ring');
  const chat = source.indexOf('<WorkoutThreadSection');
  const linked = source.indexOf('id="linked-run-title"');
  assert.ok(ring > -1 && ring < chat && chat < linked, 'ring, then chat, then the linked run');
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
  assert.match(read('src/app/screens/Settings.tsx'), /<ClubLogoCard \/>/);
});

test('S5-04 the background picker offers the main-set structure', () => {
  const composer = read('src/app/components/share/ShareComposer.tsx');
  assert.match(composer, /aria-label=\{t\('Structure of the main set'\)\}/);
  assert.match(composer, /kind: 'structure'/);
  assert.match(read('src/app/components/share/shareCardRender.ts'), /drawStructureChart/);
});

test('S5-05 profile and settings cards are collapsible disclosures with only the first open', () => {
  const card = read('src/app/components/glass/CollapsibleCard.tsx');
  assert.match(card, /aria-expanded=\{expanded\}/);
  assert.match(card, /aria-controls=\{bodyId\}/);
  assert.match(read('src/app/screens/Profile.tsx'), /cardId="profile-identity"[^>]*defaultOpen/);
  assert.match(read('src/app/screens/Profile.tsx'), /collapsibleCards/);
  const settings = read('src/app/screens/Settings.tsx');
  assert.match(settings, /cardId="settings-garmin"[^>]*defaultOpen/);
  assert.equal((settings.match(/ defaultOpen/g) ?? []).length, 2, 'Garmin (athlete) and notifications (coach) are each the first card of their role');
});
