import { Settings2 } from 'lucide-react';
import { WORKOUT_TYPE_LABELS } from './library-folders';
import { workoutTypePrefix, type WorkoutTypeValue } from './workout-code';
import { t } from '../../i18n/i18n.ts';

export const ALL_TYPES = 'all';

type LibraryTypeChipsProps = {
  /** Types to offer, in order (the coach's visible types). Types with no workouts are left out unless selected. */
  types: ReadonlyArray<WorkoutTypeValue>;
  counts: Readonly<Partial<Record<WorkoutTypeValue, number>>>;
  total: number;
  selected: WorkoutTypeValue | typeof ALL_TYPES;
  onSelect: (type: WorkoutTypeValue | typeof ALL_TYPES) => void;
  onManage: () => void;
};

/**
 * Workout-type chips: an automatic filter by the code prefix, across every folder. The gear opens the
 * prefix setup where the coach edits the prefixes and the list of types.
 */
export function LibraryTypeChips({ types, counts, total, selected, onSelect, onManage }: LibraryTypeChipsProps) {
  const shown = types.filter((type) => (counts[type] ?? 0) > 0 || selected === type);
  return (
    <div className="flex min-w-0 items-center gap-2" data-testid="library-type-chips">
      <div className="g-chips g-glass min-w-0 flex-1" role="group" aria-label={t('Workout types')}>
        <button type="button" className="g-chip h-11 shrink-0" aria-pressed={selected === ALL_TYPES} data-type="all" onClick={() => onSelect(ALL_TYPES)}>
          {t('All')}
          <span className="g-num opacity-70"><bdi>{total}</bdi></span>
        </button>
        {shown.map((type) => (
          <button
            key={type}
            type="button"
            className="g-chip h-11 shrink-0"
            aria-pressed={selected === type}
            data-type={type}
            title={workoutTypePrefix(type)}
            onClick={() => onSelect(type)}
          >
            {t(WORKOUT_TYPE_LABELS[type])}
            <span className="g-num opacity-70"><bdi>{counts[type] ?? 0}</bdi></span>
          </button>
        ))}
      </div>
      <button type="button" className="g-icon-btn shrink-0" onClick={onManage} title={t('Type prefixes')} aria-label={t('Type prefixes')} data-testid="library-manage-types">
        <Settings2 aria-hidden="true" />
      </button>
    </div>
  );
}
