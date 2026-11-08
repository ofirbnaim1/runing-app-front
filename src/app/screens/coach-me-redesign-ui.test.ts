import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');

// Coach "You" (spec 9jb73BYM…, approved 2026-11-01): club card, tools, push row, settings groups, sign out alone.

test('coach You: own subtitle, no goals wording, athlete side unchanged', () => {
  const me = read('src/app/screens/Me.tsx');
  assert.match(me, /subtitle=\{isAthlete \? t\('My details, goals and settings'\) : t\('My details, the club and settings'\)\}/);
  assert.match(me, /<GoalsTimelineCard/);
  assert.match(me, /<MeRunnerCard/);
});

test('coach settings: no Units row, system management and sign out at the bottom', () => {
  const sections = read('src/app/components/me/MeSections.tsx');
  const coach = sections.slice(sections.indexOf('export function MeCoachSettings'));
  assert.doesNotMatch(coach, /t\('Units'\)/);
  assert.ok(coach.indexOf('data-testid="me-owner-row"') < coach.indexOf('data-testid="me-sign-out-row"'));
  assert.ok(coach.indexOf("t('Privacy Policy')") < coach.indexOf('data-testid="me-owner-row"'));
  // Accounts: an always-open card above the push card, no row and no sheet (coach switches accounts all the time).
  assert.doesNotMatch(coach, /me-accounts-sheet|me-accounts-row/);
  const me = read('src/app/screens/Me.tsx');
  assert.ok(me.indexOf('<MeAccountsCard pinned') < me.indexOf('<PushNotificationsCard audience="coach"'));
  assert.match(sections, /data-testid="me-accounts-card"/);
  // The owner row is no longer at the top of the coach page.
  assert.match(read('src/app/screens/Me.tsx'), /\{isAthlete && isGlobalOwner\(authContext\) \? \(/);
});

test('coach push settings are grouped: instant, always sent (no evening report)', () => {
  const prefs = read('src/app/utils/pushPreferences.ts');
  assert.match(prefs, /label: t\('Messages from athletes'\),\s*hint: t\("Chat, a note after a run and a pain report\."\)|label: t\('Messages from athletes'\),\s*hint: t\('Chat, a note after a run and a pain report\.'\)/);
  assert.doesNotMatch(prefs, /group: 'summary'|eveningReport/);
  assert.match(prefs, /export function pushAlwaysSentItems/);
});

test('club card: staff count row, branding sheet, add coach wording', () => {
  const club = read('src/app/components/me/MeClubSection.tsx');
  assert.match(club, /data-testid="me-club-staff-row"/);
  assert.match(club, /data-testid="me-club-branding-sheet"/);
  assert.match(club, /\{canEditAppName \? <AppNameCard plain \/> : null\}/);
  assert.match(read('src/app/screens/ClubMembers.tsx'), /t\('The coach gets a temporary password and can sign in right away\.'\)/);
});

test('coach identity edit has no address and no workplace', () => {
  const editor = read('src/app/components/me/ProfileEditor.tsx');
  assert.match(editor, /showAddress=\{athleteMode\}/);
  assert.match(editor, /showWorkplace=\{athleteMode\}/);
});
