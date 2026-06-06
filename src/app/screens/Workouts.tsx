import { Activity, TrendingUp, Clock, Heart, Search, Calendar, X, ArrowRight, Plus, RefreshCw } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { useState, useMemo, useEffect } from 'react';
import { Card } from '../components/ui/card';
import { BottomNav } from '../components/BottomNav';
import type { WorkoutSummaryListItemDto } from '../api/contracts';
import { fetchWorkouts } from '../api/runcompare';
import { toApiError } from '../api/client';
import { getAthleteEmail } from '../session';
import { formatDurationHms } from '../utils/formatters';
import { getIconSemanticClass } from '../design/iconSemantics';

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
  const athleteEmail = getAthleteEmail();
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedWorkoutIds, setSelectedWorkoutIds] = useState<string[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutSummaryListItemDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!athleteEmail) {
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const response = await fetchWorkouts({ athleteEmail });
        if (!cancelled) {
          setWorkouts(response.items);
        }
      } catch (err) {
        if (!cancelled) {
          setError(toApiError(err).message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [athleteEmail]);

  const filteredWorkouts = useMemo(() => {
    return workouts.filter((workout) => {
      const matchesSearch = !searchQuery.trim() ||
        workout.workoutName.toLowerCase().includes(searchQuery.trim().toLowerCase());

      const matchesStart = !startDate || workout.activityDate >= startDate;
      const matchesEnd = !endDate || workout.activityDate <= endDate;

      return matchesSearch && matchesStart && matchesEnd;
    });
  }, [endDate, searchQuery, startDate, workouts]);

  const selectedWorkouts = selectedWorkoutIds
    .map((id) => workouts.find((workout) => workout.activityId === id))
    .filter(Boolean) as WorkoutSummaryListItemDto[];

  const addToCompare = (workoutId: string) => {
    if (selectedWorkoutIds.includes(workoutId) || selectedWorkoutIds.length >= 8) {
      return;
    }

    setSelectedWorkoutIds([...selectedWorkoutIds, workoutId]);
  };

  const removeFromSelection = (workoutId: string) => {
    setSelectedWorkoutIds(selectedWorkoutIds.filter((id) => id !== workoutId));
  };

  const clearFilters = () => {
    setSearchQuery('');
    setStartDate('');
    setEndDate('');
  };

  const handleGoToCompare = () => {
    navigate('/compare', { state: { selectedWorkoutIds } });
  };

  const hasActiveFilters = searchQuery || startDate || endDate;

  if (!athleteEmail) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-900/50 border-zinc-800 max-w-md w-full">
          <h1 className="text-xl font-semibold mb-2">Missing athlete context</h1>
          <p className="text-sm text-zinc-400">Log in again before loading your workout library.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="app-screen bg-zinc-950 text-white">
      <div className="app-content px-4 pt-safe pt-8 pb-4">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold mb-1">Workouts</h1>
            <p className="text-sm text-zinc-400">{filteredWorkouts.length} workouts</p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="relative">
            <Search className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 ${getIconSemanticClass('action')}`} />
            <input
              type="text"
              placeholder="Search workouts by name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-zinc-900 border border-zinc-800 rounded-lg text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="relative">
              <Calendar className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none ${getIconSemanticClass('date')}`} />
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full pl-10 pr-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-sm text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>
            <div className="relative">
              <Calendar className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none ${getIconSemanticClass('date')}`} />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full pl-10 pr-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-sm text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>
          </div>

          {hasActiveFilters && (
            <button onClick={clearFilters} className="text-xs text-zinc-400 hover:text-white transition-colors">
              Clear all filters
            </button>
          )}
        </div>
      </div>

      {selectedWorkoutIds.length > 0 && (
        <div className="app-content px-4 mb-4 sticky top-0 z-10 pt-2 pb-2 bg-zinc-950">
          <Card className="p-4 bg-purple-500/10 border-purple-500/30">
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-medium text-sm">Selected for Comparison</h3>
                <p className="text-xs text-zinc-400">{selectedWorkoutIds.length} of 8 workouts</p>
              </div>
              <button onClick={handleGoToCompare} className="flex items-center gap-1 px-4 py-2 bg-purple-500 hover:bg-purple-600 rounded-lg text-sm font-medium transition-colors">
                Go to Compare
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedWorkouts.map((workout, index) => (
                <div
                  key={workout.activityId}
                  className={`flex items-center gap-2 px-3 py-1.5 bg-zinc-900 border-2 ${WORKOUT_COLORS[index % WORKOUT_COLORS.length]} rounded-lg`}
                >
                  <div className="text-xs">
                    <div className="font-medium">{workout.workoutName}</div>
                    <div className="text-zinc-400">{workout.activityDate}</div>
                  </div>
                  <button onClick={() => removeFromSelection(workout.activityId)} className="text-zinc-400 hover:text-white">
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      <div className="app-content px-4">
        {loading ? (
          <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
            <RefreshCw className={`w-5 h-5 animate-spin mx-auto mb-3 ${getIconSemanticClass('action')}`} />
            <p className="text-zinc-400">Loading workouts from local storage...</p>
          </Card>
        ) : error ? (
          <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
            <p className="text-zinc-300 mb-3">{error}</p>
            <button onClick={() => window.location.reload()} className="text-sm font-medium text-purple-400 hover:text-white">
              Retry
            </button>
          </Card>
        ) : filteredWorkouts.length === 0 ? (
          <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
            <p className="text-zinc-400">No workouts found matching your filters</p>
          </Card>
        ) : (
          <div className="space-y-3">
            {filteredWorkouts.map((workout) => {
              const isSelected = selectedWorkoutIds.includes(workout.activityId);
              const selectionIndex = selectedWorkoutIds.indexOf(workout.activityId);
              const formattedDuration = formatDurationHms(workout.totalTimeSeconds);

              return (
                <Card
                  key={workout.activityId}
                  className={`p-4 bg-zinc-900/50 border-2 transition-all ${
                    isSelected
                      ? `${WORKOUT_COLORS[selectionIndex % WORKOUT_COLORS.length]} bg-zinc-800/50`
                      : 'border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start justify-between mb-2.5">
                    <div>
                      <h3 className="text-xl font-semibold leading-tight text-white mb-1">{workout.workoutName}</h3>
                      <p className="text-sm text-zinc-400">{workout.activityDate}</p>
                    </div>
                    <span className="text-sm px-3 py-1 rounded font-medium bg-blue-500/10 text-blue-400">
                      {workout.sport || 'RUNNING'}
                    </span>
                  </div>

                  <div className="mb-3.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <div className="flex items-center gap-1 mb-1">
                        <Activity className={`w-3.5 h-3.5 ${getIconSemanticClass('distance')}`} />
                        <div className="text-xs text-zinc-400 uppercase tracking-wide">Distance</div>
                      </div>
                      <div className="text-lg font-semibold text-white leading-tight">{workout.totalDistanceKm.toFixed(1)} km</div>
                    </div>
                    <div>
                      <div className="flex items-center gap-1 mb-1">
                        <TrendingUp className={`w-3.5 h-3.5 ${getIconSemanticClass('pace')}`} />
                        <div className="text-xs text-zinc-400 uppercase tracking-wide">Pace</div>
                      </div>
                      <div className="text-lg font-semibold text-white leading-tight">{workout.avgPace}</div>
                    </div>
                    <div>
                      <div className="flex items-center gap-1 mb-1">
                        <Clock className={`w-3.5 h-3.5 ${getIconSemanticClass('duration')}`} />
                        <div className="text-xs text-zinc-400 uppercase tracking-wide">Time</div>
                      </div>
                      <div className="text-lg font-semibold text-white leading-tight">{formattedDuration}</div>
                    </div>
                    <div>
                      <div className="flex items-center gap-1 mb-1">
                        <Heart className={`w-3.5 h-3.5 ${getIconSemanticClass('heartRate')}`} />
                        <div className="text-xs text-zinc-400 uppercase tracking-wide">HR</div>
                      </div>
                      <div className="text-lg font-semibold text-white leading-tight">{workout.avgHr}</div>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <Link to={`/workout/${workout.activityId}`} className="flex-1">
                      <button className="w-full px-3 py-2 text-sm bg-zinc-800 hover:bg-zinc-700 rounded-lg transition-colors font-medium">
                        View Details
                      </button>
                    </Link>
                    <button
                      onClick={() => addToCompare(workout.activityId)}
                      disabled={isSelected || selectedWorkoutIds.length >= 8}
                      className={`flex-1 px-3 py-2 text-sm rounded-lg transition-colors font-medium flex items-center justify-center gap-1 ${
                        isSelected
                          ? 'bg-purple-500/20 text-purple-400 cursor-default'
                          : selectedWorkoutIds.length >= 8
                          ? 'bg-zinc-800/50 text-zinc-600 cursor-not-allowed'
                          : 'bg-purple-500/10 text-purple-400 hover:bg-purple-500/20'
                      }`}
                    >
                      {isSelected ? 'Added' : <><Plus className="w-3 h-3" />Add to Compare</>}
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
