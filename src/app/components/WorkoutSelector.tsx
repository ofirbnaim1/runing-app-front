import { useState } from 'react';
import { Search, X, ChevronUp, ChevronDown } from 'lucide-react';
import { Card } from './ui/card';
import { Input } from './ui/input';
import { Workout } from '../data/workouts';
import { DateRangeFields } from './DateRangeFields';

interface WorkoutSelectorProps {
  workouts: Workout[];
  selectedIds: string[];
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onReorder?: (ids: string[]) => void;
  maxSelections?: number;
  colors: string[];
}

export function WorkoutSelector({
  workouts,
  selectedIds,
  onSelect,
  onRemove,
  onReorder,
  maxSelections = 8,
  colors
}: WorkoutSelectorProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const clearFilters = () => {
    setSearchQuery('');
    setStartDate('');
    setEndDate('');
    setShowDropdown(false);
  };

  const filteredWorkouts = workouts.filter(w => {
    if (selectedIds.includes(w.id)) return false;

    // Search filter
    if (searchQuery && !(
      w.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      w.type.toLowerCase().includes(searchQuery.toLowerCase()) ||
      new Date(w.date).toLocaleDateString('en-US').includes(searchQuery)
    )) {
      return false;
    }

    // Date range filter
    const workoutDate = w.date.slice(0, 10);
    if (startDate && workoutDate < startDate) return false;
    if (endDate && workoutDate > endDate) return false;

    return true;
  });

  const selectedWorkouts = selectedIds
    .map(id => workouts.find(w => w.id === id))
    .filter(Boolean) as Workout[];

  const canAddMore = selectedIds.length < maxSelections;
  const hasActiveFilters = Boolean(searchQuery || startDate || endDate);

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric'
    });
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
      {/* Selection Options */}
      {canAddMore && (
        <div className="space-y-3">
          <h3 className="text-sm font-medium text-zinc-300">Add Workouts</h3>

          {/* Search */}
          <div className="relative min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
            <Input
              placeholder="Search by name or type..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowDropdown(true);
              }}
              onFocus={() => setShowDropdown(true)}
              className="pl-10 bg-zinc-900 border-zinc-800 text-white"
            />

            {/* Dropdown */}
            {showDropdown && searchQuery && filteredWorkouts.length > 0 && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setShowDropdown(false)}
                />
                <Card className="absolute top-full mt-2 w-full bg-zinc-900 border-zinc-800 z-20 max-h-64 overflow-y-auto">
                  {filteredWorkouts.slice(0, 8).map((workout) => (
                    <button
                      key={workout.id}
                      onClick={() => {
                        onSelect(workout.id);
                        setSearchQuery('');
                        setShowDropdown(false);
                      }}
                      className="w-full px-4 py-3 text-left hover:bg-zinc-800 transition-colors border-b border-zinc-800 last:border-0"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-white truncate">{workout.title}</div>
                          <div className="text-xs text-zinc-400 mt-0.5">
                            {formatDate(workout.date)} • {workout.distance} km
                          </div>
                        </div>
                        <span className={`ml-2 text-xs px-2 py-1 rounded flex-shrink-0 ${
                          workout.type === 'tempo' ? 'bg-orange-500/10 text-orange-400' :
                          workout.type === 'interval' ? 'bg-red-500/10 text-red-400' :
                          workout.type === 'long' ? 'bg-purple-500/10 text-purple-400' :
                          'bg-blue-500/10 text-blue-400'
                        }`}>
                          {workout.type}
                        </span>
                      </div>
                    </button>
                  ))}
                </Card>
              </>
            )}
          </div>

          {/* Date Range Filter */}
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

          {/* Filtered workouts quick add */}
          {!searchQuery && filteredWorkouts.length > 0 && filteredWorkouts.length <= 8 && (
            <div className="space-y-2">
              <div className="text-xs text-zinc-400">
                {startDate || endDate ? 'Workouts in date range' : 'Quick Add'}
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1">
                {filteredWorkouts.slice(0, 6).map((workout) => (
                  <button
                    key={workout.id}
                    onClick={() => onSelect(workout.id)}
                    className="w-full px-3 py-2 text-left bg-zinc-900 hover:bg-zinc-800 rounded-lg transition-colors border border-zinc-800"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-white truncate">{workout.title}</div>
                        <div className="text-xs text-zinc-400">{formatDate(workout.date)}</div>
                      </div>
                      <span className={`ml-2 text-xs px-2 py-0.5 rounded flex-shrink-0 ${
                        workout.type === 'tempo' ? 'bg-orange-500/10 text-orange-400' :
                        workout.type === 'interval' ? 'bg-red-500/10 text-red-400' :
                        workout.type === 'long' ? 'bg-purple-500/10 text-purple-400' :
                        'bg-blue-500/10 text-blue-400'
                      }`}>
                        {workout.type}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Selected Workouts */}
      {selectedWorkouts.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-sm font-medium text-zinc-300">
              Selected Workouts ({selectedWorkouts.length}/{maxSelections})
            </div>
            {onReorder && selectedWorkouts.length > 1 && (
              <div className="text-xs text-zinc-500">Drag to reorder</div>
            )}
          </div>
          <div className="space-y-2">
            {selectedWorkouts.map((workout, idx) => {
              const colorIndex = selectedIds.indexOf(workout.id);
              return (
                <div
                  key={workout.id}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg border-2 ${colors[colorIndex]} bg-zinc-900`}
                >
                  {onReorder && selectedWorkouts.length > 1 && (
                    <div className="flex flex-col gap-0.5">
                      <button
                        onClick={() => moveUp(idx)}
                        disabled={idx === 0}
                        className={`${idx === 0 ? 'text-zinc-700 cursor-not-allowed' : 'text-zinc-400 hover:text-white'}`}
                      >
                        <ChevronUp className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => moveDown(idx)}
                        disabled={idx === selectedWorkouts.length - 1}
                        className={`${idx === selectedWorkouts.length - 1 ? 'text-zinc-700 cursor-not-allowed' : 'text-zinc-400 hover:text-white'}`}
                      >
                        <ChevronDown className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-white truncate">
                      {workout.title}
                    </div>
                    <div className="text-xs text-zinc-400">
                      {formatDate(workout.date)} • {workout.distance} km
                    </div>
                  </div>
                  <button
                    onClick={() => onRemove(workout.id)}
                    className="text-zinc-400 hover:text-white transition-colors flex-shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!canAddMore && (
        <div className="text-xs text-yellow-400 text-center py-2 bg-yellow-500/10 rounded-lg">
          Maximum {maxSelections} workouts selected
        </div>
      )}
    </div>
  );
}
