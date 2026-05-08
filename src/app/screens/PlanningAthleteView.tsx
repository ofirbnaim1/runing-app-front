import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Loader2, RefreshCw } from 'lucide-react';
import { Link } from 'react-router';
import { BottomNav } from '../components/BottomNav';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Label } from '../components/ui/label';
import { Input } from '../components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import {
  getAthletePlannedWorkoutDetail,
  getPlanningAthletes,
  listAthletePlannedWorkouts,
} from '../api/coach';
import type { AssignedWorkout, Athlete, AthletePlannedWorkoutsQuery } from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { toApiError } from '../api/client';

type AthleteViewFilters = {
  status: string;
  dateFrom: string;
  dateTo: string;
};

function emptyFilters(): AthleteViewFilters {
  return {
    status: '',
    dateFrom: '',
    dateTo: '',
  };
}

function statusClass(status: string) {
  if (status === 'assigned') return 'bg-blue-500/20 text-blue-300 border-blue-500/30';
  if (status === 'completed') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
  if (status === 'cancelled') return 'bg-zinc-700/40 text-zinc-300 border-zinc-600';
  return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
}

function athleteDisplay(athlete: Athlete) {
  return athlete.displayName || `${athlete.firstName} ${athlete.lastName}`.trim() || athlete.email;
}

