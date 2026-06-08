import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { Activity, ArrowLeft, Calendar, Clock, ListOrdered, RefreshCw, Repeat, StickyNote } from 'lucide-react';
import { Card } from '../components/ui/card';
import type { AssignedWorkout, ResolvedWorkoutStep } from '../api/planning-contracts';
import type { UnifiedWorkoutPreviewState } from './scheduledWorkoutTypes';
import { getAthletePlannedWorkoutDetail } from '../api/coach';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';
import { getIconSemanticClass } from '../design/iconSemantics';
import { formatDistanceMeters, formatDurationHms } from '../utils/formatters';

function formatStepType(stepType: string) {
  if (!stepType) return 'Step';
  return stepType[0].toUpperCase() + stepType.slice(1);
}

function normalizeStepText(value: string | null | undefined) {
  const normalized = (value || '').trim().replace(/\s+/g, ' ');
  if (!normalized) return '';
  if (normalized.toLowerCase() === 'empty') return '';
  return normalized;
}

function normalizeBlockText(value: string | null | undefined) {
  const normalized = (value || '')
    .replace(/\r\n/g, '\n')
    .trim()
    .replace(/\n{2,}/g, '\n')
    .replace(/[ \t]+\n/g, '\n');

  if (!normalized) return '';
  if (normalized.toLowerCase() === 'empty') return '';
  return normalized;
}

function formatDurationLabel(step: ResolvedWorkoutStep) {
  if (step.stepType === 'repeat') {
    return `${step.repeatCount ?? 1} rounds`;
  }

  if (!Number.isFinite(step.durationValue as number) || !step.durationUnit) {
    return '';
  }

  return `${step.durationValue} ${step.durationUnit}`;
}

function formatStepSummary(step: ResolvedWorkoutStep) {
  const parts = [
    formatDurationLabel(step),
    normalizeStepText(step.resolvedDisplayText),
  ].filter(Boolean);

  return parts.join('  |  ');
}

function getSectionTitle(step: ResolvedWorkoutStep, index: number) {
  switch (step.stepType) {
    case 'warmup':
      return 'Warmup';
    case 'cooldown':
      return 'Cooldown';
    case 'repeat':
      return `Repeat x${step.repeatCount ?? 1}`;
    default:
      return formatStepType(step.stepType);
  }
}

function getStepCoachNote(step: ResolvedWorkoutStep) {
  const note = normalizeStepText(step.plannedNotes);
  if (!note) {
    return '';
  }

  const summary = normalizeStepText(formatStepSummary(step)).toLowerCase();
  const resolvedDisplay = normalizeStepText(step.resolvedDisplayText).toLowerCase();
  const noteLower = note.toLowerCase();

  if (summary && (summary.includes(noteLower) || noteLower.includes(summary))) {
    return '';
  }

  if (resolvedDisplay && (resolvedDisplay.includes(noteLower) || noteLower.includes(resolvedDisplay))) {
    return '';
  }

  if (step.effortLabel && noteLower === step.effortLabel.trim().toLowerCase()) {
    return '';
  }

  return note;
}

