import { useCallback, useEffect, useMemo, useState } from 'react';
import { t } from '../i18n/i18n.ts';
import { Link } from 'react-router';
import { MoreHorizontal, Pencil, Plus, RefreshCw, Trash2, UserPlus, UsersRound } from 'lucide-react';
import { Checkbox } from '../components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { GlassAvatar, GlassCard, GlassEmptyState, GlassLoadingState, ToneBadge } from '../components/glass';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../components/ui/dropdown-menu';
import { athleteViewSearch } from '../navigation/athleteViewUrl';
import { ShellTopbarActions, useIsDesktopShell } from '../components/shell/ShellSlots';
import {
  createPlanningGroup,
  deletePlanningGroup,
  getPlanningAthletes,
  getPlanningGroups,
  updatePlanningGroup,
} from '../api/coach';
import { getGroupsRoster, type GroupsRosterGroup, type GroupsRosterResponse } from '../api/groups-roster';
import { PlanScoresInline } from '../components/PlanScores';
import { buildPlanScores, type PlanScores } from '../utils/planScores';
import type { Athlete, AthleteGroup, CreatePlanningGroupRequest } from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { toApiError } from '../api/client';
import {
  pluralize,
  removeAthleteFromGroup,
} from '../utils/groupsMembers';

type GroupFormState = {
  name: string;
  notes: string;
  memberAthleteIds: string[];
};

const AVATARS_SHOWN = 5;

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

const NO_SCORES: PlanScores = { adherence: null, execution: null };

// Adherence (done of due) and execution (on target) from the D3 roster, never blended.
function groupScores(group: GroupsRosterGroup | undefined): PlanScores {
  if (!group) return NO_SCORES;
  return buildPlanScores({
    doneCount: group.doneCount,
    dueCount: group.dueCount,
    missedCount: group.missedCount,
    adherenceRate: group.adherence,
    executionScore: group.compliance,
  });
}