export function PlanningAthleteView() {
  const { clubId } = getPlanningSession();
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [selectedAthleteId, setSelectedAthleteId] = useState('');
  const [filters, setFilters] = useState<AthleteViewFilters>(emptyFilters);
  const [assignments, setAssignments] = useState<AssignedWorkout[]>([]);
  const [loadingAthletes, setLoadingAthletes] = useState(false);
  const [loadingAssignments, setLoadingAssignments] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailAssignment, setDetailAssignment] = useState<AssignedWorkout | null>(null);

  const selectedAthlete = useMemo(
    () => athletes.find((athlete) => athlete.athleteId === selectedAthleteId) ?? null,
    [athletes, selectedAthleteId],
  );

  const sortedAthletes = useMemo(
    () => [...athletes].sort((a, b) => athleteDisplay(a).localeCompare(athleteDisplay(b))),
    [athletes],
  );

  const sortedAssignments = useMemo(
    () => [...assignments].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [assignments],
  );

  const loadAthletes = useCallback(async () => {
    try {
      setLoadingAthletes(true);
      setError('');
      const response = await getPlanningAthletes(clubId);
      setAthletes(response.items);

      if (!selectedAthleteId && response.items.length > 0) {
        setSelectedAthleteId(response.items[0].athleteId);
      } else if (selectedAthleteId && !response.items.some((athlete) => athlete.athleteId === selectedAthleteId)) {
        setSelectedAthleteId('');
      }
    } catch (err) {
      setError(toApiError(err).message);
      setAthletes([]);
      setSelectedAthleteId('');
    } finally {
      setLoadingAthletes(false);
    }
  }, [clubId, selectedAthleteId]);

  const loadAssignments = useCallback(async () => {
    if (!selectedAthlete) {
      setAssignments([]);
      return;
    }

    try {
      setLoadingAssignments(true);
      setError('');
      setSuccess('');

      const query: AthletePlannedWorkoutsQuery = {
        clubId,
        athleteEmail: selectedAthlete.email,
      };

      if (filters.status) query.status = filters.status;
      if (filters.dateFrom) query.dateFrom = filters.dateFrom;
      if (filters.dateTo) query.dateTo = filters.dateTo;

      const response = await listAthletePlannedWorkouts(query);
      setAssignments(response.items);
    } catch (err) {
      setAssignments([]);
      setError(toApiError(err).message);
    } finally {
      setLoadingAssignments(false);
    }
  }, [clubId, filters.dateFrom, filters.dateTo, filters.status, selectedAthlete]);

  useEffect(() => {
    void loadAthletes();
  }, [loadAthletes]);

  useEffect(() => {
    void loadAssignments();
  }, [loadAssignments]);

  const setFilter = (key: keyof AthleteViewFilters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const resetFilters = () => {
    setFilters(emptyFilters());
  };

  const openDetail = async (assignment: AssignedWorkout) => {
    if (!selectedAthlete) {
      return;
    }

    try {
      setDetailLoading(true);
      setDetailError('');
      setDetailOpen(true);
      setDetailAssignment(null);

      const detail = await getAthletePlannedWorkoutDetail(assignment.assignedWorkoutId, {
        clubId,
        athleteEmail: selectedAthlete.email,
      });

      setDetailAssignment(detail);
    } catch (err) {
      setDetailError(toApiError(err).message);
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 pb-24 text-white">
      <div className="px-4 pb-4 pt-8 pt-safe">
        <h1 className="text-2xl font-bold">Athlete Planned View</h1>
        <p className="mt-2 text-sm text-zinc-400">Inspect assigned planned workouts for an athlete in the active club.</p>
      </div>

      <div className="space-y-3 px-4">
        {success ? (
          <Card className="border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</Card>
        ) : null}
        {error ? (
          <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</Card>
        ) : null}

        <Card className="space-y-3 border-zinc-800 bg-zinc-900/60 p-3">
          <div className="space-y-1">
            <Label>Athlete</Label>
            <select
              value={selectedAthleteId}
              onChange={(e) => setSelectedAthleteId(e.target.value)}
              className="h-9 w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100"
              disabled={loadingAthletes || sortedAthletes.length === 0}
            >
              <option value="">Select athlete</option>
              {sortedAthletes.map((athlete) => (
                <option key={athlete.athleteId} value={athlete.athleteId}>
                  {athleteDisplay(athlete)} ({athlete.email})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="space-y-1">
              <Label>Status</Label>
              <select
                value={filters.status}
                onChange={(e) => setFilter('status', e.target.value)}
                className="h-9 w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100"
              >
                <option value="">Default (backend)</option>
                <option value="assigned">assigned</option>
                <option value="completed">completed</option>
                <option value="cancelled">cancelled</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label>Date from</Label>
              <Input type="date" value={filters.dateFrom} onChange={(e) => setFilter('dateFrom', e.target.value)} className="border-zinc-700 bg-zinc-900" />
            </div>
            <div className="space-y-1">
              <Label>Date to</Label>
              <Input type="date" value={filters.dateTo} onChange={(e) => setFilter('dateTo', e.target.value)} className="border-zinc-700 bg-zinc-900" />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" className="border-zinc-700" onClick={() => void loadAssignments()}>
              <RefreshCw className="mr-1 h-3.5 w-3.5" />
              Refresh
            </Button>
            <Button type="button" size="sm" variant="outline" className="border-zinc-700" onClick={resetFilters}>
              Reset filters
            </Button>
          </div>
        </Card>

        {loadingAthletes ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-400" />
            <p className="text-sm text-zinc-400">Loading athletes...</p>
          </Card>
        ) : sortedAthletes.length === 0 ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <p className="text-sm text-zinc-400">No athletes found for this club.</p>
            <Link to="/planning/athletes" className="mt-2 inline-block text-xs text-blue-300 hover:text-blue-200">
              Go to Athletes
            </Link>
          </Card>
        ) : !selectedAthlete ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <p className="text-sm text-zinc-400">Select an athlete to view planned workouts.</p>
          </Card>
        ) : loadingAssignments ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-400" />
            <p className="text-sm text-zinc-400">Loading planned workouts...</p>
          </Card>
        ) : sortedAssignments.length === 0 ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <p className="text-sm text-zinc-400">No planned workouts found for this athlete and filter set.</p>
          </Card>
        ) : (
          <div className="space-y-2">
            {sortedAssignments.map((assignment) => (
              <Card key={assignment.assignedWorkoutId} className="border-zinc-800 bg-zinc-900/60 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-zinc-100">{assignment.name}</p>
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] ${statusClass(assignment.status)}`}>
                        {assignment.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500">
                      Date: {assignment.scheduledDate} · Batch: {assignment.assignmentBatchId || '-'}
                    </p>
                    <p className="mt-1 text-xs text-zinc-500">
                      Planned workout: {assignment.plannedWorkoutId} · Steps: {assignment.resolvedSteps.length}
                    </p>
                    <p className="mt-1 text-xs text-zinc-500">Updated: {new Date(assignment.updatedAt).toLocaleString()}</p>
                    <p className="mt-1 break-all text-[11px] text-zinc-600">
                      plannedWorkoutKey: {assignment.plannedWorkoutKey}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-zinc-400 hover:text-zinc-200"
                    onClick={() => void openDetail(assignment)}
                    title="View details"
                    aria-label={`View details for ${assignment.name}`}
                  >
                    <Eye className="h-4 w-4" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-h-[calc(100vh-6rem)] overflow-y-auto border-zinc-800 bg-zinc-950 text-white sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Assigned workout detail</DialogTitle>
            <DialogDescription className="text-zinc-400">
              Resolved steps for selected athlete assignment.
            </DialogDescription>
          </DialogHeader>

          {detailLoading ? (
            <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
              <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-400" />
              <p className="text-sm text-zinc-400">Loading workout detail...</p>
            </Card>
          ) : detailError ? (
            <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{detailError}</Card>
          ) : detailAssignment ? (
            <div className="space-y-3">
              <Card className="space-y-2 border-zinc-800 bg-zinc-900/60 p-3">
                <p className="text-sm font-semibold text-zinc-100">{detailAssignment.name}</p>
                <p className="text-xs text-zinc-400">{detailAssignment.notes || 'No notes'}</p>
                <p className="text-xs text-zinc-500">
                  Date: {detailAssignment.scheduledDate} · Status: {detailAssignment.status}
                </p>
                <p className="text-xs text-zinc-500">
                  Athlete: {detailAssignment.athleteEmail} · Batch: {detailAssignment.assignmentBatchId || '-'}
                </p>
                <p className="break-all text-[11px] text-zinc-600">
                  plannedWorkoutKey: {detailAssignment.plannedWorkoutKey}
                </p>
              </Card>

              <div className="space-y-2">
                {detailAssignment.resolvedSteps.map((step, index) => (
                  <Card key={`${step.stepKey}-${index}`} className="space-y-1 border-zinc-800 bg-zinc-900/50 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
                      Step {index + 1} · {step.stepKey || '-'}
                    </p>
                    <p className="text-xs text-zinc-300">
                      {step.stepType} · {step.advancementType || '-'}
                    </p>
                    <p className="text-xs text-zinc-500">
                      Duration: {step.durationKind} {step.durationValue ?? '-'} {step.durationUnit || ''}
                    </p>
                    <p className="text-xs text-zinc-500">Notes: {step.plannedNotes || '-'}</p>
                    <p className="text-xs text-zinc-500">
                      Target: {step.targetKind || '-'} · {step.resolvedDisplayText || '-'}
                    </p>
                    <p className="text-xs text-zinc-500">
                      Pace: {step.resolvedPaceSecondsPerKm ?? '-'} · HR: {step.resolvedHeartRateBpm ?? '-'} · Effort: {step.effortLabel || '-'}
                    </p>

                    {step.children && step.children.length > 0 ? (
                      <div className="mt-2 space-y-1 rounded-md border border-zinc-800 bg-zinc-950/50 p-2">
                        <p className="text-[11px] text-zinc-400">Children</p>
                        {step.children.map((child, childIndex) => (
                          <p key={`${child.stepKey}-${childIndex}`} className="text-xs text-zinc-500">
                            {childIndex + 1}. {child.stepKey || '-'} · {child.stepType} · {child.durationKind} {child.durationValue ?? '-'} {child.durationUnit || ''}
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </Card>
                ))}
              </div>
            </div>
          ) : (
            <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
              <p className="text-sm text-zinc-400">No detail loaded.</p>
            </Card>
          )}
        </DialogContent>
      </Dialog>

      <BottomNav />
    </div>
  );
}