function StepTree({ steps, depth = 0 }: { steps: ResolvedWorkoutStep[]; depth?: number }) {
  return (
    <div className="space-y-2.5">
      {steps.map((step, index) => (
        <div
          key={`${step.stepKey || step.stepType || 'step'}-${depth}-${index}`}
          className={`rounded-2xl border p-3.5 ${step.stepType === 'repeat' ? 'border-sky-500/20 bg-sky-500/[0.05]' : 'border-zinc-800 bg-zinc-950/60'}`}
          style={{ marginLeft: depth > 0 ? `${depth * 12}px` : 0 }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {depth === 0 ? (
                <div className="mb-1 text-[11px] font-medium tracking-[0.12em] text-zinc-500">
                  Step {index + 1}
                </div>
              ) : null}
              <div className="text-sm font-semibold text-white">
                {depth === 0 ? getSectionTitle(step, index) : formatStepType(step.stepType)}
              </div>
              {step.stepType !== 'repeat' && formatStepSummary(step) ? (
                <div className="mt-1 text-sm text-zinc-300">
                  {formatStepSummary(step)}
                </div>
              ) : null}
              {step.stepType !== 'repeat' && getStepCoachNote(step) ? (
                <div className="mt-1 text-xs text-zinc-500">
                  Coach note: {getStepCoachNote(step)}
                </div>
              ) : null}
            </div>
          </div>

          {step.children.length > 0 ? (
            <div className="mt-3">
              <div className="mb-2 flex items-center gap-2 text-xs tracking-[0.12em] text-zinc-500">
                <Repeat className={`w-3.5 h-3.5 ${getIconSemanticClass('action')}`} />
                Loop steps
              </div>
              <StepTree steps={step.children} depth={depth + 1} />
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function ScheduledWorkoutDetails() {
  const { assignedWorkoutId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { athleteEmail, authContext } = useSession();
  const clubId = authContext?.club?.clubId?.trim() || '';
  const preview = (location.state as UnifiedWorkoutPreviewState | null)?.preview ?? null;
  const [workout, setWorkout] = useState<AssignedWorkout | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!assignedWorkoutId || !athleteEmail || !clubId) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const detail = await getAthletePlannedWorkoutDetail(assignedWorkoutId, {
          clubId,
          athleteEmail,
        });
        if (!cancelled) {
          setWorkout(detail);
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

    void load();

    return () => {
      cancelled = true;
    };
  }, [assignedWorkoutId, athleteEmail, clubId]);

  const notes = normalizeBlockText(workout?.notes);
  const scheduleDate = workout?.scheduledDate || preview?.date || '';
  const estimateDistance = workout?.estimatedDistanceMeters ?? preview?.distanceMeters ?? null;
  const estimateDuration = workout?.estimatedDurationSeconds ?? preview?.durationSeconds ?? null;
  const sections = useMemo(() => workout?.resolvedSteps ?? [], [workout?.resolvedSteps]);

  if (!athleteEmail) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-900/50 border-zinc-800 max-w-md w-full">
          <p className="text-sm text-zinc-300">Missing athlete context.</p>
        </Card>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-900/50 border-zinc-800 max-w-md w-full text-center">
          <RefreshCw className={`w-6 h-6 animate-spin mx-auto mb-3 ${getIconSemanticClass('action')}`} />
          <p className="text-sm text-zinc-300">Loading scheduled workout...</p>
        </Card>
      </div>
    );
  }

  if (error || !workout) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-900/50 border-zinc-800 max-w-md w-full">
          <p className="text-zinc-300 mb-4">{error || 'Scheduled workout not found.'}</p>
          <button onClick={() => navigate('/workouts')} className="text-sm font-medium text-sky-300 hover:text-white">
            Back to workouts
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div className="app-screen bg-zinc-950 text-white">
      <div className="app-content px-4 pt-safe pt-4 pb-6">
        <button
          onClick={() => navigate('/workouts')}
          className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-2 text-sm text-zinc-200 transition-colors hover:bg-zinc-800 hover:text-white"
        >
          <ArrowLeft className={`w-5 h-5 ${getIconSemanticClass('action')}`} />
          Back to workouts
        </button>

        <Card className="mb-4 border-zinc-800 bg-zinc-900/60 p-4">
          <div className="mb-3">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full border border-sky-400/30 bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-200">
                Scheduled
              </span>
            </div>
            <h1 className="mb-1 text-xl font-semibold leading-tight text-white">{workout.name}</h1>
            <p className="text-sm text-zinc-400">{scheduleDate}</p>
          </div>
          <div className="rounded-2xl border border-sky-900/50 bg-slate-950/40 p-4">
            <p className="mb-2.5 text-[11px] font-semibold tracking-[0.12em] text-sky-200/80">
              Scheduled workout
            </p>
            <div className="grid grid-cols-1 gap-4 min-[460px]:grid-cols-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-slate-400">
                  <Activity className={`h-4 w-4 shrink-0 ${getIconSemanticClass('distance')}`} />
                  <div>Distance</div>
                </div>
                <div className="mt-2 whitespace-nowrap pr-2 text-lg font-semibold leading-tight text-white">
                  {estimateDistance ? formatDistanceMeters(estimateDistance) : '-'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-slate-400">
                  <Clock className={`h-4 w-4 shrink-0 ${getIconSemanticClass('duration')}`} />
                  <div>Time</div>
                </div>
                <div className="mt-2 whitespace-nowrap pr-2 text-lg font-semibold leading-tight text-white">
                  {estimateDuration ? formatDurationHms(estimateDuration) : '-'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-slate-400">
                  <Calendar className={`h-4 w-4 shrink-0 ${getIconSemanticClass('date')}`} />
                  <div>Date</div>
                </div>
                <div className="mt-2 whitespace-nowrap pr-3 text-base font-semibold leading-tight text-white sm:text-lg">
                  {scheduleDate || '-'}
                </div>
              </div>
            </div>
          </div>
        </Card>

        {notes ? (
          <Card className="mb-4 border-zinc-800 bg-zinc-900/60 p-3.5">
            <div className="mb-1.5 flex items-center gap-1 text-xs tracking-[0.12em] text-zinc-500">
              <StickyNote className={`w-3.5 h-3.5 ${getIconSemanticClass('action')}`} />
              Coach notes
            </div>
            <p className="text-sm leading-6 text-zinc-300 whitespace-pre-line">{notes}</p>
          </Card>
        ) : null}

        <Card className="border-zinc-800 bg-zinc-900/60 p-3.5">
          <div className="mb-2 flex items-center gap-1 text-xs tracking-[0.12em] text-zinc-500">
            <ListOrdered className={`w-3.5 h-3.5 ${getIconSemanticClass('action')}`} />
            Workout steps
          </div>
          {sections.length > 0 ? (
            <StepTree steps={sections} />
          ) : (
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 px-3 py-4 text-sm text-zinc-400">
              No planned steps were returned for this scheduled workout.
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
