import type { AssignedWorkout } from '../../api/planning-contracts';
import { Minus, Plus } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { formatDuration, formatPace, formatPlannedDistance } from '../../utils/formatters';
import { WorkoutCodeChip } from '../planning/WorkoutCodeChip';
import { liveWorkoutCode } from '../planning/workout-code';
import { StepsStructureBar, formatWorkoutMeta } from '../planning/WorkoutStructureBar';
import { canQuickStep, describeQuickEdit, findQuickEdit } from './quick-edit';
import { extentLine, paceLine, WeekBar } from './BoardFitLens';
import { lensColumns, type LensRow } from './fit-lens';
import { RECIPE_PART_LABELS } from './workout-recipe';

// S7-06: the preview a workout on the board shows on hover. Board studio 5: the large structure glyph, the
// workout's parts at this athlete's paces, and the week against its target.

export function BoardChipPreview({ assignment, athleteName, statusLabel, onQuickEdit, athleteRow }: {
  assignment: AssignedWorkout;
  athleteName: string;
  statusLabel: string;
  /** E3: present when this athlete's workout can still be edited. */
  onQuickEdit?: (direction: 1 | -1) => void;
  /** This athlete's numbers for the workout (a fit lens row), when known. */
  athleteRow?: LensRow | null;
}) {
  const steps = assignment.resolvedSteps ?? [];
  const meters = assignment.estimatedDistanceMeters;
  const seconds = assignment.estimatedDurationSeconds;
  const pace = assignment.estimatedAvgPaceSecondsPerKm;
  const totals = [
    meters && meters > 0 ? formatPlannedDistance(meters / 1000) : '',
    seconds && seconds > 0 ? formatDuration(seconds) : '',
    pace && pace > 0 ? formatPace(pace) : '',
  ].filter(Boolean).join(' · ');
  const notes = (assignment.description || assignment.notes || '').trim();
  const quick = onQuickEdit ? findQuickEdit(steps) : null;
  const columns = athleteRow ? lensColumns(steps) : [];
  const paced = athleteRow?.status === 'ok';
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="board-chip-preview">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 break-words font-semibold text-g-text">{assignment.name}</span>
          <WorkoutCodeChip code={liveWorkoutCode({ ...assignment, steps })} />
        </span>
        <span className="g-small g-muted break-words">{athleteName} · {statusLabel}</span>
      </div>
      {steps.length > 0 ? <StepsStructureBar steps={steps} height={40} /> : <p className="g-small g-muted m-0">{t('No steps yet')}</p>}
      <span className="g-num text-sm text-g-text-2">{totals || formatWorkoutMeta(steps)}</span>
      {athleteRow && columns.length > 0 ? (
        <table className="g-lens-table g-chip-parts" data-testid="board-chip-parts">
          <thead>
            <tr>
              <th scope="col">{t('Part')}</th>
              <th scope="col">{t('Segment')}</th>
              <th scope="col">{t('Pace')}</th>
              <th scope="col"><span className="sr-only">{t('Time or distance')}</span></th>
            </tr>
          </thead>
          <tbody>
            {columns.map((column, index) => {
              const cell = athleteRow.cells[index];
              const main = column.main ? ' is-main' : '';
              return (
                <tr key={column.key}>
                  <th scope="row" className={main.trim() || undefined}>{t(RECIPE_PART_LABELS[column.part])}</th>
                  <td className={`g-num${main}`}><bdi>{column.segment || t('Lap')}{column.repeats > 1 ? ` ×${column.repeats}` : ''}</bdi></td>
                  <td className={`g-num font-semibold text-g-text${main}`}>{cell ? paceLine(cell, paced) : ''}</td>
                  <td className={`g-num g-muted${main}`}>{cell ? extentLine(cell) : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
      {athleteRow?.week ? (
        <div className="flex min-w-0 items-center justify-between gap-3 border-t border-g-hair pt-2" data-testid="board-chip-week">
          <span className="g-small g-muted">{t('Week')}</span>
          <WeekBar row={athleteRow} />
        </div>
      ) : null}
      {quick && onQuickEdit ? (
        <div className="flex min-w-0 items-center justify-between gap-2 rounded-g-sm border border-g-hair px-2 py-1.5" data-testid="board-quick-edit">
          <span className="g-small g-muted min-w-0 break-words">{t('Quick edit for {name} only', { name: athleteName })}</span>
          <span className="flex shrink-0 items-center gap-1" dir="ltr">
            <button type="button" className="g-icon-btn h-7 w-7" aria-label={t('One less')} disabled={!canQuickStep(quick, -1)} onClick={() => onQuickEdit(-1)} data-testid="board-quick-minus">
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="g-num min-w-[4.5rem] text-center text-sm font-semibold text-g-text" dir="rtl" aria-live="polite">{describeQuickEdit(quick)}</span>
            <button type="button" className="g-icon-btn h-7 w-7" aria-label={t('One more')} disabled={!canQuickStep(quick, 1)} onClick={() => onQuickEdit(1)} data-testid="board-quick-plus">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </span>
        </div>
      ) : null}
      {notes ? <p className="g-small g-muted m-0 line-clamp-3 break-words">{notes}</p> : null}
    </div>
  );
}
