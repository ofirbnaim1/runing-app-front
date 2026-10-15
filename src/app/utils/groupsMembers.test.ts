import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getComplianceTone,
  getGarminStatusBadge,
  getMemberRoleTone,
  groupsMembersTabPath,
  pluralize,
  removeAthleteFromGroup,
  resolveGroupsMembersTab,
  resolveSelectedGroupId,
  summarizeOwnerClubs,
  toCompliancePercent,
} from './groupsMembers.ts';

test('/planning/members opens the Club members tab, everything else the Planning groups tab', () => {
  assert.equal(resolveGroupsMembersTab('/planning/members'), 'members');
  assert.equal(resolveGroupsMembersTab('/planning/members/'), 'members');
  assert.equal(resolveGroupsMembersTab('/Planning/Members'), 'members');
  assert.equal(resolveGroupsMembersTab('/planning/groups'), 'groups');
  assert.equal(resolveGroupsMembersTab(''), 'groups');
  assert.equal(resolveGroupsMembersTab(undefined), 'groups');
});

test('each tab maps back to its own route', () => {
  assert.equal(groupsMembersTabPath('groups'), '/planning/groups');
  assert.equal(groupsMembersTabPath('members'), '/planning/members');
  for (const tab of ['groups', 'members'] as const) {
    assert.equal(resolveGroupsMembersTab(groupsMembersTabPath(tab)), tab);
  }
});

test('compliance percent and tone hide unknown values', () => {
  assert.equal(toCompliancePercent(null), null);
  assert.equal(toCompliancePercent(undefined), null);
  assert.equal(toCompliancePercent(Number.NaN), null);
  assert.equal(toCompliancePercent(0.856), 86);
  assert.equal(toCompliancePercent(-0.2), 0);
  assert.equal(getComplianceTone(null), null);
  assert.equal(getComplianceTone(0.8), 'actual');
  assert.equal(getComplianceTone(0.6), 'partial');
  assert.equal(getComplianceTone(0.58), 'missed');
});

test('Garmin badge follows the roster garminStatus and hides unknown values', () => {
  assert.deepEqual(getGarminStatusBadge('connected'), { tone: 'actual', label: 'Connected' });
  assert.deepEqual(getGarminStatusBadge('needs_reconnect'), { tone: 'partial', label: 'Reconnect' });
  assert.deepEqual(getGarminStatusBadge('not_connected'), { tone: 'neutral', label: 'Not connected' });
  assert.equal(getGarminStatusBadge(null), null);
  assert.equal(getGarminStatusBadge('other'), null);
});

test('role tones are neutral: a role is not a status colour', () => {
  assert.equal(getMemberRoleTone('Owner'), 'neutral');
  assert.equal(getMemberRoleTone('admin'), 'neutral');
  assert.equal(getMemberRoleTone('coach'), 'neutral');
  assert.equal(getMemberRoleTone('athlete'), 'neutral');
  assert.equal(getMemberRoleTone(undefined), 'neutral');
});

test('removing a member keeps the other ids once', () => {
  assert.deepEqual(removeAthleteFromGroup(['a', 'b', 'a', '', 'c'], 'b'), ['a', 'c']);
  assert.deepEqual(removeAthleteFromGroup([], 'b'), []);
});

test('selected group falls back to the first group', () => {
  assert.equal(resolveSelectedGroupId(['g1', 'g2'], 'g2'), 'g2');
  assert.equal(resolveSelectedGroupId(['g1', 'g2'], 'gone'), 'g1');
  assert.equal(resolveSelectedGroupId([], 'g1'), '');
});

test('owner totals sum the club list', () => {
  assert.deepEqual(summarizeOwnerClubs([]), { clubs: 0, coaches: 0, athletes: 0 });
  assert.deepEqual(
    summarizeOwnerClubs([{ coachCount: 2, athleteCount: 10 }, { coachCount: 0, athleteCount: null }]),
    { clubs: 2, coaches: 2, athletes: 10 },
  );
});

test('pluralize', () => {
  assert.equal(pluralize(1, 'coach', 'coaches'), '1 coach');
  assert.equal(pluralize(3, 'coach', 'coaches'), '3 coaches');
  assert.equal(pluralize(0, 'group'), '0 groups');
});
