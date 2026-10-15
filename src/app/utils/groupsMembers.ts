// Pure helpers for the merged Glass "Groups & Club" screen (/planning/groups + /planning/members)
// and the Owner dashboard. No React here so the rules are unit-tested with node --test.

import { t, tn } from '../i18n/i18n.ts';

export type GroupsMembersTab = 'groups' | 'members';

export const GROUPS_TAB_PATH = '/planning/groups';
export const MEMBERS_TAB_PATH = '/planning/members';

/** Which tab a route opens: /planning/members opens Club members, everything else Planning groups. */
export function resolveGroupsMembersTab(pathname: string | null | undefined): GroupsMembersTab {
  const normalized = (pathname || '').trim().toLowerCase().replace(/\/+$/, '');
  return normalized === MEMBERS_TAB_PATH ? 'members' : 'groups';
}

/** Route of a tab, so switching tabs keeps the URL (and back button / deep links) in sync. */
export function groupsMembersTabPath(tab: GroupsMembersTab): string {
  return tab === 'members' ? MEMBERS_TAB_PATH : GROUPS_TAB_PATH;
}

/** 0–1 compliance score as a whole percentage, or null when unknown / not a number. */
export function toCompliancePercent(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return Math.round(Math.min(Math.max(value, 0), 1.5) * 100);
}

export type ComplianceTone = 'actual' | 'partial' | 'missed';

/** Colour for a 0–1 compliance score: 80%+ on track, 60–79% partial, below 60% missed. */
export function getComplianceTone(value: number | null | undefined): ComplianceTone | null {
  const percent = toCompliancePercent(value);
  if (percent === null) {
    return null;
  }
  if (percent >= 80) return 'actual';
  if (percent >= 60) return 'partial';
  return 'missed';
}

export type BadgeDescriptor = {
  tone: 'actual' | 'planned' | 'partial' | 'missed' | 'neutral';
  label: string;
};

/** Garmin badge for a roster `garminStatus`; null when the status is unknown. */
export function getGarminStatusBadge(status: string | null | undefined): BadgeDescriptor | null {
  switch ((status || '').trim().toLowerCase()) {
    case 'connected':
      return { tone: 'actual', label: t('Connected') };
    case 'needs_reconnect':
      return { tone: 'partial', label: t('Reconnect') };
    case 'not_connected':
      return { tone: 'neutral', label: t('Not connected') };
    default:
      return null;
  }
}

/** Badge tone for a club role (owner / admin / coach / athlete). */
export function getMemberRoleTone(role: string | null | undefined): BadgeDescriptor['tone'] {
  // A role is not a status: no green / amber / red and no brand purple. The badge text names the role.
  void role;
  return 'neutral';
}

/** Member ids of a group without one athlete (used by "Remove" on a group member). */
export function removeAthleteFromGroup(memberAthleteIds: readonly string[], athleteId: string): string[] {
  return [...new Set(memberAthleteIds.filter((id) => Boolean(id) && id !== athleteId))];
}

/** Keeps the selected group when it still exists, otherwise the first one (or '' when none). */
export function resolveSelectedGroupId(groupIds: readonly string[], current: string): string {
  if (current && groupIds.includes(current)) {
    return current;
  }
  return groupIds[0] ?? '';
}

export type OwnerTotals = {
  clubs: number;
  coaches: number;
  athletes: number;
};

/** Totals for the owner stat tiles, summed from the club list (missing counts count as 0). */
export function summarizeOwnerClubs(
  clubs: ReadonlyArray<{ coachCount?: number | null; athleteCount?: number | null }>,
): OwnerTotals {
  return clubs.reduce<OwnerTotals>(
    (totals, club) => ({
      clubs: totals.clubs + 1,
      coaches: totals.coaches + (Number.isFinite(club.coachCount) ? Number(club.coachCount) : 0),
      athletes: totals.athletes + (Number.isFinite(club.athleteCount) ? Number(club.athleteCount) : 0),
    }),
    { clubs: 0, coaches: 0, athletes: 0 },
  );
}

/** "1 coach", "3 coaches". */
export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  switch (singular) {
    case 'member': return tn(count, '{count} member', '{count} members');
    case 'club': return tn(count, '{count} club', '{count} clubs');
    case 'coach': return tn(count, '{count} coach', '{count} coaches');
    case 'athlete': return tn(count, '{count} athlete', '{count} athletes');
    case 'group': return tn(count, '{count} group', '{count} groups');
    default: return `${count} ${count === 1 ? singular : plural}`;
  }
}
