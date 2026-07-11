import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useParams, useNavigate } from 'react-router';
import { ArrowLeft, Activity, Heart, Clock, TrendingUp, RefreshCw, CalendarDays, ChevronDown, GitCompareArrows } from 'lucide-react';
import { Card } from '../components/ui/card';
import { MetricCard } from '../components/MetricCard';
import { ViewToggle } from '../components/ViewToggle';
import { ChartPaginationControls } from '../components/ChartPaginationControls';
import { ChartLegendList } from '../components/ChartLegendList';
import { DEFAULT_AXIS_LABEL_STYLE, DEFAULT_CHART_MARGIN } from '../components/chartDefaults';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip } from 'recharts';
import type { WorkoutDetailsDto, WorkoutLapDto, WorkoutStepGroupDto } from '../api/contracts';
import { fetchWorkoutDetails } from '../api/runcompare';
import { toApiError } from '../api/client';
import { getAthleteEmail } from '../session';
import { formatDurationHms } from '../utils/formatters';
import { getIconSemanticClass } from '../design/iconSemantics';

type ChartView = 'chart' | 'table';

type GroupChartRow = {
  index: number;
  metricType: 'distance' | 'time' | 'heartRate';
  plannedLabel: string;
  actualLabel: string;
  deltaLabel: string;
  plannedValue: number;
  actualValue: number;
  actualHr: number;
  lapCount: number;
};

type PaceChartRow = {
  index: number;
  typeLabel: string;
  plannedLabel: string;
  plannedKind: 'pace' | 'effort' | 'text' | 'none';
  plannedPaceSeconds: number | null;
  actualLabel: string;
  actualPaceSeconds: number | null;
  deltaLabel: string;
  deltaClassName: string;
  isExact: boolean;
  lapCount: number;
  actualDistanceLabel: string;
  actualTimeLabel: string;
};

type UnassignedLapRow = {
  lapIndex: number;
  distanceKm: number;
  timeLabel: string;
  paceLabel: string;
  avgHr: number;
};

const STEP_TYPE_ORDER = ['Warmup', 'Run', 'Recovery', 'Cooldown', 'Rest'] as const;
const EXTRA_KM_FILTER = 'Extra KM';

function formatPaceFromSeconds(paceSeconds: number) {
  if (!Number.isFinite(paceSeconds) || paceSeconds <= 0) {
    return '-';
  }

  const rounded = Math.round(paceSeconds);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function formatComparisonType(metricType: string) {
  switch (metricType.toLowerCase()) {
    case 'time':
      return 'Time';
    case 'heartrate':
      return 'HR';
    case 'distance':
      return 'Distance';
    default:
      return 'Step';
  }
}

function buildGroupedChartRows(groups: WorkoutStepGroupDto[]): GroupChartRow[] {
  return groups
    .filter((group) => group.primaryDeltaIsReliable)
    .map((group) => ({
    index: group.stepIndex + 1,
    metricType: group.primaryComparisonType === 'time'
      ? 'time'
      : group.primaryComparisonType === 'heartRate'
      ? 'heartRate'
      : 'distance',
    plannedLabel: group.plannedPrimaryDisplay || formatGroupPlannedTarget(group),
    actualLabel: group.actualPrimaryDisplay || '-',
    deltaLabel: group.primaryDeltaDisplay || 'Unavailable',
    plannedValue: group.plannedPrimaryValue,
    actualValue: group.actualPrimaryValue,
    actualHr: group.actualSummary.avgHr,
    lapCount: group.actualSummary.lapCount,
  }));
}

function buildLapsChartData(laps: WorkoutLapDto[]) {
  return laps.map((lap) => ({
    id: `lap-${lap.lapIndex}`,
    lapIndex: lap.lapIndex + 1,
    paceSeconds: lap.distanceKm > 0 ? lap.timeSeconds / lap.distanceKm : 0,
    avgHr: lap.avgHr,
    distanceKm: lap.distanceKm,
    timeLabel: lap.timeSeconds > 0 ? formatDurationHms(lap.timeSeconds) : lap.time,
    timeSeconds: lap.timeSeconds,
  }));
}

function formatGroupPlannedTarget(group: WorkoutStepGroupDto) {
  if (group.primaryComparisonType === 'heartRate' && group.plannedPrimaryDisplay) {
    return group.plannedPrimaryDisplay;
  }

  if (group.durationType.toLowerCase() === 'time') {
    return group.plannedTimeSeconds > 0 ? formatDurationHms(group.plannedTimeSeconds) : '-';
  }

  return group.plannedDistanceKm > 0 ? `${group.plannedDistanceKm.toFixed(2)} km` : '-';
}

function buildUnassignedLapRows(laps: WorkoutLapDto[]): UnassignedLapRow[] {
  return laps.map((lap) => ({
    lapIndex: lap.lapIndex + 1,
    distanceKm: lap.distanceKm,
    timeLabel: lap.timeSeconds > 0 ? formatDurationHms(lap.timeSeconds) : lap.time || '-',
    paceLabel: lap.avgPace || (lap.distanceKm > 0 ? formatPaceFromSeconds(lap.timeSeconds / lap.distanceKm) : '-'),
    avgHr: lap.avgHr,
  }));
}

function getPlannedVsActualMessage(workout: WorkoutDetailsDto) {
  const model = workout.plannedVsActual;

  switch (model.mode) {
    case 'planned_vs_actual':
      return model.hasReliableMapping
        ? 'Planned workout steps matched to the recorded laps from this run.'
        : 'Planned steps were found, but some recorded laps could not be matched confidently. Planned and actual data are shown separately where needed.';
    case 'legacy_fallback':
      return 'This workout includes planned steps, but the saved lap data does not contain reliable step linkage. Planned and actual data are shown separately.';
    case 'planned_only':
      return 'Planned workout structure is available, but no recorded laps were saved for this session.';
    default:
      return 'Recorded lap data from the completed workout. No structured plan was saved for this session.';
  }
}

function formatDistanceValue(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '-';
  }

  return `${value.toFixed(value >= 10 ? 1 : 2)} km`;
}

