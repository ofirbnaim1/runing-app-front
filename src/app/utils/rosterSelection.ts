// B6: multi-select on the Athletes roster. Pure helpers for the checkboxes, the bulk bar and
// "Add to group". The backend allows one active group per athlete (PUT /api/coach/groups/{id}
// refuses an athlete that is in another active group), so adding first takes the athletes out of
// their old group, then saves the new group's member list.

import { t, tn } from '../i18n/i18n.ts';

export type SelectionState = 'none' | 'some' | 'all';

export function toggleSelected(selected: ReadonlySet<string>, id: string, checked: boolean): Set<string> {
  const next = new Set(selected);
  if (checked) next.add(id);
  else next.delete(id);
  return next;
}

/** The header checkbox: selects or clears every visible athlete, keeping hidden ones as they are. */
export function setVisibleSelected(selected: ReadonlySet<string>, visibleIds: readonly string[], checked: boolean): Set<string> {
  const next = new Set(selected);
  visibleIds.forEach((id) => (checked ? next.add(id) : next.delete(id)));
  return next;
}

export function visibleSelectionState(selected: ReadonlySet<string>, visibleIds: readonly string[]): SelectionState {
  if (visibleIds.length === 0) return 'none';
  const count = visibleIds.filter((id) => selected.has(id)).length;
  if (count === 0) return 'none';
  return count === visibleIds.length ? 'all' : 'some';
}

/** Drops ids of athletes that are gone (deleted, or no longer in the club). */
export function pruneSelected(selected: ReadonlySet<string>, existingIds: Iterable<string>): Set<string> {
  const existing = new Set(existingIds);
  const next = new Set([...selected].filter((id) => existing.has(id)));
  return next.size === selected.size ? (selected as Set<string>) : next;
}

export function describeSelectedCount(count: number): string {
  return t('{count} selected', { count });
}

export type RosterGroupLike = {
  groupId: string;
  name: string;
  notes: string;
  memberAthleteIds: string[];
  status?: string;
};

export type GroupMembershipUpdate = {
  groupId: string;
  name: string;
  notes: string;
  memberAthleteIds: string[];
};

export type AddToGroupPlan = {
  /** Saved in order: old groups first (athletes taken out), the target group last. */
  updates: GroupMembershipUpdate[];
  added: number;
  /** Athletes taken out of another active group. */
  moved: number;
  alreadyIn: number;
};

export function planAddToGroup(groups: readonly RosterGroupLike[], targetGroupId: string, athleteIds: readonly string[]): AddToGroupPlan | null {
  const target = groups.find((group) => group.groupId === targetGroupId);
  if (!target) return null;
  const ids = [...new Set(athleteIds)];
  const current = new Set(target.memberAthleteIds);
  const toAdd = ids.filter((id) => !current.has(id));
  const updates: GroupMembershipUpdate[] = [];
  let moved = 0;
  groups.forEach((group) => {
    if (group.groupId === targetGroupId || group.status === 'archived') return;
    const leaving = group.memberAthleteIds.filter((id) => toAdd.includes(id));
    if (leaving.length === 0) return;
    moved += leaving.length;
    updates.push({
      groupId: group.groupId,
      name: group.name,
      notes: group.notes,
      memberAthleteIds: group.memberAthleteIds.filter((id) => !toAdd.includes(id)),
    });
  });
  if (toAdd.length > 0) {
    updates.push({
      groupId: target.groupId,
      name: target.name,
      notes: target.notes,
      memberAthleteIds: [...target.memberAthleteIds, ...toAdd],
    });
  }
  return { updates, added: toAdd.length, moved, alreadyIn: ids.length - toAdd.length };
}

export function describeAddToGroupResult(plan: AddToGroupPlan, groupName: string): string {
  if (plan.added === 0) return t('They are already in {group}.', { group: groupName });
  const athletes = tn(plan.added, '{count} athlete', '{count} athletes');
  const parts = [t('Added {athletes} to {group}.', { athletes, group: groupName })];
  if (plan.moved > 0) parts.push(tn(plan.moved, '{count} left their old group.', '{count} left their old group.'));
  if (plan.alreadyIn > 0) parts.push(tn(plan.alreadyIn, '{count} was already in it.', '{count} were already in it.'));
  return parts.join(' ');
}

/** What the confirm step says about moves before saving. */
export function describeAddToGroupPreview(plan: AddToGroupPlan): string {
  if (plan.added === 0) return t('Everyone selected is already in this group.');
  if (plan.moved === 0) return '';
  return tn(
    plan.moved,
    '{count} athlete is in another group and moves to this one. An athlete is in one group at a time.',
    '{count} athletes are in another group and move to this one. An athlete is in one group at a time.',
  );
}
