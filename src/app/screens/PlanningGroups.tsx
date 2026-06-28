import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Pencil, Plus, RefreshCw, Trash2, UsersRound } from 'lucide-react';
import { BottomNav } from '../components/BottomNav';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Checkbox } from '../components/ui/checkbox';
import { Textarea } from '../components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import {
  createPlanningGroup,
  deletePlanningGroup,
  getPlanningAthletes,
  getPlanningGroups,
  updatePlanningGroup,
} from '../api/coach';
import type { Athlete, AthleteGroup, CreatePlanningGroupRequest } from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { toApiError } from '../api/client';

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

export function PlanningGroups() {
  const { clubId, coachEmail } = getPlanningSession();
  const [groups, setGroups] = useState<AthleteGroup[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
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
  }, [clubId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const athleteMap = useMemo(() => {
    const map = new Map<string, Athlete>();
    athletes.forEach((athlete) => map.set(athlete.athleteId, athlete));
    return map;
  }, [athletes]);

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
        await createPlanningGroup(payload);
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

  return (
    <div className="min-h-screen bg-zinc-950 pb-24 text-white">
      <div className="px-4 pb-4 pt-8 pt-safe">
        <h1 className="text-2xl font-bold">Planning Groups</h1>
        <p className="mt-2 text-sm text-zinc-400">Create and maintain athlete groups for assignment workflows.</p>
      </div>

      <div className="space-y-3 px-4">
        {success ? (
          <Card className="border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</Card>
        ) : null}
        {error ? (
          <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</Card>
        ) : null}

        <Card className="border-zinc-800 bg-zinc-900/60 p-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-zinc-400">{sortedGroups.length} groups</p>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" className="border-zinc-700" onClick={() => void loadData()}>
                <RefreshCw className="mr-1 h-3.5 w-3.5" />
                Refresh
              </Button>
              <Button type="button" size="sm" onClick={openCreate}>
                <Plus className="mr-1 h-3.5 w-3.5" />
                New group
              </Button>
            </div>
          </div>
        </Card>

        {loading ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-8 text-center">
            <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-400" />
            <p className="text-sm text-zinc-400">Loading groups...</p>
          </Card>
        ) : sortedGroups.length === 0 ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-8 text-center">
            <UsersRound className="mx-auto mb-2 h-5 w-5 text-zinc-500" />
            <p className="text-sm text-zinc-400">No groups yet in this club.</p>
          </Card>
        ) : (
          <div className="space-y-2">
            {sortedGroups.map((group) => (
              <Card key={group.groupId} className="border-zinc-800 bg-zinc-900/60 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-zinc-100">{group.name}</p>
                    <p className="mt-1 text-xs text-zinc-400">{group.notes || 'No notes'}</p>
                    <p className="mt-1 text-xs text-zinc-500">{group.memberCount} members</p>
                    <p className="mt-1 text-xs text-zinc-500">
                      {group.memberAthleteIds
                        .map((id) => athleteMap.get(id))
                        .filter(Boolean)
                        .slice(0, 3)
                        .map((athlete) => athleteDisplay(athlete as Athlete))
                        .join(' · ') || 'No members selected'}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-zinc-400 hover:text-zinc-200"
                      onClick={() => openEdit(group)}
                      title="Edit"
                      aria-label={`Edit group ${group.name}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-zinc-400 hover:text-red-300"
                      onClick={() => setDeleteTarget(group)}
                      disabled={deletingGroupId === group.groupId}
                      title="Delete"
                      aria-label={`Delete group ${group.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-zinc-800 bg-zinc-950 text-white sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit group' : 'Create group'}</DialogTitle>
            <DialogDescription className="text-zinc-400">
              Athletes can belong to only one active group.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Group name</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))}
                className="border-zinc-700 bg-zinc-900"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Textarea
                value={form.notes}
                onChange={(e) => setForm((current) => ({ ...current, notes: e.target.value }))}
                className="border-zinc-700 bg-zinc-900"
              />
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-zinc-200">Members</p>
              {sortedAthletes.length === 0 ? (
                <Card className="border-zinc-800 bg-zinc-900/50 p-3 text-xs text-zinc-500">
                  No athletes available yet. Create athletes first.
                </Card>
              ) : (
                <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border border-zinc-800 bg-zinc-900/50 p-2">
                  {sortedAthletes.map((athlete) => {
                    const checked = form.memberAthleteIds.includes(athlete.athleteId);
                    const membership = athleteGroupMembershipMap.get(athlete.athleteId);
                    const isInCurrentGroup = membership?.groupId === editing?.groupId;
                    const isDisabled = Boolean(membership && !isInCurrentGroup);

                    return (
                      <label
                        key={athlete.athleteId}
                        className={`flex items-start gap-2 rounded-md px-2 py-1.5 ${isDisabled ? 'opacity-60' : 'cursor-pointer hover:bg-zinc-800/60'}`}
                        title={isDisabled ? `Already in group: ${membership?.groupName}` : undefined}
                      >
                        <Checkbox
                          checked={checked}
                          disabled={isDisabled}
                          onCheckedChange={(value) => toggleAthlete(athlete.athleteId, Boolean(value))}
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-sm text-zinc-200">{athleteDisplay(athlete)}</span>
                          <span className="block truncate text-xs text-zinc-500">{athlete.email}</span>
                          {isDisabled ? (
                            <span className="block truncate text-xs text-amber-300">
                              Already in group: {membership?.groupName}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {formError ? (
            <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{formError}</Card>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" className="border-zinc-700" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void saveGroup()} disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save group' : 'Create group'}
            </Button>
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
        <DialogContent className="border-zinc-800 bg-zinc-950 text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete group?</DialogTitle>
            <DialogDescription className="text-zinc-400">
              This will delete this group. Athletes will not be deleted.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button type="button" variant="outline" className="border-zinc-700" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => deleteTarget ? void handleDelete(deleteTarget) : undefined}
              disabled={!deleteTarget || deletingGroupId === deleteTarget.groupId}
            >
              {deleteTarget && deletingGroupId === deleteTarget.groupId ? 'Deleting...' : 'Delete group'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BottomNav />
    </div>
  );
}
