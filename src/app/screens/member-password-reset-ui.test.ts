import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

function read(relativePath: string) {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8');
}

test('the API layer calls both reset endpoints with POST', () => {
  const api = read('src/app/api/runcompare.ts');
  assert.match(api, /export async function resetClubMemberPassword\(userId: string\)/);
  assert.match(api, /apiClient\.post<MemberPasswordResetResponseDto>\(`\/api\/club\/members\/\$\{encodeURIComponent\(userId\)\}\/reset-password`\)/);
  assert.match(api, /export async function resetOwnerClubCoachPassword\(clubId: string, userId: string\)/);
  assert.match(api, /`\/api\/owner\/clubs\/\$\{encodeURIComponent\(clubId\)\}\/coaches\/\$\{encodeURIComponent\(userId\)\}\/reset-password`/);

  const contracts = read('src/app/api/contracts.ts');
  assert.match(contracts, /export interface MemberPasswordResetResponseDto \{[^}]*emailSent: boolean;[^}]*linkExpiresAtUtc: string;/);
  assert.match(contracts, /export interface AddOwnerClubCoachResponseDto \{[^}]*inviteEmailSent: boolean;/);
  assert.match(read('src/app/api/planning-contracts.ts'), /export interface CoachMembershipResponse \{[^}]*inviteEmailSent: boolean;/);
});

test('the reset confirmation explains the emailed link and that the old password stops working', () => {
  const component = read('src/app/components/MemberPasswordReset.tsx');
  assert.match(component, /tk\('We will email them a link to choose a new password \(valid for 72 hours\)\. Their current password stops working right away/);
  assert.match(component, /memberResetResult\(\{ email: response\.email \|\| target\.email, emailSent: response\.emailSent \}\)/);
  assert.match(component, /<EmailLinkResultDialog result=\{result\} title=\{t\('Password reset'\)\}/);
});

test('Club Members resets members below the caller and reports the coach invite email', () => {
  const screen = read('src/app/screens/ClubMembers.tsx');
  assert.match(screen, /useMemberPasswordReset\(\(target\) => resetClubMemberPassword\(target\.userId\)\)/);
  assert.match(screen, /canResetMemberPassword\(authContext\?\.role, member\.role, member\.userId === authContext\?\.user\?\.userId\)/);
  assert.match(screen, /aria-label=\{t\('Reset password for \{name\}', \{ name: member\.fullName \|\| member\.email \}\)\}/);
  assert.match(screen, /setCreatedCoach\(\{ name: fullName \|\| response\.email, \.\.\.inviteResult\(response\) \}\)/);
  assert.match(screen, /<EmailLinkResultDialog result=\{createdCoach\}/);
});

test('the Owner dashboard resets coaches and reports the invite after the reload', () => {
  const screen = read('src/app/screens/OwnerDashboard.tsx');
  assert.match(screen, /useMemberPasswordReset\(\(target\) => resetOwnerClubCoachPassword\(selectedClubId, target\.userId\)\)/);
  assert.match(screen, /inviteResult\(\{ email: created\.email, inviteEmailSent: created\.inviteEmailSent, userCreated: created\.userCreated \}\)/);
  assert.match(screen, /<EmailLinkResultDialog result=\{addedCoach\}/);
  const reload = screen.indexOf('await loadClubDetails(selectedClubId);');
  assert.ok(reload > 0 && screen.indexOf('setCoachSuccess(', reload) > reload, 'the success message is set after the reload that clears it');
});

test('Athletes Management reports the invite email in the new-athlete sheet', () => {
  const screen = read('src/app/screens/PlanningAthletes.tsx');
  assert.match(screen, /inviteEmailSent: createdAthlete\.inviteEmailSent,\s*userCreated: createdAthlete\.userCreated,/);
  assert.match(read('src/app/components/coach/NewAthleteSheet.tsx'), /<EmailLinkResultPanel tone=\{created\.invite\.tone\}/);
});

test('no screen shows, copies or mentions a temporary password any more', () => {
  for (const file of [
    'src/app/screens/ClubMembers.tsx',
    'src/app/screens/OwnerDashboard.tsx',
    'src/app/screens/PlanningAthletes.tsx',
    'src/app/components/MemberPasswordReset.tsx',
    'src/app/components/coach/NewAthleteSheet.tsx',
  ]) {
    const source = read(file);
    assert.doesNotMatch(source, /temporaryPassword|Temporary password|TemporaryPasswordDialog|clipboard\.writeText\(.*[Pp]assword/, file);
    assert.doesNotMatch(source, /from the login screen/, file);
  }
});
