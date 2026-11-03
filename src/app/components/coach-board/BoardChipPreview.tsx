import type { AssignedWorkout } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { formatDuration, formatPace, formatPlannedDistance } from '../../utils/formatters';
import { WorkoutCodeChip } from '../planning/WorkoutCodeChip';
import { liveWorkoutCode } from '../planning/workout-code';
import { formatWorkoutMeta } from '../planning/WorkoutStructureBar';
import { StructureStrip } from './StructureStrip';
import { extentLine, paceLine } from './BoardFitLens';
import { lensColumns, type LensColumn, type LensRow } from './fit-lens';
import { RECIPE_PART_LABELS } from './workout-recipe';
import { anchorOf } from './assign-flow';

// S7-06: the preview a workout on the board shows on hover. Board studio 5: the large structure glyph, the
// workout's parts at this athlete's paces. The athlete, the status, the week and the quick edit are on the
// board and in the lens below, so the card leaves them out.

export function BoardChipPreview({ assignment, athleteRow, titled = false }: {
  assignment: AssignedWorkout;
  /** This athlete's numbers for the workout (a fit lens row), when known. */
  athleteRow?: LensRow | null;
  /** The surface already shows the name as its title (the phone sheet): the card leaves it out, and the code too when it reads the same. */
  titled?: boolean;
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
  const code = liveWorkoutCode({ ...assignment, steps });
  const showCode = Boolean(code) && !(titled && sameText(code, assignment.name));
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="board-chip-preview">
      {/* The name keeps one line whatever its length: the code sits under it, never beside it. */}
      {!titled || showCode ? (
        <div className="flex min-w-0 flex-col items-start gap-1">
          {titled ? null : <span className="block w-full min-w-0 truncate font-semibold text-g-text" title={assignment.name}>{assignment.name}</span>}
          {showCode ? <WorkoutCodeChip code={code} /> : null}
        </div>
      ) : null}
      {steps.length > 0 ? <StructureStrip steps={steps} /> : <p className="g-small g-muted m-0">{t('No steps yet')}</p>}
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
                  <td className={`g-num${main}`}><bdi dir="ltr">{segmentLine(column)}</bdi></td>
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

/** The same "8×2m@I" as the assign table: reps, the extent and, on the main part, its pace anchor. */
function segmentLine(column: LensColumn): string {
  const anchor = column.main ? anchorOf(column.step) : '';
  return `${column.repeats > 1 ? `${column.repeats}×` : ''}${column.segment || t('Lap')}${anchor ? `@${anchor}` : ''}`;
}

/** "THRS · 2×(4K+3m)" and "thrs·2×(4k+3m)" are the same words: case, spaces and the middle dot do not count. */
function sameText(a: string, b?: string | null): boolean {
  const flat = (text: string) => text.toLowerCase().replace(/[\s·]/g, '');
  return flat(a) === flat(b ?? '');
}
