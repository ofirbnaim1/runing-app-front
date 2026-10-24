import type { AssignedWorkout } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { formatDuration, formatPace, formatPlannedDistance } from '../../utils/formatters';
import { WorkoutCodeChip } from '../planning/WorkoutCodeChip';
import { liveWorkoutCode } from '../planning/workout-code';
import { StepsStructureBar, formatWorkoutMeta } from '../planning/WorkoutStructureBar';
import { extentLine, paceLine } from './BoardFitLens';
import { lensColumns, type LensRow } from './fit-lens';
import { RECIPE_PART_LABELS } from './workout-recipe';

// S7-06: the preview a workout on the board shows on hover. Board studio 5: the large structure glyph, the
// workout's parts at this athlete's paces. The athlete, the status, the week and the quick edit are on the
// board and in the lens below, so the card leaves them out.

export function BoardChipPreview({ assignment, athleteRow }: {
  assignment: AssignedWorkout;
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
  const columns = athleteRow ? lensColumns(steps) : [];
  const paced = athleteRow?.status === 'ok';
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="board-chip-preview">
      {/* The name keeps one line whatever its length: the code sits under it, never beside it. */}
      <div className="flex min-w-0 flex-col items-start gap-1">
        <span className="block w-full min-w-0 truncate font-semibold text-g-text" title={assignment.name}>{assignment.name}</span>
        <WorkoutCodeChip code={liveWorkoutCode({ ...assignment, steps })} />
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
      {notes ? <p className="g-small g-muted m-0 line-clamp-3 break-words">{notes}</p> : null}
    </div>
  );
}
