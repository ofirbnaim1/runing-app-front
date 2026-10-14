import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, RefreshCw, Trash2, UserMinus, UserPlus, UsersRound } from 'lucide-react';
import { Checkbox } from '../components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { GlassAvatar, GlassCard, GlassEmptyState, GlassLoadingState, ProgressBar, ToneBadge } from '../components/glass';
import { ShellTopbarActions } from '../components/shell/ShellSlots';
import {
  createPlanningGroup,
  deletePlanningGroup,
  getPlanningAthletes,
  getPlanningGroups,
  updatePlanningGroup,
} from '../api/coach';
import { getGroupsRoster, type GroupsRosterResponse } from '../api/groups-roster';
import type { Athlete, AthleteGroup, CreatePlanningGroupRequest } from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { toApiError } from '../api/client';
import {
  getComplianceTone,
  getGarminStatusBadge,
  pluralize,
  removeAthleteFromGroup,
  resolveSelectedGroupId,
  toCompliancePercent,
} from '../utils/groupsMembers';

type GroupFormState = {
  name: string;
  notes: string;
  memberAthleteIds: string[];
};

type GroupMembershipInfo = {
  groupId: string;
  groupName: string;
};

function emptyForm(): GroupFormState {
  return {
    name: '',
    notes: '',
    memberAthleteIds: [],
  };
}

function athleteDisplay(athlete: Athlete) {
  return athlete.displayName || `${athlete.firstName} ${athlete.lastName}`.trim() || athlete.email;
}

function dedupeAthleteIds(ids: string[]) {
  return [...new Set(ids.filter(Boolean))];
}

const COMPLIANCE_TEXT_CLASS = { actual: 'text-actual', partial: 'text-partial', missed: 'text-missed' } as const;