function formatMetricValue(metricType: 'distance' | 'time', value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '-';
  }

  return metricType === 'time' ? formatDurationHms(Math.round(value)) : formatDistanceValue(value);
}

function formatHeartRateValue(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '-';
  }

  return `${Math.round(value)}`;
}

function formatCompactDeltaSeconds(totalSeconds: number) {
  const rounded = Math.abs(Math.round(totalSeconds));
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function getActualPaceValue(group: WorkoutStepGroupDto) {
  if (!group.hasActualData) {
    return '—';
  }

  return group.actualPaceDisplay || group.actualSummary.avgPace || '—';
}

function getEffortLabel(notes: string) {
  const match = notes.match(/\b(fast|medium|easy)\b/i);
  if (!match) {
    return null;
  }

  const value = match[1].toLowerCase();
  if (value === 'fast') {
    return 'Fast';
  }

  if (value === 'medium') {
    return 'Medium';
  }

  return 'Easy';
}

function getNotesPlannedDisplay(group: WorkoutStepGroupDto) {
  const notesCandidate = getNotesPaceCandidate(group);
  if (notesCandidate?.display) {
    return {
      label: notesCandidate.display,
      kind: 'pace' as const,
    };
  }

  const plannedNotes = group.plannedNotes?.trim() || '';
  const effort = getEffortLabel(plannedNotes);
  if (effort) {
    return {
      label: effort,
      kind: 'effort' as const,
    };
  }

  if (plannedNotes) {
    return {
      label: plannedNotes,
      kind: 'text' as const,
    };
  }

  return {
    label: '—',
    kind: 'none' as const,
  };
}

function getNotesPaceCandidate(group: WorkoutStepGroupDto) {
  return group.plannedPaceCandidates.find((candidate) => candidate.source === 'notes');
}

function getPaceDeltaSummary(group: WorkoutStepGroupDto) {
  if (!group.paceDeltaIsReliable || !group.paceDeltaDisplay) {
    return {
      label: '—',
      className: 'text-zinc-300',
      isExact: false,
    };
  }

  if (Math.round(group.paceDelta) === 0) {
    return {
      label: '',
      className: 'text-emerald-400',
      isExact: true,
    };
  }

  return {
    label: `${group.paceDelta > 0 ? '+' : '-'}${formatCompactDeltaSeconds(group.paceDelta)}`,
    className: group.paceDelta > 0 ? 'text-rose-400' : 'text-emerald-400',
    isExact: false,
  };
}

function getActualPaceSeconds(group: WorkoutStepGroupDto) {
  if (!group.hasActualData) {
    return null;
  }

  if (group.actualPace > 0) {
    return group.actualPace;
  }

  if (group.actualSummary.distanceKm > 0 && group.actualSummary.timeSeconds > 0) {
    return group.actualSummary.timeSeconds / group.actualSummary.distanceKm;
  }

  return null;
}

function buildPaceChartRows(groups: WorkoutStepGroupDto[]): PaceChartRow[] {
  return groups.map((group) => {
    const plannedValue = getNotesPlannedDisplay(group);
    const notesCandidate = getNotesPaceCandidate(group);
    const deltaSummary = getPaceDeltaSummary(group);

    return {
      index: group.stepIndex + 1,
      typeLabel: formatStepTypeLabel(group),
      plannedLabel: plannedValue.label,
      plannedKind: plannedValue.kind,
      plannedPaceSeconds:
        plannedValue.kind === 'pace' && notesCandidate && notesCandidate.pace > 0 ? notesCandidate.pace : null,
      actualLabel: getActualPaceValue(group),
      actualPaceSeconds: getActualPaceSeconds(group),
      deltaLabel: plannedValue.kind === 'pace' ? (deltaSummary.isExact ? '🎯' : deltaSummary.label) : '—',
      deltaClassName: plannedValue.kind === 'pace' ? deltaSummary.className : 'text-zinc-300',
      isExact: plannedValue.kind === 'pace' && deltaSummary.isExact,
      lapCount: group.actualSummary.lapCount,
      actualDistanceLabel: formatDistanceValue(group.actualSummary.distanceKm),
      actualTimeLabel:
        group.actualSummary.timeSeconds > 0
          ? formatDurationHms(group.actualSummary.timeSeconds)
          : group.actualSummary.time || '—',
    };
  });
}

function formatChartMetricValue(metricType: GroupChartRow['metricType'], value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '-';
  }

  if (metricType === 'time') {
    return formatDurationHms(Math.round(value));
  }

  if (metricType === 'heartRate') {
    return formatHeartRateValue(value);
  }

  return formatDistanceValue(value);
}

const NO_PLANNED_STEPS_MESSAGE = 'This workout does not contain planned steps. Use the Laps card below to review the actual execution.';

function normalizeStepTypeLabel(intensity: string) {
  switch ((intensity || '').trim().toLowerCase()) {
    case 'warmup':
      return 'Warmup';
    case 'active':
    case 'main':
      return 'Run';
    case 'recovery':
      return 'Recovery';
    case 'cooldown':
      return 'Cooldown';
    case 'rest':
      return 'Rest';
    default:
      return 'Run';
  }
}

function formatStepMetricType(group: WorkoutStepGroupDto) {
  const primaryComparisonType = (group.primaryComparisonType || '').trim().toLowerCase();
  if (primaryComparisonType === 'time' || primaryComparisonType === 'distance') {
    return formatComparisonType(primaryComparisonType);
  }

  const durationType = (group.durationType || '').trim().toLowerCase();
  if (durationType === 'time' || durationType === 'distance') {
    return formatComparisonType(durationType);
  }

  return '—';
}

function hasExpandableActualLaps(group: WorkoutStepGroupDto) {
  return group.actualLaps.length > 1;
}

