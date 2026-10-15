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
  assert.match(contracts, /export interface MemberPasswordResetResponseDto \{[^}]*temporaryPassword: string;[^}]*temporaryPasswordExpiresAtUtc: string;/);
  assert.match(contracts, /export interface AddOwnerClubCoachResponseDto \{[^}]*temporaryPassword\?: string;/);
});

test('Club Members resets members below the caller and shows a new coach password in the one-time dialog', () => {
  const screen = read('src/app/screens/ClubMembers.tsx');
  assert.match(screen, /useMemberPasswordReset\(\(target\) => resetClubMemberPassword\(target\.userId\)\)/);
  assert.match(screen, /canResetMemberPassword\(authContext\?\.role, member\.role, member\.userId === authContext\?\.user\?\.userId\)/);
  assert.match(screen, /aria-label=\{t\('Reset password for \{name\}', \{ name: member\.fullName \|\| member\.email \}\)\}/);
  assert.match(screen, /<TemporaryPasswordDialog result=\{createdCoach\}/);
  assert.doesNotMatch(screen, /Temporary password: \$\{/);
});

test('the Owner dashboard resets coaches and shows the added coach password after the reload', () => {
  const screen = read('src/app/screens/OwnerDashboard.tsx');
  assert.match(screen, /useMemberPasswordReset\(\(target\) => resetOwnerClubCoachPassword\(selectedClubId, target\.userId\)\)/);
  assert.match(screen, /setAddedCoach\(\{ name: created\.fullName \|\| created\.email, email: created\.email, temporaryPassword: created\.temporaryPassword \}\)/);
  assert.match(screen, /<TemporaryPasswordDialog result=\{addedCoach\}/);
  const reload = screen.indexOf('await loadClubDetails(selectedClubId);');
  assert.ok(reload > 0 && screen.indexOf('setCoachSuccess(', reload) > reload, 'the success message is set after the reload that clears it');
});

test('no screen points to the removed login-screen reset', () => {
  for (const file of ['src/app/screens/ClubMembers.tsx', 'src/app/screens/PlanningAthletes.tsx']) {
    assert.doesNotMatch(read(file), /from the login screen/);
  }
});
