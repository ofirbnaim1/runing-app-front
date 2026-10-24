import { CalendarPlus, Copy, Paintbrush, Pencil } from 'lucide-react';
import type { WorkoutStep } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { WORKOUT_TYPE_LABELS } from '../planning/library-folders';
import { normalizeWorkoutType, type WorkoutTypeValue } from '../planning/workout-code';
import { cn } from '../ui/utils';
import { RECIPE_PART_LABELS, recipeRows } from './workout-recipe';

// Board studio, stage 1: the workout's type as a colored tag, the card table (A) that opens when a Library
// workout is clicked, and the action bar that is part of the card (iOS / Linear style, not floating buttons).

/** Color families: easy running, steady race paces, fast reps, racing. */
const TYPE_FAMILY: Readonly<Record<WorkoutTypeValue, 'easy' | 'steady' | 'fast' | 'race'>> = {
  runwalk: 'easy',
  easy: 'easy',
  recovery: 'easy',
  long: 'easy',
  strides: 'easy',
  marathon_pace: 'steady',
  half_marathon: 'steady',
  tempo: 'steady',
  progression: 'steady',
  intervals: 'fast',
  repetitions: 'fast',
  fartlek: 'fast',
  hills: 'fast',
  test: 'fast',
  race: 'race',
};

export function WorkoutTypeTag({ workoutType, className }: { workoutType?: string | null; className?: string }) {
  const type = normalizeWorkoutType(workoutType);
  if (!type || !(type in TYPE_FAMILY)) return null;
  return (
    <span className={cn('g-badge g-type-tag shrink-0', className)} data-family={TYPE_FAMILY[type]} data-testid="workout-type-tag">
      {t(WORKOUT_TYPE_LABELS[type])}
    </span>
  );
}

/** Table A: part · segment · repeats · VDOT target · intensity. No athlete's paces: those are in the fit lens. */
export function RecipeTable({ steps }: { steps: ReadonlyArray<WorkoutStep> }) {
  const rows = recipeRows(steps);
  if (rows.length === 0) return <p className="g-small g-muted m-0">{t('This workout has no steps yet.')}</p>;
  return (
    <table className="g-recipe-table" data-testid="library-recipe-table">
      <thead>
        <tr>
          <th scope="col">{t('Part')}</th>
          <th scope="col">{t('Segment')}</th>
          <th scope="col">{t('Repeats')}</th>
          <th scope="col">{t('Target by VDOT')}</th>
          <th scope="col">{t('Intensity (% of VDOT)')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} data-main={row.main ? 'true' : undefined}>
            <td>
              <span className="g-recipe-swatch" data-intensity={row.intensity} aria-hidden="true" />
              {t(RECIPE_PART_LABELS[row.part])}
            </td>
            <td className="g-num"><bdi>{row.segment || t('Lap')}</bdi></td>
            <td className="g-num"><bdi>{row.repeats > 1 ? `×${row.repeats}` : ''}</bdi></td>
            <td>{row.target || <span className="g-muted">—</span>}</td>
            <td className="g-num"><bdi>{row.intensityPercent}</bdi></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export type CardActionHandlers = {
  /** The targets selected on the board; 0 disables "Assign". */
  assignCount: number;
  onAssign?: () => void;
  onBrush?: () => void;
  brushing?: boolean;
  onEdit?: () => void;
  onDuplicate?: () => void;
};

/** The card's own action row: Assign to N · Brush · Edit · Duplicate. */
export function CardActions({ assignCount, onAssign, onBrush, brushing = false, onEdit, onDuplicate }: CardActionHandlers) {
  return (
    <div className="g-card-actions" role="group" aria-label={t('Workout actions')} data-testid="library-card-actions">
      {onAssign ? (
        <button
          type="button"
          className="g-card-action-primary"
          disabled={assignCount === 0}
          title={assignCount === 0 ? t('Select days or athletes on the board first') : undefined}
          onClick={onAssign}
          data-testid="library-card-assign"
        >
          <CalendarPlus aria-hidden="true" />
          {assignCount > 0 ? t('Assign to {count}', { count: assignCount }) : t('Assign')}
        </button>
      ) : null}
      {onBrush ? (
        <button type="button" aria-pressed={brushing} onClick={onBrush} data-testid="library-card-brush">
          <Paintbrush aria-hidden="true" />
          {t('Brush')}
        </button>
      ) : null}
      {onEdit ? (
        <button type="button" onClick={onEdit} data-testid="library-card-edit">
          <Pencil aria-hidden="true" />
          {t('Edit')}
        </button>
      ) : null}
      {onDuplicate ? (
        <button type="button" onClick={onDuplicate} data-testid="library-card-duplicate">
          <Copy aria-hidden="true" />
          {t('Duplicate')}
        </button>
      ) : null}
    </div>
  );
}