function formatStepTypeLabel(group: WorkoutStepGroupDto) {
  return normalizeStepTypeLabel(group.intensity);
}

function buildSummaryFromLaps(laps: WorkoutLapDto[]) {
  const totalDistanceKm = laps.reduce((sum, lap) => sum + (lap.distanceKm || 0), 0);
  const totalTimeSeconds = laps.reduce((sum, lap) => sum + (lap.timeSeconds || 0), 0);
  const hrWithDuration = laps.filter((lap) => lap.avgHr > 0 && lap.timeSeconds > 0);
  const hrOnly = laps.filter((lap) => lap.avgHr > 0);

  let avgHrLabel = '—';
  if (hrWithDuration.length > 0) {
    const totalWeightedHr = hrWithDuration.reduce((sum, lap) => sum + (lap.avgHr * lap.timeSeconds), 0);
    const totalDuration = hrWithDuration.reduce((sum, lap) => sum + lap.timeSeconds, 0);
    avgHrLabel = totalDuration > 0 ? `${Math.round(totalWeightedHr / totalDuration)}` : '—';
  } else if (hrOnly.length > 0) {
    const avg = hrOnly.reduce((sum, lap) => sum + lap.avgHr, 0) / hrOnly.length;
    avgHrLabel = `${Math.round(avg)}`;
  }

  return {
    distanceLabel: totalDistanceKm > 0 ? formatDistanceValue(totalDistanceKm) : '—',
    timeLabel: totalTimeSeconds > 0 ? formatDurationHms(totalTimeSeconds) : '—',
    avgPaceLabel:
      totalDistanceKm > 0 && totalTimeSeconds > 0
        ? formatPaceFromSeconds(totalTimeSeconds / totalDistanceKm)
        : '—',
    avgHrLabel,
  };
}

function buildSummaryFromWorkout(workout: WorkoutDetailsDto) {
  return {
    distanceLabel: workout.totalDistanceKm > 0 ? formatDistanceValue(workout.totalDistanceKm) : '—',
    timeLabel: workout.totalTimeSeconds > 0 ? formatDurationHms(workout.totalTimeSeconds) : '—',
    avgPaceLabel: workout.avgPace || '—',
    avgHrLabel: workout.avgHr > 0 ? `${Math.round(workout.avgHr)}` : '—',
  };
}

