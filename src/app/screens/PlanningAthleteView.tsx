import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Calendar, Clock, Eye, Loader2, RefreshCw } from 'lucide-react';
import { Link } from 'react-router';
import { BottomNav } from '../components/BottomNav';
import { DateRangeFields } from '../components/DateRangeFields';
import { AssignedWorkoutPlanView, CompletedWorkoutActualView, formatAssignmentStatusLabel } from '../components/planning/AssignedWorkoutPresentation';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Label } from '../components/ui/label';
import type { WorkoutDetailsDto } from '../api/contracts';
import {
  getAthletePlannedWorkoutDetail,
  getPlanningAthletes,
  listAthletePlannedWorkouts,
} from '../api/coach';
import { toApiError } from '../api/client';
import type { AssignedWorkout, Athlete, AthletePlannedWorkoutsQuery } from '../api/planning-contracts';
import { fetchWorkoutDetails } from '../api/runcompare';
import { getPlanningSession } from '../planning-session';
import { formatDistanceMeters, formatDurationHms } from '../utils/formatters';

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
  const [completedWorkoutDetail, setCompletedWorkoutDetail] = useState<WorkoutDetailsDto | null>(null);
  const [completedWorkoutError, setCompletedWorkoutError] = useState('');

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
      setCompletedWorkoutDetail(null);
      setCompletedWorkoutError('');
      setDetailOpen(true);
      setDetailAssignment(null);

      const detail = await getAthletePlannedWorkoutDetail(assignment.assignedWorkoutId, {
        clubId,
        athleteEmail: selectedAthlete.email,
      });

      setDetailAssignment(detail);

      if (detail.status === 'completed' && detail.garminActivityId) {
        try {
          const completedDetail = await fetchWorkoutDetails(selectedAthlete.email, detail.garminActivityId);
          setCompletedWorkoutDetail(completedDetail);
        } catch (actualErr) {
          setCompletedWorkoutError(toApiError(actualErr).message);
        }
      }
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

      <div className="space-y-3 overflow-x-hidden px-4">
        {success ? (
          <Card className="border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</Card>
        ) : null}
        {error ? (
          <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</Card>
        ) : null}

        <Card className="w-full max-w-full min-w-0 space-y-3 overflow-hidden border-zinc-800 bg-zinc-900/60 p-3 box-border">
          <div className="space-y-1">
            <Label>Athlete</Label>
            <select
              value={selectedAthleteId}
              onChange={(e) => setSelectedAthleteId(e.target.value)}
              className="h-9 w-full max-w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100 box-border"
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

          <div className="grid w-full min-w-0 max-w-full grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="w-full min-w-0 max-w-full space-y-1">
              <Label>Status</Label>
              <select
                value={filters.status}
                onChange={(e) => setFilter('status', e.target.value)}
                className="h-9 w-full max-w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100 box-border"
              >
                <option value="">Default (backend)</option>
                <option value="assigned">assigned</option>
                <option value="completed">completed</option>
                <option value="cancelled">cancelled</option>
              </select>
            </div>
            <div className="sm:col-span-2 w-full min-w-0 max-w-full">
              <DateRangeFields
                startDate={filters.dateFrom}
                endDate={filters.dateTo}
                onStartDateChange={(value) => setFilter('dateFrom', value)}
                onEndDateChange={(value) => setFilter('dateTo', value)}
                startLabel="Date from"
                endLabel="Date to"
                className="w-full min-w-0 max-w-full"
              />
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
              <Card
                key={assignment.assignedWorkoutId}
                className={`min-w-0 overflow-hidden border-2 p-4 transition-all ${
                  assignment.status === 'assigned'
                    ? 'border-sky-500/25 bg-zinc-900/50 hover:border-sky-400/35'
                    : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
                }`}
              >
                <div className="flex min-w-0 flex-col gap-4">
                  <div className="flex min-w-0 flex-col gap-3">
                    <div className="flex min-w-0 items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <span className={`rounded-full border px-2 py-0.5 text-[11px] ${statusClass(assignment.status)}`}>
                          {formatAssignmentStatusLabel(assignment.status)}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-9 w-9 shrink-0 border-zinc-700 text-zinc-200 hover:bg-zinc-800 hover:text-white"
                        onClick={() => void openDetail(assignment)}
                        title={assignment.status === 'completed' ? 'View details' : 'View schedule'}
                        aria-label={`${assignment.status === 'completed' ? 'View details' : 'View schedule'} for ${assignment.name}`}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                    </div>

                    <div className="min-w-0">
                      <p className="text-base font-semibold leading-6 text-zinc-100 break-words">
                        {assignment.name}
                      </p>
                    </div>
                  </div>

                  <div className="min-w-0 rounded-2xl border border-sky-900/40 bg-slate-950/35 p-4">
                    <div className="grid grid-cols-1 gap-4 min-[460px]:grid-cols-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-slate-400">
                          <Calendar className="h-4 w-4 shrink-0 text-violet-300" />
                          Date
                        </div>
                        <div className="mt-2 whitespace-nowrap pr-2 text-sm font-semibold leading-tight text-white sm:text-base">
                          {assignment.scheduledDate || '-'}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-slate-400">
                          <Activity className="h-4 w-4 shrink-0 text-emerald-300" />
                          Distance
                        </div>
                        <div className="mt-2 whitespace-nowrap pr-2 text-lg font-semibold leading-tight text-white">
                          {assignment.estimatedDistanceMeters ? formatDistanceMeters(assignment.estimatedDistanceMeters) : '-'}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-slate-400">
                          <Clock className="h-4 w-4 shrink-0 text-amber-300" />
                          Time
                        </div>
                        <div className="mt-2 whitespace-nowrap pr-2 text-lg font-semibold leading-tight text-white">
                          {assignment.estimatedDurationSeconds ? formatDurationHms(assignment.estimatedDurationSeconds) : '-'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-h-[calc(100vh-6rem)] overflow-y-auto border-zinc-800 bg-zinc-950 text-white sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              {detailAssignment?.status === 'completed' ? 'Completed workout' : 'Scheduled workout'}
            </DialogTitle>
            <DialogDescription className="text-zinc-400">
              {selectedAthlete ? `${athleteDisplay(selectedAthlete)} workout view` : 'Workout view'}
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
              {detailAssignment.status === 'completed' && completedWorkoutDetail ? (
                <CompletedWorkoutActualView workout={completedWorkoutDetail} fallbackDate={detailAssignment.scheduledDate} />
              ) : (
                <AssignedWorkoutPlanView
                  workout={{
                    ...detailAssignment,
                    status: detailAssignment.status === 'completed' ? 'assigned' : detailAssignment.status,
                  }}
                />
              )}

              {detailAssignment.status === 'completed' && completedWorkoutError ? (
                <Card className="border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
                  Recorded workout details could not be loaded, so the coach view is showing the scheduled workout structure only.
                </Card>
              ) : null}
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
