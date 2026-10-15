import { useState } from 'react';
import { Search, X, ChevronUp, ChevronDown } from 'lucide-react';
import { Card } from './ui/card';
import { Input } from './ui/input';
import { Workout } from '../data/workouts';
import { DateRangeFields } from './DateRangeFields';
import { formatAppDate, formatDistance } from '../utils/formatters';
import { getRunOriginLabel } from '../utils/runningActivities';
import type { CompareColorStyle } from '../utils/compareColors';

interface WorkoutSelectorProps {
  workouts: Workout[];
  selectedIds: string[];
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onReorder?: (ids: string[]) => void;
  maxSelections?: number;
  /** The run's comparison colour, shared with the chips and chart (utils/compareColors). */
  colorFor: (id: string) => CompareColorStyle;
}

export function WorkoutSelector({
  workouts,
  selectedIds,
  onSelect,
  onRemove,
  onReorder,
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

    const workoutDate = workout.date.slice(0, 10);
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

  const moveUp = (index: number) => {
    if (index === 0 || !onReorder) return;
    const newIds = [...selectedIds];
    [newIds[index - 1], newIds[index]] = [newIds[index], newIds[index - 1]];
    onReorder(newIds);
  };

  const moveDown = (index: number) => {
    if (index === selectedIds.length - 1 || !onReorder) return;
    const newIds = [...selectedIds];
    [newIds[index], newIds[index + 1]] = [newIds[index + 1], newIds[index]];
    onReorder(newIds);
  };

  return (
    <div className="w-full min-w-0 space-y-3">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm font-medium text-zinc-300">
            Selected Workouts ({selectedWorkouts.length}/{maxSelections})
          </div>
          {onReorder && selectedWorkouts.length > 1 ? (
            <div className="shrink-0 text-xs text-zinc-500">Use arrows to reorder</div>
          ) : null}
        </div>

        {selectedWorkouts.length > 0 ? (
          <div className="space-y-2">
            {selectedWorkouts.map((workout, idx) => {
              const color = colorFor(workout.id);

              return (
                <div
                  key={workout.id}
                  className="flex items-center gap-2 rounded-lg border-2 bg-zinc-900 px-3 py-2"
                  style={{ borderColor: color.color, borderStyle: color.dashed ? 'dashed' : 'solid' }}
                >
                  {onReorder && selectedWorkouts.length > 1 ? (
                    <div className="flex flex-col gap-0.5">
                      <button
                        type="button"
                        onClick={() => moveUp(idx)}
                        disabled={idx === 0}
                        className={idx === 0 ? 'cursor-not-allowed text-zinc-700' : 'text-zinc-400 hover:text-white'}
                      >
                        <ChevronUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveDown(idx)}
                        disabled={idx === selectedWorkouts.length - 1}
                        className={idx === selectedWorkouts.length - 1 ? 'cursor-not-allowed text-zinc-700' : 'text-zinc-400 hover:text-white'}
                      >
                        <ChevronDown className="h-3 w-3" />
                      </button>
                    </div>
                  ) : null}

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-white">
                      {workout.title}
                    </div>
                    <div className="text-xs text-zinc-400">
                      {formatDate(workout.date)} - {formatDistance(workout.distance)}
                    </div>
                    {workout.origin ? <div className="mt-0.5 text-[10px] text-zinc-500">{getRunOriginLabel(workout.origin)}</div> : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemove(workout.id)}
                    className="flex-shrink-0 text-zinc-400 transition-colors hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-zinc-800 px-3 py-3 text-sm text-zinc-500">
            No workouts selected yet.
          </div>
        )}
      </div>

      {canAddMore ? (
        <div className="space-y-3">
          <h3 className="text-sm font-medium text-zinc-300">Available Workouts</h3>

          <div className="relative min-w-0">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <Input
              placeholder="Search workouts by name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="border-zinc-800 bg-zinc-900 pl-10 text-white"
            />
          </div>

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
              className="text-left text-xs text-zinc-400 transition-colors hover:text-white"
            >
              Clear all filters
            </button>
          ) : null}

          <div className="space-y-2">
            <div className="text-xs text-zinc-400">
              {searchQuery
                ? `Filtered workouts (${filteredWorkouts.length})`
                : startDate || endDate
                  ? `Workouts in date range (${filteredWorkouts.length})`
                  : `Available Workouts (${filteredWorkouts.length})`}
            </div>
            <Card className="border-zinc-800 bg-zinc-900/80">
              <div className="max-h-[min(20rem,45dvh)] overflow-x-hidden overflow-y-auto p-2 pb-3 sm:max-h-72">
                {filteredWorkouts.length > 0 ? (
                  <div className="space-y-1">
                    {filteredWorkouts.map((workout) => (
                      <button
                        key={workout.id}
                        type="button"
                        onClick={() => onSelect(workout.id)}
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-left transition-colors hover:bg-zinc-800"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-white">{workout.title}</div>
                          <div className="mt-0.5 text-xs text-zinc-400">
                            {formatDate(workout.date)} - {formatDistance(workout.distance)}
                          </div>
                          {workout.origin ? <div className="mt-0.5 text-[10px] text-zinc-500">{getRunOriginLabel(workout.origin)}</div> : null}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-zinc-800 px-3 py-4 text-sm text-zinc-400">
                    No workouts match the current filters.
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      {!canAddMore ? (
        <div className="rounded-lg bg-yellow-500/10 py-2 text-center text-xs text-yellow-400">
          Maximum {maxSelections} workouts selected
        </div>
      ) : null}
    </div>
  );
}
