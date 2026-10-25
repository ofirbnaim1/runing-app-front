import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarPlus, ChevronDown, ChevronUp } from 'lucide-react';
import { GlassCard } from '../glass';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { PlanningNotice, StepsStructureBar, formatWorkoutMeta } from './WorkoutStructureBar';
import { ScheduleWorkoutDialog } from './ScheduleWorkoutDialog';
import { scheduleSourceFromPlanned } from './schedule-dialog-state';
import { toPlanSteps } from './workout-builder-state';
import { isBlockWorkout } from './workout-blocks';
import { createWorkoutTemplate, deletePlannedWorkout, getPlannedWorkouts } from '../../api/coach';
import type { Athlete, AthleteGroup, PlannedWorkout } from '../../api/planning-contracts';
import { toApiError } from '../../api/client';
import { createClientId } from '../../utils/clientId';
import { createAsyncActionGate } from '../../utils/asyncActionGate';
import { t, tn } from '../../i18n/i18n.ts';

type LegacyPlannedSectionProps = {
  clubId: string;
  coachEmail: string;
  athletes: ReadonlyArray<Athlete>;
  groups: ReadonlyArray<AthleteGroup>;
  /** Called after a planned workout was copied into the Library, so the list reloads. */
  onSavedToLibrary: (name: string) => void;
};

/**
 * Older planned workouts (made before the Library could schedule directly). They used to have a screen of their own;
 * now they live at the bottom of the Library, only when some exist: schedule one, copy it into the Library
 * (then edit it there), or delete it. The section stays quiet when there are none or the list cannot load.
 */
export function LegacyPlannedSection({ clubId, coachEmail, athletes, groups, onSavedToLibrary }: LegacyPlannedSectionProps) {
  const [items, setItems] = useState<PlannedWorkout[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [scheduleId, setScheduleId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PlannedWorkout | null>(null);
  const [busyId, setBusyId] = useState('');
  const gateRef = useRef(createAsyncActionGate());

  const load = useCallback(async () => {
    try {
      const response = await getPlannedWorkouts(clubId);
      setItems([...response.items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    } catch {
      setItems([]);
    }
  }, [clubId]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveToLibrary = (planned: PlannedWorkout) => gateRef.current.run(async () => {
    try {
      setBusyId(planned.plannedWorkoutId);
      setError('');
      await createWorkoutTemplate({
        clientRequestId: `legacy-${planned.plannedWorkoutId}-${createClientId()}`,
        clubId,
        coachEmail,
        name: planned.name,
        notes: planned.notes,
        steps: toPlanSteps(planned.steps),
      });
      onSavedToLibrary(planned.name);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusyId('');
    }
  });

  const confirmDelete = () => gateRef.current.run(async () => {
    if (!deleteTarget) return;
    try {
      setBusyId(deleteTarget.plannedWorkoutId);
      setError('');
      await deletePlannedWorkout(clubId, coachEmail, deleteTarget.plannedWorkoutId);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setDeleteTarget(null);
      setError(toApiError(err).message);
    } finally {
      setBusyId('');
    }
  });

  if (items.length === 0) return null;
  const scheduleTarget = items.find((item) => item.plannedWorkoutId === scheduleId) ?? null;

  return (
    <GlassCard as="section" padding="md" className="flex min-w-0 flex-col gap-3" data-testid="library-legacy-planned">
      <button
        type="button"
        className="flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-between gap-3 border-0 bg-transparent p-0 text-start text-inherit"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="g-h3">{tn(items.length, '{count} older planned workout', '{count} older planned workouts')}</span>
          <span className="g-small g-muted">{t('Made before the Library could schedule directly. Schedule them, or copy them into the Library.')}</span>
        </span>
        {open ? <ChevronUp aria-hidden="true" className="h-5 w-5 shrink-0" /> : <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0" />}
      </button>
      {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}
      {open ? (
        <ul className="m-0 grid min-w-0 list-none grid-cols-1 gap-3 p-0 md:grid-cols-2">
          {items.map((planned) => (
            <li key={planned.plannedWorkoutId} className="g-tile flex min-w-0 flex-col gap-2 p-3">
              <h3 className="g-h3 m-0 break-words">{planned.name}</h3>
              <StepsStructureBar steps={planned.steps} height={28} />
              <p className="g-small g-sub g-num m-0">{formatWorkoutMeta(planned.steps, { withSteps: false })}</p>
              <div className="flex min-w-0 flex-wrap gap-2">
                <button
                  type="button"
                  className="g-btn g-btn-sm g-btn-accent"
                  disabled={busyId === planned.plannedWorkoutId}
                  onClick={() => setScheduleId(planned.plannedWorkoutId)}
                >
                  <CalendarPlus aria-hidden="true" />
                  {t('Schedule')}
                </button>
                {isBlockWorkout(planned.steps) ? (
                  <button type="button" className="g-btn g-btn-sm" disabled={busyId === planned.plannedWorkoutId} onClick={() => void saveToLibrary(planned)}>
                    {t('Copy to Library')}
                  </button>
                ) : null}
                <button type="button" className="g-btn g-btn-sm border-missed/45 text-missed" disabled={busyId === planned.plannedWorkoutId} onClick={() => setDeleteTarget(planned)}>
                  {t('Delete')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <ScheduleWorkoutDialog
        open={Boolean(scheduleTarget)}
        onOpenChange={(next) => (!next ? setScheduleId(null) : null)}
        source={scheduleTarget ? scheduleSourceFromPlanned(scheduleTarget) : null}
        athletes={[...athletes]}
        groups={[...groups]}
      />

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(next) => (!next ? setDeleteTarget(null) : null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Delete planned workout?')}</DialogTitle>
            <DialogDescription className="text-g-muted break-words">{deleteTarget?.name ?? ''}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button type="button" className="g-btn" onClick={() => setDeleteTarget(null)}>{t('Cancel')}</button>
            <button type="button" className="g-btn border-missed/45 text-missed" onClick={() => void confirmDelete()} disabled={!deleteTarget || busyId !== ''}>
              {t('Delete')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </GlassCard>
  );
}
