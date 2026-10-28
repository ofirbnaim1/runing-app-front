import { Plus } from 'lucide-react';
import type { SimilarWorkoutsResponseDto, WorkoutSummaryListItemDto } from '../../api/contracts';
import { ltr, t } from '../../i18n/i18n.ts';
import { formatAppDateShortYear } from '../../utils/formatters';

const PER_GROUP = 5;

/** The picker's head: one tap adds the newest runs of the same workout, or similar runs, to the comparison. */
export function CompareQuickAdd({
  similar,
  selectedIds,
  canAdd,
  onAdd,
}: {
  similar: SimilarWorkoutsResponseDto | null;
  selectedIds: string[];
  canAdd: boolean;
  onAdd: (id: string) => void;
}) {
  if (!similar) return null;
  const open = (items: WorkoutSummaryListItemDto[] | null | undefined) => (items ?? []).filter((item) => !selectedIds.includes(item.activityId)).slice(0, PER_GROUP);
  const groups = [
    { key: 'same', title: t('Same workout'), items: open(similar.sameWorkout) },
    { key: 'similar', title: t('Similar runs'), items: open(similar.similar) },
  ].filter((group) => group.items.length > 0);
  if (groups.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="compare-quick-add">
      {groups.map((group) => (
        <section key={group.key} aria-label={group.title} className="flex min-w-0 flex-col gap-1.5">
          <h3 className="t-caption g-muted m-0 font-semibold">{group.title}</h3>
          <div className="flex min-w-0 flex-wrap gap-2">
            {group.items.map((item) => (
              <button
                key={item.activityId}
                type="button"
                className="g-chip g-chip-sm g-glass"
                disabled={!canAdd}
                onClick={() => onAdd(item.activityId)}
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                {group.key === 'same'
                  ? formatAppDateShortYear(item.localDate || item.activityDate || item.date)
                  : `${ltr(item.workoutName)} · ${formatAppDateShortYear(item.localDate || item.activityDate || item.date)}`}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
