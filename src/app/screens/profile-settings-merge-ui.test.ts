import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { LEGACY_ROUTES, ME_PATH } from '../navigation/legacyRoutes.ts';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

// Profile and Settings are one screen, "אני" (/me). The old URLs redirect there.

test('/profile and /settings redirect to You, and the old screens are gone from the router', () => {
  const routes = read('src/app/routes.tsx');
  for (const from of ['/profile', '/settings']) {
    const row = LEGACY_ROUTES.find((entry) => entry.from === from);
    assert.equal(row?.status, 'wired', from);
    assert.equal(row?.to, ME_PATH, from);
    assert.doesNotMatch(routes, new RegExp(`path: "${from}"`), from);
  }
  assert.match(routes, /path: ME_PATH,\s*element: <ProtectedRoute><Me \/><\/ProtectedRoute>/);
  assert.doesNotMatch(routes, /screens\/Profile"|screens\/Settings"/);
});

test('the nav "You" item opens /me and every in-app link to the old paths is gone', () => {
  const nav = read('src/app/navigation/primaryNavigation.ts');
  assert.match(nav, /key: 'you', label: t\('You'\).*path: '\/me'/);
  for (const file of [
    'src/app/screens/Home.tsx',
    'src/app/screens/ChangePassword.tsx',
    'src/app/screens/HealthDeclaration.tsx',
    'src/app/components/shell/CoachTopBar.tsx',
    'src/app/navigation/coachAccessCopy.ts',
  ]) {
    assert.doesNotMatch(read(file), /['"]\/(?:profile|settings)['"]/, file);
  }
});

test('You is one screen: identity, goals timeline, the runner section, then folded rows', () => {
  const me = read('src/app/screens/Me.tsx');
  assert.match(me, /<PageHeader title=\{t\('You'\)\}/);
  assert.ok(me.indexOf('<MeIdentityCard') < me.indexOf('<GoalsTimelineCard') && me.indexOf('<GoalsTimelineCard') < me.indexOf('<MeRunnerCard'));
  for (const row of ['<MeZonesCard', '<PushNotificationsCard', '<MeAccountCard']) {
    assert.ok(me.includes(row), row);
  }
  // Garmin, units and language live inside the Account card; no separate cards for them.
  assert.ok(!me.includes('<GarminSettingsCard') && !me.includes('<MeAppCard'));
  const sections = read('src/app/components/me/MeSections.tsx');
  assert.ok(!sections.includes('export function MeAppCard'));
  const account = sections.slice(sections.indexOf('export function MeAccountCard'));
  for (const part of ['<GarminSettingsCard />', '<MeLanguageRow />', "t('Units')", 'data-testid="me-health-declaration-row"']) assert.ok(account.includes(part), part);
  // Every edit-type action is the shared corner link; on identity and goals it sits at the end of the card's last line.
  // Goals: "Edit" opens the list of goals; each one opens its edit sheet, and adding stays at the end.
  assert.match(me, /<CardHeaderAction onClick=\{\(\) => setGoalsManageOpen\(true\)\} data-testid="me-edit-goals">\{t\('Edit'\)\}/);
  const manage = read('src/app/components/goals/GoalsManageSheet.tsx');
  assert.match(manage, /data-testid="goals-manage-add"/);
  assert.match(manage, /item\.canEdit && item\.source === 'calendar_race'/);
  assert.match(me, /event=\{goalEvent\}/);
  assert.match(sections, /<bdi dir="ltr">\{email\}<\/bdi><\/p>\s*\{onEdit \? <span className="-my-3 flex shrink-0"><CardHeaderAction[^>]*data-testid="me-edit-identity"/);
  assert.match(read('src/app/components/goals/GoalsTimelineCard.tsx'), /action=\{index === items\.length - 1 \? action : undefined\}/);
  for (const testId of ['me-edit-runner', 'me-edit-zones']) assert.match(sections, new RegExp(`<CardFooter className={ME_FOOTER}><CardHeaderAction[^>]*data-testid="${testId}"`));
  assert.doesNotMatch(sections, /editButtonClass/);
  // Two columns on a computer: identity, goals and the runner section in the main one.
  assert.match(me, /lg:grid-cols-\[minmax\(0,3fr\)_minmax\(0,2fr\)\]/);
  // One goal model: the timeline. The single-goal form is gone.
  assert.doesNotMatch(read('src/app/components/me/ProfileEditor.tsx'), /showGoalFields=\{athleteMode\}/);
});

test('every account action stays reachable from You', () => {
  const sections = read('src/app/components/me/MeSections.tsx');
  assert.ok(sections.includes('to="/change-password"'));
  assert.ok(sections.includes('to="/terms"'));
  assert.ok(sections.includes('to="/privacy"'));
  assert.match(sections, /Units/);
  assert.match(sections, /data-testid="me-language-sheet"/);
  assert.match(sections, /setLang\(item\.lang\)/);
  const me = read('src/app/screens/Me.tsx');
  assert.ok(me.includes('await logout();'));
  assert.ok(me.includes("navigate('/login', { replace: true });"));
});

test('editing opens in a sheet, one concern at a time, and the paces refresh after a save', () => {
  const me = read('src/app/screens/Me.tsx');
  assert.match(me, /<BottomSheet/);
  assert.match(me, /setEditing\('identity'\)/);
  assert.match(me, /setEditing\('running'\)/);
  assert.match(me, /if \(isAthlete\) void loadTraining\(\);/);
  // A link can open an editor directly.
  assert.match(me, /searchParams\.get\('edit'\)/);
  const editor = read('src/app/components/me/ProfileEditor.tsx');
  assert.match(editor, /identity: \['personal'\]/);
  assert.match(editor, /running: \['running', 'bests'\]/);
});

test('the training section only loads for athletes and the editor validates before any upload or save', () => {
  const me = read('src/app/screens/Me.tsx');
  assert.match(me, /if \(\(profile\.role \|\| ''\)\.trim\(\)\.toLowerCase\(\) === 'athlete'\) void loadTraining\(\);/);
  const editor = read('src/app/components/me/ProfileEditor.tsx');
  const validate = editor.indexOf('validateHeartRateInputs(');
  const upload = editor.indexOf('const profileImageUrl = await uploadImageIfNeeded();');
  assert.ok(validate > 0 && validate < upload);
});

test('the editor asks before discarding unsaved changes and keeps Save disabled until something changed', () => {
  const editor = read('src/app/components/me/ProfileEditor.tsx');
  assert.match(editor, /const dirty = isFormDirty\(baselineForm, form, selectedImageFile != null\);/);
  assert.match(editor, /useUnsavedChangesGuard\(dirty && !saving\)/);
  assert.match(editor, /disabled=\{saving \|\| !dirty\}/);
  assert.match(editor, /confirmDiscard/);
  assert.match(read('src/app/screens/Me.tsx'), /dismissible=\{!editorDirty\}/);
});