/** Planning groups tab of the Groups & Club screen: list, selected group, create / edit / delete, membership. */
export function PlanningGroupsPanel() {
  const isDesktop = useIsDesktopShell();
  const { clubId, coachEmail } = getPlanningSession();
  const [groups, setGroups] = useState<AthleteGroup[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [roster, setRoster] = useState<GroupsRosterResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [editing, setEditing] = useState<AthleteGroup | null>(null);
  const [form, setForm] = useState<GroupFormState>(emptyForm);
  const [deletingGroupId, setDeletingGroupId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AthleteGroup | null>(null);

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
        throw new Error(t('Group name is required.'));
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
        setSuccess(t('Group updated.'));
      } else {
        await createPlanningGroup(payload);
        setSuccess(t('Group created.'));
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

  const handleDelete = async (group: AthleteGroup) => {
    try {
      setDeletingGroupId(group.groupId);
      setError('');
      setSuccess('');
      await deletePlanningGroup(clubId, coachEmail, group.groupId);
      setDeleteTarget(null);
      setSuccess(t('Group deleted.'));
      await loadData();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setDeletingGroupId('');
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ShellTopbarActions>
        <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={openCreate}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('New group')}
        </button>
      </ShellTopbarActions>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <p className="g-small g-sub m-0">{pluralize(sortedGroups.length, 'group')}</p>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {/* The computer has it in the top bar; the phone has none, so it sits here, ready while the list loads. */}
          {isDesktop ? null : (
            <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={openCreate} data-testid="groups-new-phone">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('New group')}
            </button>
          )}
          <button type="button" className="g-btn g-btn-sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {loading ? t('Refreshing...') : t('Refresh')}
          </button>
        </div>
      </div>

      {success ? <p className="g-tile m-0 px-4 py-3 text-sm text-actual" role="status">{success}</p> : null}
      {error ? <p className="g-tile m-0 px-4 py-3 text-sm text-missed" role="alert">{error}</p> : null}

      {loading && groups.length === 0 ? <GlassLoadingState /> : null}
      {!loading && groups.length === 0 && !error ? (
        <GlassEmptyState
          icon={<UsersRound />}
          title={t('No groups yet in this club.')}
          description={t('Create a group to plan workouts for several athletes at once.')}
          action={<button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={openCreate}>{t('New group')}</button>}
        />
      ) : null}

      {groups.length > 0 ? (
        <ul aria-label={t('Groups')} className="m-0 grid min-w-0 list-none grid-cols-1 gap-3 p-0 md:grid-cols-2 xl:grid-cols-3" data-testid="group-cards">
          {sortedGroups.map((group) => {
            const scores = groupScores(rosterGroups.get(group.groupId));
            const members = group.memberAthleteIds
              .map((id) => athleteMap.get(id))
              .filter((athlete): athlete is Athlete => Boolean(athlete));
            const shown = members.slice(0, AVATARS_SHOWN);
            const rosterHref = `/planning/athletes?group=${encodeURIComponent(group.groupId)}`;
            return (
              <GlassCard key={group.groupId} as="li" className="flex min-w-0 flex-col gap-3" data-testid="group-card">
                <div className="flex min-w-0 items-start gap-2">
                  <Link
                    to={rosterHref}
                    className="flex min-w-0 flex-1 flex-col gap-1 text-start text-inherit no-underline"
                    aria-label={t('Show {name} in the roster', { name: group.name })}
                    data-testid="group-roster-link"
                  >
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="g-h3 min-w-0 break-words">{group.name}</span>
                      {group.status === 'archived' ? <ToneBadge tone="neutral" plain>{t('Archived')}</ToneBadge> : null}
                    </span>
                    <span className="g-small g-sub">{pluralize(group.memberCount, 'athlete')}</span>
                    {group.notes ? <span className="g-small g-muted break-words">{group.notes}</span> : null}
                    <PlanScoresInline scores={scores} className="mt-0.5" />
                  </Link>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" className="g-icon-btn shrink-0" title={t('More actions')} aria-label={t('More actions for {name}', { name: group.name })}>
                        <MoreHorizontal aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" sideOffset={8} className="z-[60] w-52">
                      <DropdownMenuItem onClick={() => openEdit(group)} aria-label={t('Edit group {name}', { name: group.name })}>
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                        {t('Edit')}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => openEdit(group)}>
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                        {t('Add athletes')}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => setDeleteTarget(group)}
                        disabled={deletingGroupId === group.groupId}
                        aria-label={t('Delete group {name}', { name: group.name })}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        {t('Delete')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                {members.length === 0 ? (
                  <p className="g-small g-muted m-0">{t('No athletes in this group yet. Use Add athletes to choose them.')}</p>
                ) : (
                  <ul className="m-0 flex list-none flex-wrap items-center gap-2 p-0" aria-label={t('Members of {name}', { name: group.name })}>
                    {shown.map((athlete) => {
                      const name = athleteDisplay(athlete);
                      return (
                        <li key={athlete.athleteId} className="min-w-0">
                          <Link
                            to={`/planning/athlete-view${athleteViewSearch({ view: 'athlete', athleteId: athlete.athleteId, groupId: '' })}`}
                            className="flex min-h-11 min-w-11 items-center justify-center rounded-full"
                            title={name}
                            aria-label={name}
                          >
                            <GlassAvatar name={name} email={athlete.email} imageUrl={athlete.profileImageUrl} size="sm" />
                          </Link>
                        </li>
                      );
                    })}
                    {members.length > shown.length ? (
                      <li className="min-w-0">
                        <Link to={rosterHref} className="g-link g-small">{t('+{count} more', { count: members.length - shown.length })}</Link>
                      </li>
                    ) : null}
                  </ul>
                )}
              </GlassCard>
            );
          })}
          <li className="min-w-0">
            <button
              type="button"
              onClick={openCreate}
              className="g-card flex h-full min-h-[96px] w-full items-center justify-center gap-2 border border-dashed border-white/15 p-4 text-sm font-semibold text-g-text-2"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('New group')}
            </button>
          </li>
        </ul>
      ) : null}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? t('Edit group') : t('Create group')}</DialogTitle>
            <DialogDescription>
              {t('Athletes can belong to only one active group.')}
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
              <label htmlFor="planning-group-name">{t('Group name')}</label>
              <input
                id="planning-group-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))}
                required
              />
            </div>

            <div className="g-field">
              <label htmlFor="planning-group-notes">{t('Notes')}</label>
              <textarea
                id="planning-group-notes"
                value={form.notes}
                onChange={(e) => setForm((current) => ({ ...current, notes: e.target.value }))}
              />
            </div>

            <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
              <legend className="g-field-label mb-2">{t('Members')}</legend>
              {sortedAthletes.length === 0 ? (
                <p className="g-tile g-small g-muted m-0 p-3">
                  {t('No athletes available yet. Create athletes first.')}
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
                        title={isDisabled ? t('Already in group: {name}', { name: membership?.groupName ?? '' }) : undefined}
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
                              {t('Already in group: {name}', { name: membership?.groupName ?? '' })}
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
              {t('Cancel')}
            </button>
            <button type="submit" form="planning-group-form" className="g-btn g-btn-accent" disabled={saving}>
              {saving ? t('Saving...') : editing ? t('Save group') : t('Create group')}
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
            <DialogTitle>{t('Delete group?')}</DialogTitle>
            <DialogDescription>
              {t('This will delete this group. Athletes will not be deleted.')}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <button type="button" className="g-btn" onClick={() => setDeleteTarget(null)}>
              {t('Cancel')}
            </button>
            <button
              type="button"
              className="g-btn border-missed/40 text-missed"
              onClick={() => deleteTarget ? void handleDelete(deleteTarget) : undefined}
              disabled={!deleteTarget || deletingGroupId === deleteTarget.groupId}
            >
              {deleteTarget && deletingGroupId === deleteTarget.groupId ? t('Deleting...') : t('Delete group')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
