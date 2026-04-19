import { Activity, TrendingUp, Clock, Heart, Search, Calendar, X, ArrowRight, Plus } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { useState, useMemo } from 'react';
import { Card } from '../components/ui/card';
import { BottomNav } from '../components/BottomNav';
import { workouts, Workout } from '../data/workouts';

const WORKOUT_COLORS = [
  'border-blue-500',
  'border-purple-500',
  'border-orange-500',
  'border-emerald-500',
  'border-red-500',
  'border-yellow-500',
  'border-pink-500',
  'border-cyan-500',
];

export function Workouts() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedWorkoutIds, setSelectedWorkoutIds] = useState<string[]>([]);

  const formatPace = (pace: number) => {
    const mins = Math.floor(pace);
    const secs = Math.round((pace - mins) * 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Apply all filters
  const filteredWorkouts = useMemo(() => {
    let results = workouts;

    // Search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      results = results.filter(w => w.title.toLowerCase().includes(query));
    }

    // Date range filter
    if (startDate) {
      results = results.filter(w => new Date(w.date) >= new Date(startDate));
    }
    if (endDate) {
      results = results.filter(w => new Date(w.date) <= new Date(endDate));
    }

    return results;
  }, [searchQuery, startDate, endDate]);

  // Get selected workouts in order
  const selectedWorkouts = selectedWorkoutIds
    .map(id => workouts.find(w => w.id === id))
    .filter(Boolean) as Workout[];

  // Add to comparison
  const addToCompare = (workoutId: string) => {
    if (selectedWorkoutIds.includes(workoutId)) {
      return; // Already selected
    }
    if (selectedWorkoutIds.length >= 8) {
      return; // Max 8 workouts
    }
    setSelectedWorkoutIds([...selectedWorkoutIds, workoutId]);
  };

  // Remove from selection
  const removeFromSelection = (workoutId: string) => {
    setSelectedWorkoutIds(selectedWorkoutIds.filter(id => id !== workoutId));
  };

  // Clear all filters
  const clearFilters = () => {
    setSearchQuery('');
    setStartDate('');
    setEndDate('');
  };

  // Navigate to compare
  const handleGoToCompare = () => {
    navigate('/compare', { state: { selectedWorkoutIds } });
  };

  const hasActiveFilters = searchQuery || startDate || endDate;

  return (
    <div className="min-h-screen bg-zinc-950 text-white pb-24">
      {/* Header */}
      <div className="px-4 pt-safe pt-8 pb-4">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold mb-1">Workouts</h1>
            <p className="text-sm text-zinc-400">{filteredWorkouts.length} workouts</p>
          </div>
        </div>

        {/* Filters */}
        <div className="space-y-3">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
            <input
              type="text"
              placeholder="Search workouts by name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-zinc-900 border border-zinc-800 rounded-lg text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>

          {/* Date Range */}
          <div className="grid grid-cols-2 gap-2">
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 pointer-events-none" />
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full pl-10 pr-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-sm text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                placeholder="Start date"
              />
            </div>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 pointer-events-none" />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full pl-10 pr-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-sm text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                placeholder="End date"
              />
            </div>
          </div>

          {/* Clear Filters */}
          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="text-xs text-zinc-400 hover:text-white transition-colors"
            >
              Clear all filters
            </button>
          )}
        </div>
      </div>

      {/* Selected Workouts Panel */}
      {selectedWorkoutIds.length > 0 && (
        <div className="px-4 mb-4 sticky top-0 z-10 pt-2 pb-2 bg-zinc-950">
          <Card className="p-4 bg-purple-500/10 border-purple-500/30">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-medium text-sm">Selected for Comparison</h3>
                <p className="text-xs text-zinc-400">{selectedWorkoutIds.length} of 8 workouts</p>
              </div>
              <button
                onClick={handleGoToCompare}
                className="flex items-center gap-1 px-4 py-2 bg-purple-500 hover:bg-purple-600 rounded-lg text-sm font-medium transition-colors"
              >
                Go to Compare
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedWorkouts.map((workout, index) => (
                <div
                  key={workout.id}
                  className={`flex items-center gap-2 px-3 py-1.5 bg-zinc-900 border-2 ${WORKOUT_COLORS[index % WORKOUT_COLORS.length]} rounded-lg`}
                >
                  <div className="text-xs">
                    <div className="font-medium">{workout.title}</div>
                    <div className="text-zinc-400">
                      {new Date(workout.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </div>
                  </div>
                  <button
                    onClick={() => removeFromSelection(workout.id)}
                    className="text-zinc-400 hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
            {selectedWorkoutIds.length >= 8 && (
              <p className="text-xs text-yellow-400 mt-2">Maximum of 8 workouts selected</p>
            )}
          </Card>
        </div>
      )}

      {/* Workout List */}
      <div className="px-4">
        {filteredWorkouts.length === 0 ? (
          <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
            <p className="text-zinc-400">No workouts found matching your filters</p>
          </Card>
        ) : (
          <div className="space-y-3">
            {filteredWorkouts.map((workout) => {
              const isSelected = selectedWorkoutIds.includes(workout.id);
              const selectionIndex = selectedWorkoutIds.indexOf(workout.id);

              return (
                <Card
                  key={workout.id}
                  className={`p-4 bg-zinc-900/50 border-2 transition-all ${
                    isSelected
                      ? `${WORKOUT_COLORS[selectionIndex % WORKOUT_COLORS.length]} bg-zinc-800/50`
                      : 'border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <h3 className="font-medium mb-1">{workout.title}</h3>
                      <p className="text-xs text-zinc-400">
                        {new Date(workout.date).toLocaleDateString('en-US', {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        })}
                      </p>
                    </div>
                    <span className={`text-xs px-2 py-1 rounded font-medium ${
                      workout.type === 'tempo' ? 'bg-orange-500/10 text-orange-400' :
                      workout.type === 'interval' ? 'bg-red-500/10 text-red-400' :
                      workout.type === 'long' ? 'bg-purple-500/10 text-purple-400' :
                      'bg-blue-500/10 text-blue-400'
                    }`}>
                      {workout.type}
                    </span>
                  </div>

                  {/* Metrics Grid */}
                  <div className="grid grid-cols-4 gap-3 mb-3">
                    <div>
                      <div className="flex items-center gap-1 mb-1">
                        <Activity className="w-3 h-3 text-zinc-500" />
                        <div className="text-[10px] text-zinc-500 uppercase tracking-wide">Distance</div>
                      </div>
                      <div className="text-sm font-semibold">{workout.distance} km</div>
                    </div>
                    <div>
                      <div className="flex items-center gap-1 mb-1">
                        <TrendingUp className="w-3 h-3 text-zinc-500" />
                        <div className="text-[10px] text-zinc-500 uppercase tracking-wide">Pace</div>
                      </div>
                      <div className="text-sm font-semibold">{formatPace(workout.avgPace)}</div>
                    </div>
                    <div>
                      <div className="flex items-center gap-1 mb-1">
                        <Clock className="w-3 h-3 text-zinc-500" />
                        <div className="text-[10px] text-zinc-500 uppercase tracking-wide">Time</div>
                      </div>
                      <div className="text-sm font-semibold">{workout.duration}m</div>
                    </div>
                    <div>
                      <div className="flex items-center gap-1 mb-1">
                        <Heart className="w-3 h-3 text-zinc-500" />
                        <div className="text-[10px] text-zinc-500 uppercase tracking-wide">HR</div>
                      </div>
                      <div className="text-sm font-semibold">{workout.avgHeartRate}</div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex gap-2">
                    <Link to={`/workout/${workout.id}`} className="flex-1">
                      <button className="w-full px-3 py-2 text-sm bg-zinc-800 hover:bg-zinc-700 rounded-lg transition-colors font-medium">
                        View Details
                      </button>
                    </Link>
                    <button
                      onClick={() => addToCompare(workout.id)}
                      disabled={isSelected || selectedWorkoutIds.length >= 8}
                      className={`flex-1 px-3 py-2 text-sm rounded-lg transition-colors font-medium flex items-center justify-center gap-1 ${
                        isSelected
                          ? 'bg-purple-500/20 text-purple-400 cursor-default'
                          : selectedWorkoutIds.length >= 8
                          ? 'bg-zinc-800/50 text-zinc-600 cursor-not-allowed'
                          : 'bg-purple-500/10 text-purple-400 hover:bg-purple-500/20'
                      }`}
                    >
                      {isSelected ? (
                        'Added'
                      ) : (
                        <>
                          <Plus className="w-3 h-3" />
                          Add to Compare
                        </>
                      )}
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <BottomNav />
    </div>
  );
}
