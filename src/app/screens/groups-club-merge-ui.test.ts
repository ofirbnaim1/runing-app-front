import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

function read(relativePath: string) {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8');
}

test('/planning/members and /planning/groups redirect; the screen route is gone', () => {
  const routes = read('src/app/routes.tsx');
  assert.doesNotMatch(routes, /path: "\/planning\/groups"/);
  assert.doesNotMatch(routes, /path: "\/planning\/members"/);
  assert.doesNotMatch(routes, /GroupsAndClub/);
  assert.match(read('src/app/screens/PlanningAthletes.tsx'), /<PlanningGroupsPanel \/>/);
});

test('group cards link to the filtered roster and every member links to the athlete view', () => {
  const groups = read('src/app/screens/PlanningGroups.tsx');
  assert.match(groups, /\/planning\/athletes\?group=\$\{encodeURIComponent\(group\.groupId\)\}/);
  assert.match(groups, /data-testid="group-card"/);
  assert.match(groups, /athleteViewSearch\(\{ view: 'athlete', athleteId: athlete\.athleteId/);
  assert.match(groups, /min-h-11 min-w-11/);
});

test('every group action stays reachable from the card menu and the edit dialog', () => {
  const groups = read('src/app/screens/PlanningGroups.tsx');
  for (const call of ['createPlanningGroup(payload)', 'updatePlanningGroup(editing.groupId, payload)', 'deletePlanningGroup(clubId, coachEmail, group.groupId)']) {
    assert.ok(groups.includes(call), call);
  }
  assert.match(groups, /Athletes can belong to only one active group\./);
  assert.match(groups, /aria-label=\{t\('Delete group \{name\}', \{ name: group\.name \}\)\}/);
});

test('club members live in You as a section for coach workspaces, reached by /me?section=club', () => {
  const me = read('src/app/screens/Me.tsx');
  assert.match(me, /!isAthlete && hasClub \? <MeClubSection canEditAppName=\{role === 'owner' \|\| role === 'admin'\} \/> : null/);
  const section = read('src/app/components/me/MeClubSection.tsx');
  assert.match(section, /searchParams\.get\('section'\) === 'club'/);
  // Phone: the link opens the staff sheet; computer: it scrolls to the card that lists the staff.
  assert.match(section, /if \(isDesktop\) ref\.current\?\.scrollIntoView\(\{ block: 'start' \}\);\s*else setStaffOpen\(true\);/);
  assert.match(section, /<ClubStaffPanel state=\{state\} \/>/);
  // Athletes are a count row that opens their own screen, not a list in You.
  assert.match(section, /<Link to="\/planning\/athletes"[^>]*data-testid="me-club-athletes-row"/);
  assert.doesNotMatch(read('src/app/screens/ClubMembers.tsx'), /data\?\.athletes \|\| \[\]/);
});

test('roster metrics are optional and never faked', () => {
  const groups = read('src/app/screens/PlanningGroups.tsx');
  assert.match(groups, /setRoster\(await getGroupsRoster\(\)\);\s*\} catch \{\s*setRoster\(null\);/);
  const api = read('src/app/api/groups-roster.ts');
  assert.match(api, /apiClient\.get<GroupsRosterResponse>\('\/api\/coach\/roster'\)/);
});

test('club members keep the owner/admin-only Add coach action', () => {
  const members = read('src/app/screens/ClubMembers.tsx');
  assert.match(members, /return role === 'owner' \|\| role === 'admin';/);
  assert.match(members, /const addCoachButton = canManageCoaches \?/);
  // Staff names are never cut.
  assert.doesNotMatch(members, /truncate/);
  assert.doesNotMatch(members, /single-club membership flow/);
  assert.doesNotMatch(members, /Athletes Management/);
});

test('the owner screen keeps clubs and coaches; the old settings dialog is gone', () => {
  const owner = read('src/app/screens/OwnerDashboard.tsx');
  assert.match(owner, /createOwnerClub\(\{ clubName: normalizedClubName \}\)/);
  assert.match(owner, /addOwnerClubCoach\(selectedClubId,/);
  assert.doesNotMatch(owner, /SettingsDialog/);
  assert.match(owner, /<BottomSheet/);
  assert.match(read('src/app/screens/Me.tsx'), /isGlobalOwner\(authContext\)[\s\S]*to="\/owner"/);
  assert.match(owner, /summarizeOwnerClubs\(clubs\)/);
  assert.match(owner, /\{clubsLoaded \? \(/);
});