/** Planning groups tab of the Groups & Club screen: list, selected group, create / edit / delete, membership. */
export function PlanningGroupsPanel({ aside }: { aside?: React.ReactNode }) {
  const { clubId, coachEmail } = getPlanningSession();
  const [groups, setGroups] = useState<AthleteGroup[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [roster, setRoster] = useState<GroupsRosterResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [editing, setEditing] = useState<AthleteGroup | null>(null);
  const [form, setForm] = useState<GroupFormState>(emptyForm);
  const [deletingGroupId, setDeletingGroupId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AthleteGroup | null>(null);
  const [removingAthleteId, setRemovingAthleteId] = useState('');

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      const [groupsResponse, athletesResponse] = await Promise.all([
        getPlanningGroups(clubId),
        getPlanningAthletes(clubId),
      ]);

      setGroups(groupsResponse.items);
      setAthletes(athletesResponse.items);
    } catch (err) {
      setError(toApiError(err).message);
      setGroups([]);
      setAthletes([]);
    } finally {
      setLoading(false);
    }

    // Group compliance and Garmin status come from the D3 roster. It is optional: when the
    // endpoint is missing or fails, the metrics are hidden instead of showing made-up numbers.
    try {
      setRoster(await getGroupsRoster());
    } catch {
      setRoster(null);
    }
  }, [clubId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const athleteMap = useMemo(() => {
    const map = new Map<string, Athlete>();
    athletes.forEach((athlete) => map.set(athlete.athleteId, athlete));
    return map;
  }, [athletes]);

  const rosterAthletes = useMemo(
    () => new Map((roster?.athletes ?? []).map((athlete) => [athlete.athleteId, athlete])),
    [roster],
  );

  const rosterGroups = useMemo(
    () => new Map((roster?.groups ?? []).map((group) => [group.groupId, group])),
    [roster],
  );

  const athleteGroupMembershipMap = useMemo(() => {
    const map = new Map<string, GroupMembershipInfo>();

    groups.forEach((group) => {
      if (group.status === 'archived') return;
      group.memberAthleteIds.forEach((athleteId) => {
        if (!map.has(athleteId)) {
          map.set(athleteId, { groupId: group.groupId, groupName: group.name });
        }
      });
    });

    return map;
  }, [groups]);

  const sortedGroups = useMemo(
    () => [...groups].sort((a, b) => a.name.localeCompare(b.name)),
    [groups],
  );

  const sortedAthletes = useMemo(
    () => [...athletes].sort((a, b) => athleteDisplay(a).localeCompare(athleteDisplay(b))),
    [athletes],
  );

  useEffect(() => {
    setSelectedGroupId((current) => resolveSelectedGroupId(sortedGroups.map((group) => group.groupId), current));
  }, [sortedGroups]);

  const selectedGroup = sortedGroups.find((group) => group.groupId === selectedGroupId) ?? null;
  const selectedMembers = useMemo(
    () => (selectedGroup?.memberAthleteIds ?? [])
      .map((id) => athleteMap.get(id))
      .filter((athlete): athlete is Athlete => Boolean(athlete))
      .sort((a, b) => athleteDisplay(a).localeCompare(athleteDisplay(b))),
    [athleteMap, selectedGroup],
  );

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (group: AthleteGroup) => {
    setEditing(group);
    setForm({
      name: group.name,
      notes: group.notes,
      memberAthleteIds: [...group.memberAthleteIds],
    });
    setFormError('');
    setFormOpen(true);
  };

  const toggleAthlete = (athleteId: string, checked: boolean) => {
    setForm((current) => {
      const set = new Set(current.memberAthleteIds);
      if (checked) {
        set.add(athleteId);
      } else {
        set.delete(athleteId);
      }

      return {
        ...current,
        memberAthleteIds: dedupeAthleteIds([...set]),
      };
    });
  };

  const saveGroup = async () => {
    try {
      setSaving(true);
      setFormError('');
      setError('');
      setSuccess('');

      const name = form.name.trim();
      if (!name) {
        throw new Error('Group name is required.');
      }

      const payload: CreatePlanningGroupRequest = {
        clubId,
        coachEmail,
        name,
        notes: form.notes.trim(),
        memberAthleteIds: dedupeAthleteIds(form.memberAthleteIds),
      };

      if (editing) {
        await updatePlanningGroup(editing.groupId, payload);
        setSuccess('Group updated.');
      } else {
        const created = await createPlanningGroup(payload);
        if (created?.groupId) {
          setSelectedGroupId(created.groupId);
        }
        setSuccess('Group created.');
      }

      setFormOpen(false);
      setEditing(null);
      await loadData();
    } catch (err) {
      setFormError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  // "Remove" on a member row: the same group update as the edit dialog, without that athlete.
  const removeMember = async (group: AthleteGroup, athlete: Athlete) => {
    try {
      setRemovingAthleteId(athlete.athleteId);
      setError('');
      setSuccess('');
      const payload: CreatePlanningGroupRequest = {
        clubId,
        coachEmail,
        name: group.name,
        notes: group.notes,
        memberAthleteIds: removeAthleteFromGroup(group.memberAthleteIds, athlete.athleteId),
      };
      await updatePlanningGroup(group.groupId, payload);
      setSuccess(`${athleteDisplay(athlete)} removed from ${group.name}.`);
      await loadData();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setRemovingAthleteId('');
    }
  };

  const handleDelete = async (group: AthleteGroup) => {
    try {
      setDeletingGroupId(group.groupId);
      setError('');
      setSuccess('');
      await deletePlanningGroup(clubId, coachEmail, group.groupId);
      setDeleteTarget(null);
      setSuccess('Group deleted.');
      await loadData();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setDeletingGroupId('');
    }
  };

  const selectedCompliance = selectedGroup ? rosterGroups.get(selectedGroup.groupId)?.compliance : null;
  const selectedCompliancePercent = toCompliancePercent(selectedCompliance);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ShellTopbarActions>
        <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={openCreate}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New group
        </button>
      </ShellTopbarActions>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <p className="g-small g-sub m-0">{pluralize(sortedGroups.length, 'group')}</p>
        <button type="button" className="g-btn g-btn-sm" onClick={() => void loadData()} disabled={loading}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {success ? <p className="g-tile m-0 px-4 py-3 text-sm text-actual" role="status">{success}</p> : null}
      {error ? <p className="g-tile m-0 px-4 py-3 text-sm text-missed" role="alert">{error}</p> : null}

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* Group list: 2-up cards on mobile, a single column on desktop. */}
        <section aria-label="Groups" className="min-w-0">
          {loading && groups.length === 0 ? (
            <GlassLoadingState />
          ) : (
            <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 lg:grid-cols-1">
              {sortedGroups.map((group) => {
                const selected = group.groupId === selectedGroupId;
                const compliance = rosterGroups.get(group.groupId)?.compliance;
                const percent = toCompliancePercent(compliance);
                const tone = getComplianceTone(compliance);
                const avatars = group.memberAthleteIds
                  .map((id) => athleteMap.get(id))
                  .filter((athlete): athlete is Athlete => Boolean(athlete));
                return (
                  <li key={group.groupId} className="min-w-0">
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setSelectedGroupId(group.groupId)}
                      className={`g-glass g-card flex h-full w-full min-w-0 flex-col gap-2 p-4 text-left transition lg:p-5 ${selected ? 'ring-1 ring-g-accent/60' : ''}`}
                    >
                      <span className="g-small g-muted">{pluralize(group.memberCount, 'athlete')}</span>
                      <span className="flex min-w-0 items-start justify-between gap-2">
                        <span className="g-h3 min-w-0 break-words">{group.name}</span>
                        {group.status === 'archived' ? <ToneBadge tone="neutral" plain>Archived</ToneBadge> : null}
                      </span>
                      {group.notes ? <span className="g-small g-muted hidden truncate lg:block">{group.notes}</span> : null}
                      {percent !== null && tone ? (
                        <ProgressBar
                          value={percent}
                          tone={tone === 'actual' ? 'accent' : tone}
                          valueLabel={`${percent}%`}
                          label="Compliance"
                          className="mt-auto"
                        />
                      ) : null}
                      {avatars.length > 0 ? (
                        <span className="hidden items-center gap-1.5 lg:flex" aria-hidden="true">
                          {avatars.slice(0, 4).map((athlete) => (
                            <GlassAvatar key={athlete.athleteId} name={athleteDisplay(athlete)} email={athlete.email} imageUrl={athlete.profileImageUrl} size="sm" />
                          ))}
                          {avatars.length > 4 ? <span className="g-small g-muted">+{avatars.length - 4}</span> : null}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
              <li className="min-w-0">
                <button
                  type="button"
                  onClick={openCreate}
                  className="g-card flex h-full min-h-[96px] w-full items-center justify-center gap-2 border border-dashed border-white/15 p-4 text-sm font-semibold text-g-text-2"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New group
                </button>
              </li>
            </ul>
          )}
        </section>

        {/* Selected group: members, Garmin status, weekly compliance, membership actions. */}
        <GlassCard as="section" variant="solid" aria-labelledby="selected-group-title" className="flex min-w-0 flex-col gap-3">
          {!selectedGroup ? (
            loading ? (
              <GlassLoadingState variant="inline" />
            ) : (
              <GlassEmptyState
                variant="none"
                icon={<UsersRound />}
                title="No groups yet in this club."
                description="Create a group to plan workouts for several athletes at once."
                action={<button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={openCreate}>New group</button>}
              />
            )
          ) : (
            <>
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="g-h2 m-0 break-words" id="selected-group-title">{selectedGroup.name}</h2>
                  <p className="g-small g-muted m-0">
                    {pluralize(selectedGroup.memberCount, 'member')}
                    {selectedCompliancePercent !== null ? ` · ${selectedCompliancePercent}% compliance this week` : ''}
                  </p>
                  {selectedGroup.notes ? <p className="g-small g-sub m-0 mt-1 break-words">{selectedGroup.notes}</p> : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="g-btn g-btn-sm" onClick={() => openEdit(selectedGroup)} aria-label={`Edit group ${selectedGroup.name}`}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    Edit
                  </button>
                  <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={() => openEdit(selectedGroup)}>
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    Assign athletes
                  </button>
                  <button
                    type="button"
                    className="g-icon-btn"
                    onClick={() => setDeleteTarget(selectedGroup)}
                    disabled={deletingGroupId === selectedGroup.groupId}
                    title="Delete"
                    aria-label={`Delete group ${selectedGroup.name}`}
                  >
                    <Trash2 />
                  </button>
                </div>
              </div>

              {selectedMembers.length === 0 ? (
                <p className="g-small g-muted m-0">No members selected. Use Assign athletes to add them.</p>
              ) : (
                <ul className="m-0 flex list-none flex-col p-0" aria-label={`Members of ${selectedGroup.name}`}>
                  {selectedMembers.map((athlete) => {
                    const rosterAthlete = rosterAthletes.get(athlete.athleteId);
                    const garmin = getGarminStatusBadge(rosterAthlete?.garminStatus);
                    const percent = toCompliancePercent(rosterAthlete?.weekCompliance);
                    const tone = getComplianceTone(rosterAthlete?.weekCompliance);
                    const name = athleteDisplay(athlete);
                    return (
                      <li key={athlete.athleteId} className="flex min-w-0 items-center gap-3 border-t border-g-hair py-2.5 first:border-t-0">
                        <GlassAvatar name={name} email={athlete.email} imageUrl={athlete.profileImageUrl} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{name}</span>
                          {garmin ? (
                            <span className="mt-1 block lg:hidden"><ToneBadge tone={garmin.tone}>{garmin.label}</ToneBadge></span>
                          ) : null}
                        </span>
                        {garmin ? <span className="hidden lg:inline-flex"><ToneBadge tone={garmin.tone}>{garmin.label}</ToneBadge></span> : null}
                        {percent !== null && tone ? (
                          <span className={`g-num g-small w-10 shrink-0 text-right ${COMPLIANCE_TEXT_CLASS[tone]}`} title="Compliance this week">
                            {percent}%
                          </span>
                        ) : null}
                        <button
                          type="button"
                          className="g-btn g-btn-sm shrink-0"
                          onClick={() => void removeMember(selectedGroup, athlete)}
                          disabled={Boolean(removingAthleteId)}
                          aria-label={`Remove ${name} from ${selectedGroup.name}`}
                        >
                          <UserMinus className="h-4 w-4 lg:hidden" aria-hidden="true" />
                          <span className="hidden lg:inline">{removingAthleteId === athlete.athleteId ? 'Removing...' : 'Remove'}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </GlassCard>

        {aside ? <div className="hidden min-w-0 lg:block">{aside}</div> : null}
      </div>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit group' : 'Create group'}</DialogTitle>
            <DialogDescription>
              Athletes can belong to only one active group.
            </DialogDescription>
          </DialogHeader>

          <form
            id="planning-group-form"
            className="flex min-w-0 flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!saving) {
                void saveGroup();
              }
            }}
          >
            <div className="g-field">
              <label htmlFor="planning-group-name">Group name</label>
              <input
                id="planning-group-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))}
                required
              />
            </div>

            <div className="g-field">
              <label htmlFor="planning-group-notes">Notes</label>
              <textarea
                id="planning-group-notes"
                value={form.notes}
                onChange={(e) => setForm((current) => ({ ...current, notes: e.target.value }))}
              />
            </div>

            <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
              <legend className="g-field-label mb-2">Members</legend>
              {sortedAthletes.length === 0 ? (
                <p className="g-tile g-small g-muted m-0 p-3">
                  No athletes available yet. Create athletes first.
                </p>
              ) : (
                <div className="g-tile max-h-56 space-y-1 overflow-y-auto p-2">
                  {sortedAthletes.map((athlete) => {
                    const checked = form.memberAthleteIds.includes(athlete.athleteId);
                    const membership = athleteGroupMembershipMap.get(athlete.athleteId);
                    const isInCurrentGroup = membership?.groupId === editing?.groupId;
                    const isDisabled = Boolean(membership && !isInCurrentGroup);

                    return (
                      <label
                        key={athlete.athleteId}
                        className={`flex items-start gap-2 rounded-md px-2 py-1.5 ${isDisabled ? 'opacity-60' : 'cursor-pointer hover:bg-white/5'}`}
                        title={isDisabled ? `Already in group: ${membership?.groupName}` : undefined}
                      >
                        <Checkbox
                          checked={checked}
                          disabled={isDisabled}
                          onCheckedChange={(value) => toggleAthlete(athlete.athleteId, Boolean(value))}
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-sm">{athleteDisplay(athlete)}</span>
                          <span className="g-small g-muted block truncate">{athlete.email}</span>
                          {isDisabled ? (
                            <span className="g-small block truncate text-partial">
                              Already in group: {membership?.groupName}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>

            {formError ? <p className="g-small m-0 text-missed" role="alert">{formError}</p> : null}
          </form>

          <DialogFooter>
            <button type="button" className="g-btn" onClick={() => setFormOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="planning-group-form" className="g-btn g-btn-accent" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save group' : 'Create group'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete group?</DialogTitle>
            <DialogDescription>
              This will delete this group. Athletes will not be deleted.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <button type="button" className="g-btn" onClick={() => setDeleteTarget(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="g-btn border-missed/40 text-missed"
              onClick={() => deleteTarget ? void handleDelete(deleteTarget) : undefined}
              disabled={!deleteTarget || deletingGroupId === deleteTarget.groupId}
            >
              {deleteTarget && deletingGroupId === deleteTarget.groupId ? 'Deleting...' : 'Delete group'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
