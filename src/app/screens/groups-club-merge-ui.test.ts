import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

function read(relativePath: string) {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8');
}

test('/planning/members opens the merged Groups & Club screen behind CoachRoute; /planning/groups moved to the Athletes "Groups" tab', () => {
  const routes = read('src/app/routes.tsx');
  // C3: the groups tab lives in Athletes (CoachRoute); the old URL redirects there (legacyRoutes.ts).
  assert.doesNotMatch(routes, /path: "\/planning\/groups"/);
  assert.match(read('src/app/screens/PlanningAthletes.tsx'), /<PlanningGroupsPanel aside=\{<ClubMembersSummaryCard/);
  assert.match(routes, /path: "\/planning\/members",\s*element: <CoachRoute><GroupsAndClub \/><\/CoachRoute>/);
});

test('the merged screen picks the tab from the route and navigates on tab change', () => {
  const screen = read('src/app/screens/GroupsAndClub.tsx');
  assert.match(screen, /resolveGroupsMembersTab\(location\.pathname\)/);
  assert.match(screen, /navigate\(groupsMembersTabPath\(next\)\)/);
  assert.match(screen, /<PlanningGroupsPanel/);
  assert.match(screen, /<ClubMembersPanel state=\{clubMembers\} \/>/);
});

test('every group action stays reachable', () => {
  const groups = read('src/app/screens/PlanningGroups.tsx');
  for (const call of ['createPlanningGroup(payload)', 'updatePlanningGroup(editing.groupId, payload)', 'deletePlanningGroup(clubId, coachEmail, group.groupId)', 'updatePlanningGroup(group.groupId, payload)']) {
    assert.ok(groups.includes(call), call);
  }
  assert.match(groups, /Athletes can belong to only one active group\./);
  assert.match(groups, /aria-label=\{t\('Delete group \{name\}', \{ name: selectedGroup\.name \}\)\}/);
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
  assert.match(members, /See all athletes/);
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