export function WorkoutDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const athleteEmail = getAthleteEmail();
  const [workout, setWorkout] = useState<WorkoutDetailsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stepsView, setStepsView] = useState<ChartView>('table');
  const [lapsView, setLapsView] = useState<ChartView>('chart');
  const [stepsPage, setStepsPage] = useState(0);
  const [stepsPageSize, setStepsPageSize] = useState(10);
  const [lapsPage, setLapsPage] = useState(0);
  const [lapsPageSize, setLapsPageSize] = useState(10);
  const [expandedStepIndexes, setExpandedStepIndexes] = useState<number[]>([]);
  const [unassignedExpanded, setUnassignedExpanded] = useState(false);
  const [selectedStepFilter, setSelectedStepFilter] = useState('Total');
  const plannedVsActualRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!athleteEmail || !id) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const next = await fetchWorkoutDetails(athleteEmail, id);
        if (!cancelled) {
          setWorkout(next);
        }
      } catch (err) {
        if (!cancelled) {
          setError(toApiError(err).message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [athleteEmail, id]);

  const comparisonMode = workout?.plannedVsActual.mode ?? 'actual_only';
  const isLegacyFallback = comparisonMode === 'legacy_fallback';
  const isPlannedOnly = comparisonMode === 'planned_only';
  const hasGroupedComparison = comparisonMode === 'planned_vs_actual';
  const hasPlannedVsActualExperience = Boolean(
    workout?.plannedVsActual.hasPlannedSteps
    || workout?.plannedVsActual.groups.length
    || workout?.plannedVsActual.unassignedActualLaps.length,
  );
  const shouldShowPlannedVsActualCta = Boolean(
    hasPlannedVsActualExperience
    || (location.state as { comparisonAvailable?: boolean; plannedWorkoutKey?: string | null } | null)?.comparisonAvailable,
  );

  useEffect(() => {
    if (!workout || !plannedVsActualRef.current) {
      return;
    }

    const wantsFocusFromState = Boolean((location.state as { focusPlannedVsActual?: boolean } | null)?.focusPlannedVsActual);
    const wantsFocusFromHash = location.hash === '#planned-vs-actual';
    if (!wantsFocusFromState && !wantsFocusFromHash) {
      return;
    }

    plannedVsActualRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [location.hash, location.state, workout]);

  const availableStepFilters = useMemo(() => {
    const groups = workout?.plannedVsActual.groups ?? [];
    const present = new Set(groups.map((group) => normalizeStepTypeLabel(group.intensity)));
    return [
      'Total',
      ...STEP_TYPE_ORDER.filter((label) => present.has(label)),
      ...(workout?.plannedVsActual.unassignedActualLaps.length ? [EXTRA_KM_FILTER] : []),
    ];
  }, [workout]);

  const filteredStepGroups = useMemo(() => {
    const groups = workout?.plannedVsActual.groups ?? [];
    if (selectedStepFilter === 'Total') {
      return groups;
    }

    if (selectedStepFilter === EXTRA_KM_FILTER) {
      return [];
    }

    return groups.filter((group) => formatStepTypeLabel(group) === selectedStepFilter);
  }, [selectedStepFilter, workout]);

  const lapsChartData = useMemo(() => {
    return workout ? buildLapsChartData(workout.laps) : [];
  }, [workout]);

  const unassignedLapRows = useMemo(() => {
    return workout ? buildUnassignedLapRows(workout.plannedVsActual.unassignedActualLaps) : [];
  }, [workout]);

  const unassignedActualLaps = useMemo(() => {
    return workout?.plannedVsActual.unassignedActualLaps ?? [];
  }, [workout]);

  const visibleUnassignedLapRows = useMemo(() => {
    if (selectedStepFilter === 'Total' || selectedStepFilter === EXTRA_KM_FILTER) {
      return unassignedLapRows;
    }

    return [];
  }, [selectedStepFilter, unassignedLapRows]);

  const summaryMetrics = useMemo(() => {
    if (workout && selectedStepFilter === 'Total') {
      return buildSummaryFromWorkout(workout);
    }

    const groupedLaps = filteredStepGroups.flatMap((group) => group.actualLaps);
    const relevantLaps =
      selectedStepFilter === EXTRA_KM_FILTER
        ? unassignedActualLaps
        : groupedLaps;

    return buildSummaryFromLaps(relevantLaps);
  }, [filteredStepGroups, selectedStepFilter, unassignedActualLaps, workout]);

  const extraKmSummaryMetrics = useMemo(() => {
    return buildSummaryFromLaps(unassignedActualLaps);
  }, [unassignedActualLaps]);

  const structureLegendItems = useMemo(() => {
    if (!hasGroupedComparison) {
      return [];
    }

    return [
      { id: 'planned-pace', label: 'Planned pace', color: '#3b82f6' },
      { id: 'actual-pace', label: 'Actual pace', color: '#10b981' },
    ];
  }, [hasGroupedComparison]);

  useEffect(() => {
    setStepsPage(0);
  }, [stepsPageSize, filteredStepGroups.length, selectedStepFilter]);

  useEffect(() => {
    setExpandedStepIndexes([]);
  }, [workout?.activityId, stepsPage, stepsPageSize]);

  useEffect(() => {
    setUnassignedExpanded(false);
  }, [workout?.activityId]);

  useEffect(() => {
    setSelectedStepFilter('Total');
  }, [workout?.activityId]);

  useEffect(() => {
    setLapsPage(0);
  }, [lapsPageSize, lapsChartData.length]);

  const pagedStructureRows = useMemo(() => {
    const start = stepsPage * stepsPageSize;
    return filteredStepGroups.slice(start, start + stepsPageSize);
  }, [filteredStepGroups, stepsPage, stepsPageSize]);

  const pagedPaceChartData = useMemo(() => {
    return buildPaceChartRows(pagedStructureRows);
  }, [pagedStructureRows]);

  const pagedLapsChartData = useMemo(() => {
    const start = lapsPage * lapsPageSize;
    return lapsChartData.slice(start, start + lapsPageSize);
  }, [lapsChartData, lapsPage, lapsPageSize]);

  const pagedWorkoutLaps = useMemo(() => {
    if (!workout) {
      return [];
    }

    const start = lapsPage * lapsPageSize;
    return workout.laps.slice(start, start + lapsPageSize);
  }, [workout, lapsPage, lapsPageSize]);

  const stepsRenderableCount =
    hasGroupedComparison || isPlannedOnly || isLegacyFallback
      ? filteredStepGroups.length
      : 0;

  const toggleExpandedStep = (stepIndex: number) => {
    setExpandedStepIndexes((current) =>
      current.includes(stepIndex)
        ? current.filter((value) => value !== stepIndex)
        : [...current, stepIndex],
    );
  };

  if (!athleteEmail) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">
        <p>No athlete email found</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-900/50 border-zinc-800 max-w-md w-full text-center">
          <RefreshCw className={`w-6 h-6 animate-spin mx-auto mb-3 ${getIconSemanticClass('action')}`} />
          <p className="text-sm text-zinc-300">Loading workout details...</p>
        </Card>
      </div>
    );
  }

  if (error || !workout) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-900/50 border-zinc-800 max-w-md w-full">
          <p className="text-zinc-300 mb-4">{error || 'Workout not found'}</p>
          <button onClick={() => navigate('/workouts')} className="text-sm font-medium text-blue-400 hover:text-white">
            Back to workouts
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div className="app-screen bg-zinc-950 text-white">
      <div className="app-content px-4 pt-safe pt-5 pb-6">
        <button
          onClick={() => navigate('/workouts')}
          className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-2 text-sm text-zinc-200 transition-colors hover:bg-zinc-800 hover:text-white"
        >
          <ArrowLeft className={`w-5 h-5 ${getIconSemanticClass('action')}`} />
          <span>Back to workouts</span>
        </button>
        <div className="flex justify-center sm:justify-start">
          <div className="max-w-2xl text-center sm:text-left">
            <p className="mb-3 text-sm font-semibold tracking-[0.18em] text-zinc-500 uppercase">Workout Details</p>
            <h1 className="text-3xl font-semibold tracking-tight text-white leading-tight sm:text-4xl">{workout.workoutName}</h1>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-sm text-zinc-400 sm:justify-start">
              <div className="flex items-center gap-2">
                <CalendarDays className={`w-4 h-4 ${getIconSemanticClass('date')}`} />
                <span>{workout.activityDate}</span>
              </div>
              <span className="h-1 w-1 rounded-full bg-zinc-700" />
              <span className="font-medium text-zinc-300">{workout.sport}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="px-4 mb-6">
        <h2 className="font-semibold mb-3">Overview</h2>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <MetricCard icon={Activity} iconSemantic="distance" label="Distance" value={workout.totalDistanceKm.toFixed(1)} unit="km" compact />
          <MetricCard icon={TrendingUp} iconSemantic="pace" label="Avg Pace" value={workout.avgPace} unit="/km" compact />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <MetricCard icon={Clock} iconSemantic="duration" label="Duration" value={formatDurationHms(workout.totalTimeSeconds)} compact />
          <MetricCard icon={Heart} iconSemantic="heartRate" label="Avg Heart Rate" value={workout.avgHr.toString()} unit="bpm" compact />
        </div>
        {shouldShowPlannedVsActualCta ? (
          <button
            type="button"
            onClick={() => plannedVsActualRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="mt-4 inline-flex items-center gap-2 rounded-xl border border-purple-400/20 bg-purple-500/10 px-4 py-2 text-sm font-medium text-purple-200 transition-colors hover:bg-purple-500/20 hover:text-white"
          >
            <GitCompareArrows className="w-4 h-4" />
            Planned vs Actual
          </button>
        ) : null}
      </div>

      <div className="px-4 mb-6" id="planned-vs-actual" ref={plannedVsActualRef}>
        <Card className="p-4 bg-zinc-900/50 border-zinc-800">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h3 className="font-semibold mb-1">Workout Steps</h3>
              <p className="text-sm leading-6 text-zinc-400">{getPlannedVsActualMessage(workout)}</p>
            </div>
            <ViewToggle view={stepsView} onViewChange={setStepsView} />
          </div>

          {isLegacyFallback && (
            <div className="mb-4 rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
              Reliable step-to-lap linkage is missing for this saved workout. Planned steps are shown below, and raw laps remain available in the laps card.
            </div>
          )}

          {stepsRenderableCount > 0 && (
            <ChartPaginationControls
              page={stepsPage}
              pageSize={stepsPageSize}
              totalCount={stepsRenderableCount}
              onPageChange={setStepsPage}
              onPageSizeChange={setStepsPageSize}
              label={hasGroupedComparison || isPlannedOnly || isLegacyFallback ? 'steps' : 'laps'}
            />
          )}

          {availableStepFilters.length > 1 ? (
            <div className="mb-4 flex flex-wrap gap-2">
              {availableStepFilters.map((filter) => {
                const isActive = selectedStepFilter === filter;
                return (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setSelectedStepFilter(filter)}
                    className={`inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? 'border-zinc-500 bg-zinc-200 text-zinc-950'
                        : 'border-zinc-700 bg-zinc-900/70 text-zinc-300 hover:border-zinc-500 hover:text-white'
                    }`}
                    aria-pressed={isActive}
                  >
                    {filter}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div className={`${stepsView === 'chart' ? 'block' : 'hidden'}`}>
            {selectedStepFilter === EXTRA_KM_FILTER ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-5 text-sm text-zinc-300">
                No planned step chart for Extra KM.
              </div>
            ) : hasGroupedComparison ? (
              <>
                <p className="mb-4 text-sm leading-6 text-zinc-400">
                  Compare planned pace from workout notes with the actual pace completed for each visible step.
                </p>
                {pagedPaceChartData.length > 0 ? (
                  <div className="mb-6">
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={pagedPaceChartData} margin={DEFAULT_CHART_MARGIN}>
                        <XAxis
                          dataKey="index"
                          interval={0}
                          stroke="#71717a"
                          fontSize={11}
                          tickLine={false}
                          label={{ value: 'Step', position: 'bottom', offset: 10, style: DEFAULT_AXIS_LABEL_STYLE }}
                        />
                        <YAxis
                          stroke="#71717a"
                          fontSize={11}
                          tickLine={false}
                          tickFormatter={(value) => formatPaceFromSeconds(Number(value))}
                          label={{ value: 'Pace', angle: -90, position: 'insideLeft', style: DEFAULT_AXIS_LABEL_STYLE }}
                        />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px', fontSize: '12px' }}
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) {
                              return null;
                            }

                            const point = payload[0]?.payload as PaceChartRow;
                            return (
                              <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-200">
                                <div className="mb-2 font-semibold text-white">Step {point.index} · {point.typeLabel}</div>
                                <div className="mb-1 text-zinc-300">Planned: <span className="text-blue-400">{point.plannedLabel}</span></div>
                                <div className="mb-1 text-zinc-300">Actual pace: <span className="text-emerald-400">{point.actualLabel}</span></div>
                                <div className="mb-1 text-zinc-300">
                                  Δ:{' '}
                                  <span className={point.deltaClassName} title={point.isExact ? 'On target' : undefined}>
                                    {point.deltaLabel}
                                  </span>
                                </div>
                                <div className="mb-1 text-zinc-300">Distance: <span className="text-white">{point.actualDistanceLabel}</span></div>
                                <div className="mb-1 text-zinc-300">Time: <span className="text-white">{point.actualTimeLabel}</span></div>
                                <div className="text-zinc-300">Recorded: <span className="text-white">{point.lapCount} laps</span></div>
                              </div>
                            );
                          }}
                        />
                        <Bar dataKey="plannedPaceSeconds" name="Planned pace" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="actualPaceSeconds" name="Actual pace" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-5 text-sm text-zinc-300">
                    No pace targets were found in the visible planned steps.
                  </div>
                )}
                <ChartLegendList items={structureLegendItems} />
              </>
            ) : (
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-5 text-sm text-zinc-300">
                {isPlannedOnly
                  ? 'No recorded laps were saved for this workout yet.'
                  : isLegacyFallback
                  ? 'Use the table view below to review planned steps. Raw lap data is still available in the Laps card.'
                  : NO_PLANNED_STEPS_MESSAGE}
              </div>
            )}
          </div>

          <div className={`${stepsView === 'table' ? 'block' : 'hidden'}`}>
            {hasGroupedComparison || isPlannedOnly || isLegacyFallback ? (
              <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950/50">
                <table className="min-w-full w-full table-fixed text-[11px] sm:min-w-[36rem] sm:text-sm">
                  <thead>
                    <tr className="border-b border-zinc-800 bg-zinc-900/40 text-[9px] uppercase tracking-[0.04em] text-zinc-500 sm:text-[11px] sm:tracking-[0.14em]">
                      <th className="w-5 px-0.5 py-1.5 text-left font-medium sm:w-8 sm:px-1.5 sm:py-2">#</th>
                      <th className="w-[16%] px-0.5 py-1.5 text-left font-medium sm:w-[18%] sm:px-2 sm:py-2">Type</th>
                      <th className="w-[25%] px-0.5 py-1.5 text-left font-medium sm:w-[22%] sm:px-2.5 sm:py-2">
                        <span className="sm:hidden">Plan</span>
                        <span className="hidden sm:inline">Planned</span>
                      </th>
                      <th className="w-[25%] px-0.5 py-1.5 text-left font-medium sm:w-[16%] sm:px-2.5 sm:py-2">
                        <span className="sm:hidden">Act</span>
                        <span className="hidden sm:inline">Actual</span>
                      </th>
                      <th className="w-[14%] px-2 py-2 text-center font-medium">Δ</th>
                      <th className="w-[13%] px-0.5 py-1.5 text-left font-medium sm:w-[12%] sm:px-1.5 sm:py-2">
                        <span className="sm:hidden">Pace</span>
                        <span className="hidden sm:inline">Avg Pace</span>
                      </th>
                      <th className="w-5 px-0 py-1.5 text-right font-medium sm:w-7 sm:py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedStructureRows.map((group) => {
                      const differenceSummary = getPaceDeltaSummary(group);
                      const plannedValue = getNotesPlannedDisplay(group);
                      const actualValue = getActualPaceValue(group);
                      const avgPaceValue = actualValue;
                      const hasExpandableLaps = !isPlannedOnly && hasExpandableActualLaps(group);
                      const isExpanded = hasExpandableLaps && expandedStepIndexes.includes(group.stepIndex);

                      return (
                        <Fragment key={`group-${group.stepIndex}`}>
                          <tr className="border-b border-zinc-800/70 hover:bg-zinc-900/25">
                            <td className="whitespace-nowrap px-0.5 py-2 text-[11px] font-semibold tabular-nums text-white sm:px-1.5 sm:py-2.5 sm:text-sm">
                              {group.stepIndex + 1}
                            </td>
                            <td className="px-0.5 py-2 sm:px-2 sm:py-2.5">
                              <div className="truncate whitespace-nowrap text-[11px] font-medium text-zinc-200 sm:text-sm">
                                {formatStepMetricType(group)}
                              </div>
                            </td>
                            <td className="px-0.5 py-2 sm:px-2.5 sm:py-2.5">
                              <div className="overflow-hidden text-ellipsis whitespace-nowrap text-[11px] tabular-nums text-zinc-100 sm:text-sm">
                                {plannedValue.label}
                              </div>
                            </td>
                            <td className="px-0.5 py-2 sm:px-2.5 sm:py-2.5">
                              <div className="truncate whitespace-nowrap text-[11px] tabular-nums text-zinc-100 sm:text-sm">
                                {actualValue}
                              </div>
                            </td>
                            <td className="px-0.5 py-2 text-center sm:px-2 sm:py-2.5">
                              {!isPlannedOnly && plannedValue.kind === 'pace' && differenceSummary.isExact ? (
                                <span
                                  className="inline-flex items-center justify-center text-base leading-none"
                                  aria-label="On target"
                                  title="On target"
                                >
                                  🎯
                                </span>
                              ) : (
                                <div className={`whitespace-nowrap text-center text-[11px] font-semibold tabular-nums sm:text-sm ${differenceSummary.className}`}>
                                  {!isPlannedOnly && plannedValue.kind === 'pace' ? differenceSummary.label : '—'}
                                </div>
                              )}
                            </td>
                            <td className="px-0.5 py-2 sm:px-1.5 sm:py-2.5">
                              <div className="truncate whitespace-nowrap text-[11px] tabular-nums text-zinc-300 sm:text-sm">
                                {avgPaceValue}
                              </div>
                            </td>
                            <td className="px-0 py-1.5 text-right sm:py-2">
                              {hasExpandableLaps ? (
                                <button
                                  type="button"
                                  onClick={() => toggleExpandedStep(group.stepIndex)}
                                  className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900/60 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white sm:h-6 sm:w-6"
                                  aria-expanded={isExpanded}
                                  aria-label={isExpanded ? `Collapse step ${group.stepIndex + 1}` : `Expand step ${group.stepIndex + 1}`}
                                >
                                  <ChevronDown className={`h-3 w-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                </button>
                              ) : null}
                            </td>
                          </tr>
                          {isExpanded ? (
                            <tr className="border-b border-zinc-800/70 bg-zinc-950/90">
                              <td colSpan={7} className="px-3 py-3">
                                {!isPlannedOnly && group.actualLaps.length > 0 ? (
                                  <div className="overflow-x-auto">
                                    <table className="min-w-[24rem] w-full table-fixed text-[11px] sm:min-w-[28rem] sm:text-xs">
                                    <thead>
                                      <tr className="border-b border-zinc-800 text-[9px] uppercase tracking-[0.08em] text-zinc-500 sm:text-[10px] sm:tracking-[0.14em]">
                                        <th className="w-10 px-1 py-1.5 text-left font-medium sm:w-12 sm:px-2 sm:py-2">Lap</th>
                                        <th className="w-[24%] px-1 py-1.5 text-left font-medium sm:w-[22%] sm:px-2 sm:py-2">Dist</th>
                                        <th className="w-[24%] px-1 py-1.5 text-left font-medium sm:w-[22%] sm:px-2 sm:py-2">Time</th>
                                        <th className="w-[24%] px-1 py-1.5 text-left font-medium sm:w-[22%] sm:px-2 sm:py-2">Pace</th>
                                        <th className="w-[14%] px-1 py-1.5 text-right font-medium sm:px-2 sm:py-2">HR</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {group.actualLaps.map((lap) => {
                                        const lapPace =
                                          lap.avgPace ||
                                          (lap.distanceKm > 0 ? formatPaceFromSeconds(lap.timeSeconds / lap.distanceKm) : '-');
                                        const lapDuration =
                                          lap.timeSeconds > 0 ? formatDurationHms(lap.timeSeconds) : lap.time || '-';

                                        return (
                                          <tr key={`lap-${group.stepIndex}-${lap.lapIndex}`} className="border-b border-zinc-800/50 last:border-0">
                                            <td className="whitespace-nowrap px-1 py-1.5 tabular-nums text-zinc-200 sm:px-2 sm:py-2">{lap.lapIndex + 1}</td>
                                            <td className="truncate whitespace-nowrap px-1 py-1.5 text-zinc-300 sm:px-2 sm:py-2">
                                              {formatDistanceValue(lap.distanceKm)}
                                            </td>
                                            <td className="truncate whitespace-nowrap px-1 py-1.5 tabular-nums text-zinc-300 sm:px-2 sm:py-2">
                                              {lapDuration}
                                            </td>
                                            <td className="truncate whitespace-nowrap px-1 py-1.5 text-zinc-300 sm:px-2 sm:py-2">
                                              {lapPace}
                                            </td>
                                            <td className="whitespace-nowrap px-1 py-1.5 text-right tabular-nums text-zinc-200 sm:px-2 sm:py-2">
                                              {lap.avgHr || '-'}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                    </table>
                                  </div>
                                ) : !isPlannedOnly ? (
                                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 px-3 py-2 text-xs text-zinc-400">
                                    No matching laps.
                                  </div>
                                ) : (
                                  <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 px-3 py-2 text-xs text-zinc-400">
                                    No recorded laps were saved for this planned step.
                                  </div>
                                )}
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })}

                    {visibleUnassignedLapRows.length > 0 && (hasGroupedComparison || isLegacyFallback || selectedStepFilter === EXTRA_KM_FILTER) ? (
                      <>
                        <tr className="border-b border-zinc-800/70 bg-zinc-900/20">
                          <td className="whitespace-nowrap px-2 py-2.5 text-sm font-semibold text-zinc-200">—</td>
                          <td className="px-1 py-2 sm:px-2 sm:py-2.5">
                            <div className="truncate whitespace-nowrap text-xs font-medium text-white sm:text-sm">Extra KM</div>
                          </td>
                          <td className="px-2 py-2.5 text-sm text-zinc-400">—</td>
                          <td className="px-2 py-2.5 text-sm text-zinc-400">—</td>
                          <td className="px-2 py-2.5 text-sm text-zinc-400">—</td>
                          <td className="px-2 py-2.5 text-sm text-zinc-300">{extraKmSummaryMetrics.avgPaceLabel}</td>
                          <td className="px-2 py-2.5 text-right">
                            {visibleUnassignedLapRows.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => setUnassignedExpanded((current) => !current)}
                                className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900/60 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
                                aria-expanded={unassignedExpanded}
                                aria-label={unassignedExpanded ? 'Collapse extra laps' : 'Expand extra laps'}
                              >
                                <ChevronDown className={`h-3 w-3 transition-transform ${unassignedExpanded ? 'rotate-180' : ''}`} />
                              </button>
                            ) : null}
                          </td>
                        </tr>
                        {unassignedExpanded && visibleUnassignedLapRows.length > 1 ? (
                          <tr className="border-b border-zinc-800/70 bg-zinc-950/90">
                              <td colSpan={7} className="px-3 py-3">
                                <div className="overflow-x-auto">
                                  <table className="min-w-[24rem] w-full table-fixed text-[11px] sm:min-w-[28rem] sm:text-xs">
                                <thead>
                                  <tr className="border-b border-zinc-800 text-[9px] uppercase tracking-[0.08em] text-zinc-500 sm:text-[10px] sm:tracking-[0.14em]">
                                    <th className="w-10 px-1 py-1.5 text-left font-medium sm:w-12 sm:px-2 sm:py-2">Lap</th>
                                    <th className="w-[24%] px-1 py-1.5 text-left font-medium sm:w-[22%] sm:px-2 sm:py-2">Dist</th>
                                    <th className="w-[24%] px-1 py-1.5 text-left font-medium sm:w-[22%] sm:px-2 sm:py-2">Time</th>
                                    <th className="w-[24%] px-1 py-1.5 text-left font-medium sm:w-[22%] sm:px-2 sm:py-2">Pace</th>
                                    <th className="w-[14%] px-1 py-1.5 text-right font-medium sm:px-2 sm:py-2">HR</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {visibleUnassignedLapRows.map((lap) => (
                                    <tr key={`unassigned-${lap.lapIndex}`} className="border-b border-zinc-800/50 last:border-0">
                                      <td className="whitespace-nowrap px-1 py-1.5 tabular-nums text-zinc-200 sm:px-2 sm:py-2">{lap.lapIndex}</td>
                                      <td className="truncate whitespace-nowrap px-1 py-1.5 text-zinc-300 sm:px-2 sm:py-2">
                                        {formatDistanceValue(lap.distanceKm)}
                                      </td>
                                      <td className="truncate whitespace-nowrap px-1 py-1.5 tabular-nums text-zinc-300 sm:px-2 sm:py-2">
                                        {lap.timeLabel}
                                      </td>
                                      <td className="truncate whitespace-nowrap px-1 py-1.5 text-zinc-300 sm:px-2 sm:py-2">
                                        {lap.paceLabel}
                                      </td>
                                      <td className="whitespace-nowrap px-1 py-1.5 text-right tabular-nums text-zinc-200 sm:px-2 sm:py-2">
                                        {lap.avgHr || '-'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                                  </table>
                                </div>
                            </td>
                          </tr>
                        ) : null}
                      </>
                    ) : null}
                  </tbody>
                  {(stepsRenderableCount > 0 || visibleUnassignedLapRows.length > 0) ? (
                    <tfoot>
                      <tr className="border-t border-zinc-800 bg-zinc-950/80 text-xs text-zinc-400">
                        <td className="px-1 py-2 sm:px-2 sm:py-2.5"></td>
                        <td className="px-1 py-2 sm:px-2 sm:py-2.5">
                          <div className="whitespace-nowrap text-xs font-medium text-zinc-200 sm:text-sm">Summary</div>
                        </td>
                        <td className="px-1 py-2 text-center sm:px-3 sm:py-2.5">
                          <div className="whitespace-nowrap text-[9px] uppercase tracking-[0.08em] text-zinc-500 sm:text-[10px] sm:tracking-[0.12em]">Dist</div>
                          <div className="whitespace-nowrap text-xs text-zinc-100 sm:text-sm">{summaryMetrics.distanceLabel}</div>
                        </td>
                        <td className="px-1 py-2 text-center sm:px-3 sm:py-2.5">
                          <div className="whitespace-nowrap text-[9px] uppercase tracking-[0.08em] text-zinc-500 sm:text-[10px] sm:tracking-[0.12em]">Time</div>
                          <div className="whitespace-nowrap text-xs text-zinc-100 sm:text-sm">{summaryMetrics.timeLabel}</div>
                        </td>
                        <td className="hidden px-1 py-2 text-center sm:table-cell sm:px-2 sm:py-2.5">
                          <div className="whitespace-nowrap text-[9px] uppercase tracking-[0.08em] text-zinc-500 sm:text-[10px] sm:tracking-[0.12em]">HR</div>
                          <div className="whitespace-nowrap text-xs text-zinc-100 sm:text-sm">
                            {summaryMetrics.avgHrLabel}
                          </div>
                        </td>
                        <td className="hidden px-1 py-2 text-center sm:table-cell sm:px-2 sm:py-2.5">
                          <div className="whitespace-nowrap text-[9px] uppercase tracking-[0.08em] text-zinc-500 sm:text-[10px] sm:tracking-[0.12em]">Avg Pace</div>
                          <div className="whitespace-nowrap text-xs text-zinc-100 sm:text-sm">{summaryMetrics.avgPaceLabel}</div>
                        </td>
                        <td className="px-0.5 py-2 sm:px-1 sm:py-2.5"></td>
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
            ) : (
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-5 text-sm text-zinc-300">
                {NO_PLANNED_STEPS_MESSAGE}
              </div>
            )}
          </div>
        </Card>
      </div>

      <div className="px-4 mb-6">
        <Card className="p-4 bg-zinc-900/50 border-zinc-800">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h3 className="font-semibold mb-1">Laps</h3>
              <p className="text-sm leading-6 text-zinc-400">Actual lap-by-lap pace, time, and heart rate from the completed run.</p>
            </div>
            <ViewToggle view={lapsView} onViewChange={setLapsView} />
          </div>

          {lapsChartData.length > 0 && (
            <ChartPaginationControls
              page={lapsPage}
              pageSize={lapsPageSize}
              totalCount={lapsChartData.length}
              onPageChange={setLapsPage}
              onPageSizeChange={setLapsPageSize}
              label="laps"
            />
          )}

          <div className={`${lapsView === 'chart' ? 'block' : 'hidden'}`}>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={pagedLapsChartData} margin={DEFAULT_CHART_MARGIN}>
                <XAxis
                  dataKey="lapIndex"
                  stroke="#71717a"
                  fontSize={11}
                  tickLine={false}
                  label={{ value: 'Lap', position: 'bottom', offset: 10, style: DEFAULT_AXIS_LABEL_STYLE }}
                />
                <YAxis
                  stroke="#71717a"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={(value) => formatPaceFromSeconds(Number(value))}
                  label={{ value: 'Pace', angle: -90, position: 'insideLeft', style: DEFAULT_AXIS_LABEL_STYLE }}
                />
                <Tooltip
                  contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px', fontSize: '12px' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) {
                      return null;
                    }

                    const point = payload[0]?.payload as (typeof pagedLapsChartData)[number];
                    return (
                      <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-200">
                        <div className="mb-2 font-semibold text-white">Lap {point.lapIndex}</div>
                        <div className="mb-1 text-zinc-300">Pace: <span className="text-purple-400">{formatPaceFromSeconds(point.paceSeconds)}</span></div>
                        <div className="mb-1 text-zinc-300">Time: <span className="text-white">{point.timeLabel}</span></div>
                        <div className="mb-1 text-zinc-300">Distance: <span className="text-white">{point.distanceKm.toFixed(2)} km</span></div>
                        {point.avgHr ? <div className="text-zinc-300">Avg HR: <span className="text-white">{point.avgHr} bpm</span></div> : null}
                      </div>
                    );
                  }}
                />
                <Bar dataKey="paceSeconds" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className={`${lapsView === 'table' ? 'block' : 'hidden'} overflow-x-auto`}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800">
                  <th className="text-left py-3 px-3 text-zinc-400 font-medium text-sm">Lap</th>
                  <th className="text-right py-3 px-3 text-zinc-400 font-medium text-sm">Distance</th>
                  <th className="text-right py-3 px-3 text-zinc-400 font-medium text-sm">Time</th>
                  <th className="text-right py-3 px-3 text-zinc-400 font-medium text-sm">Pace</th>
                  <th className="text-right py-3 px-3 text-zinc-400 font-medium text-sm">HR</th>
                </tr>
              </thead>
              <tbody>
                {pagedWorkoutLaps.map((lap) => (
                  <tr key={lap.lapIndex} className="border-b border-zinc-800/50">
                    <td className="py-3 px-3 text-base font-medium">{lap.lapIndex + 1}</td>
                    <td className="py-3 px-3 text-right text-sm">{lap.distanceKm.toFixed(2)} km</td>
                    <td className="py-3 px-3 text-right text-sm">{lap.timeSeconds > 0 ? formatDurationHms(lap.timeSeconds) : lap.time}</td>
                    <td className="py-3 px-3 text-right text-sm text-purple-400">
                      {lap.distanceKm > 0 ? formatPaceFromSeconds(lap.timeSeconds / lap.distanceKm) : '-'}
                    </td>
                    <td className="py-3 px-3 text-right text-sm">{lap.avgHr}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}

