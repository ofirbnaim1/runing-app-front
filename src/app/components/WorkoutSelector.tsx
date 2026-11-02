import { t } from '../i18n/i18n.ts';
import { useState } from 'react';
import { Search, X } from 'lucide-react';
import { Workout } from '../data/workoutTypes';
import { DateRangeFields } from './DateRangeFields';
import { formatAppDate, formatDistance } from '../utils/formatters';
import { getRunOriginLabel } from '../utils/runningActivities';
import type { CompareColorStyle } from '../utils/compareColors';

interface WorkoutSelectorProps {
  workouts: Workout[];
  selectedIds: string[];
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  maxSelections?: number;
  /** The run's comparison colour, shared with the chips and chart (utils/compareColors). */
  colorFor: (id: string) => CompareColorStyle;
}

export function WorkoutSelector({
  workouts,
  selectedIds,
  onSelect,
  onRemove,
  maxSelections = 8,
  colorFor,
}: WorkoutSelectorProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const clearFilters = () => {
    setSearchQuery('');
    setStartDate('');
    setEndDate('');
  };

  const filteredWorkouts = workouts.filter((workout) => {
    if (selectedIds.includes(workout.id)) return false;

    if (
      searchQuery &&
      !(
        workout.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        formatAppDate(workout.date).includes(searchQuery)
      )
    ) {
      return false;
    }

    const workoutDate = (workout.localDate || workout.date).slice(0, 10);
    if (startDate && workoutDate < startDate) return false;
    if (endDate && workoutDate > endDate) return false;

    return true;
  });

  const selectedWorkouts = selectedIds
    .map((id) => workouts.find((workout) => workout.id === id))
    .filter(Boolean) as Workout[];

  const canAddMore = selectedIds.length < maxSelections;
  const hasActiveFilters = Boolean(searchQuery || startDate || endDate);

  const formatDate = (dateStr: string) => {
    return formatAppDate(dateStr);
  };

  return (
    <div className="w-full min-w-0 space-y-3">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm font-medium text-g-text-2">
            {t('Selected Workouts ({count}/{max})', { count: selectedWorkouts.length, max: maxSelections })}
          </div>
        </div>

        {selectedWorkouts.length > 0 ? (
          <div className="space-y-2">
            {selectedWorkouts.map((workout) => {
              const color = colorFor(workout.id);

              return (
                <div
                  key={workout.id}
                  className="flex items-center gap-2 rounded-g-md border-2 bg-[var(--g-well)] px-3 py-2"
                  style={{ borderColor: color.color, borderStyle: color.dashed ? 'dashed' : 'solid' }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-g-text">
                      {workout.title}
                    </div>
                    <div className="text-xs text-g-muted">
                      {formatDate(workout.date)} - {formatDistance(workout.distance)}
                    </div>
                    {workout.origin ? <div className="mt-0.5 t-caption text-g-muted">{getRunOriginLabel(workout.origin)}</div> : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemove(workout.id)}
                    aria-label={t('Remove {title}', { title: workout.title })}
                    className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-full text-g-muted transition-colors hover:bg-white/[0.06] hover:text-g-text"
                  >
                    <X aria-hidden="true" className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="g-hint">
            {t('No workouts selected yet.')}
          </div>
        )}
      </div>

      {canAddMore ? (
        <div className="space-y-3">
          <h3 className="g-label m-0">{t('Available Workouts ({count})', { count: workouts.length - selectedIds.length })}</h3>

          <label className="g-search min-w-0">
            <Search aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="sr-only">{t('Search workouts')}</span>
            <input
              type="search"
              placeholder={t('Search workouts by name...')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </label>

          <DateRangeFields
            startDate={startDate}
            endDate={endDate}
            onStartDateChange={setStartDate}
            onEndDateChange={setEndDate}
            className="w-full min-w-0 max-w-full"
          />

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="g-link self-start"
            >
              {t('Clear all filters')}
            </button>
          ) : null}

          <div className="space-y-2">
            {/* The heading already says "available workouts"; this line only appears while a filter narrows it. */}
            {searchQuery || startDate || endDate ? (
              <div className="text-xs text-g-muted">
                {searchQuery
                  ? t('Filtered workouts ({count})', { count: filteredWorkouts.length })
                  : t('Workouts in date range ({count})', { count: filteredWorkouts.length })}
              </div>
            ) : null}
            <div className="g-tile p-0">
              <div className="max-h-[min(20rem,45dvh)] overflow-x-hidden overflow-y-auto p-2 pb-3 sm:max-h-72">
                {filteredWorkouts.length > 0 ? (
                  <div className="space-y-1">
                    {filteredWorkouts.map((workout) => (
                      <button
                        key={workout.id}
                        type="button"
                        onClick={() => onSelect(workout.id)}
                        className="min-h-11 w-full rounded-g-sm border border-g-hair bg-[var(--g-well)] px-3 py-2 text-start transition-colors hover:bg-white/[0.08]"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-g-text">{workout.title}</div>
                          <div className="mt-0.5 text-xs text-g-muted">
                            {formatDate(workout.date)} - {formatDistance(workout.distance)}
                          </div>
                          {workout.origin ? <div className="mt-0.5 t-caption text-g-muted">{getRunOriginLabel(workout.origin)}</div> : null}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="g-hint">
                    {t('No workouts match the current filters.')}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {!canAddMore ? (
        <div className="g-tile g-tone-partial py-2 text-center text-xs" role="status">
          {t('Maximum {count} workouts selected', { count: maxSelections })}
        </div>
      ) : null}
    </div>
  );
}
