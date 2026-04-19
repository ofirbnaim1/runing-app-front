import { useState, useMemo } from 'react';
import { Users, Target, TrendingUp, Heart, Activity, Zap } from 'lucide-react';
import { BottomNav } from '../components/BottomNav';
import { Card } from '../components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { athletes } from '../data/athletes';
import { findSimilarAthletes, suggestGroups } from '../utils/athleteMatching';

type WorkoutTypeFilter = 'all' | 'tempo' | 'interval' | 'long';

export function Coach() {
  const [selectedAthleteId, setSelectedAthleteId] = useState<string | null>(null);
  const [workoutFilter, setWorkoutFilter] = useState<WorkoutTypeFilter>('all');

  const formatPace = (pace: number) => {
    const mins = Math.floor(pace);
    const secs = Math.round((pace - mins) * 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Filter athletes based on workout type
  const filteredAthletes = useMemo(() => {
    if (workoutFilter === 'all') return athletes;
    return athletes.filter(athlete =>
      athlete.stats.preferredTypes.includes(workoutFilter as any)
    );
  }, [workoutFilter]);

  // Selected athlete data
  const selectedAthlete = selectedAthleteId
    ? athletes.find(a => a.id === selectedAthleteId)
    : null;

  // Find similar athletes for selected athlete
  const similarAthletes = useMemo(() => {
    if (!selectedAthlete) return [];
    return findSimilarAthletes(
      selectedAthlete,
      filteredAthletes,
      workoutFilter === 'all' ? undefined : workoutFilter
    );
  }, [selectedAthlete, filteredAthletes, workoutFilter]);

  // Generate suggested groups
  const suggestedGroupsList = useMemo(() => {
    return suggestGroups(
      filteredAthletes,
      workoutFilter === 'all' ? undefined : workoutFilter,
      3,
      5
    );
  }, [filteredAthletes, workoutFilter]);

  return (
    <div className="min-h-screen bg-zinc-950 text-white pb-24">
      {/* Header */}
      <div className="px-4 pt-safe pt-8 pb-4">
        <div className="flex items-center gap-3 mb-2">
          <Users className="w-6 h-6 text-purple-400" />
          <h1 className="text-2xl font-bold">Coach</h1>
        </div>
        <p className="text-zinc-400 text-sm">Organize athletes into training groups</p>
      </div>

      {/* Workout Type Filter */}
      <div className="px-4 mb-6">
        <div className="flex gap-2 overflow-x-auto pb-2">
          <button
            onClick={() => setWorkoutFilter('all')}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              workoutFilter === 'all'
                ? 'bg-purple-500 text-white'
                : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
            }`}
          >
            All Types
          </button>
          <button
            onClick={() => setWorkoutFilter('tempo')}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              workoutFilter === 'tempo'
                ? 'bg-orange-500 text-white'
                : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
            }`}
          >
            Tempo
          </button>
          <button
            onClick={() => setWorkoutFilter('interval')}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              workoutFilter === 'interval'
                ? 'bg-red-500 text-white'
                : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
            }`}
          >
            Interval
          </button>
          <button
            onClick={() => setWorkoutFilter('long')}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              workoutFilter === 'long'
                ? 'bg-blue-500 text-white'
                : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
            }`}
          >
            Long Run
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="px-4">
        <Tabs defaultValue="athletes" className="w-full">
          <TabsList className="grid w-full grid-cols-2 bg-zinc-900 border-2 border-zinc-800 p-1 mb-6">
            <TabsTrigger
              value="athletes"
              className="data-[state=active]:bg-purple-500 data-[state=active]:text-white transition-all duration-200"
            >
              Athletes
            </TabsTrigger>
            <TabsTrigger
              value="groups"
              className="data-[state=active]:bg-purple-500 data-[state=active]:text-white transition-all duration-200"
            >
              Suggested Groups
            </TabsTrigger>
          </TabsList>

          {/* Athletes Tab */}
          <TabsContent value="athletes" className="space-y-6">
            {/* Athletes List */}
            <div>
              <h2 className="font-semibold mb-3 text-sm text-zinc-400">
                {filteredAthletes.length} Athletes
              </h2>
              <div className="space-y-2">
                {filteredAthletes.map(athlete => (
                  <Card
                    key={athlete.id}
                    onClick={() => setSelectedAthleteId(athlete.id === selectedAthleteId ? null : athlete.id)}
                    className={`p-4 bg-zinc-900/50 border-zinc-800 cursor-pointer transition-all ${
                      selectedAthleteId === athlete.id
                        ? 'border-purple-500 bg-purple-500/10'
                        : 'hover:bg-zinc-800/50'
                    }`}
                  >
                    <div className="flex items-start justify-between mb-3">
                      <div>
                        <h3 className="font-medium">{athlete.name}</h3>
                        <p className="text-xs text-zinc-400">{athlete.age} years old</p>
                      </div>
                      <div className="text-right">
                        <div className="text-lg font-bold text-purple-400">
                          {formatPace(athlete.stats.avgPace)}
                        </div>
                        <div className="text-xs text-zinc-400">avg pace</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <div className="flex items-center gap-1 text-xs text-zinc-500 mb-1">
                          <Target className="w-3 h-3" />
                          Consistency
                        </div>
                        <div className="text-sm font-medium">{athlete.stats.paceConsistency}%</div>
                      </div>
                      <div>
                        <div className="flex items-center gap-1 text-xs text-zinc-500 mb-1">
                          <Heart className="w-3 h-3" />
                          Avg HR
                        </div>
                        <div className="text-sm font-medium">{athlete.stats.avgHeartRate} bpm</div>
                      </div>
                      <div>
                        <div className="flex items-center gap-1 text-xs text-zinc-500 mb-1">
                          <Activity className="w-3 h-3" />
                          Volume
                        </div>
                        <div className="text-sm font-medium">{athlete.stats.weeklyVolume} km/wk</div>
                      </div>
                    </div>

                    {/* Workout type badges */}
                    <div className="flex gap-1 mt-3">
                      {athlete.stats.preferredTypes.map(type => (
                        <span
                          key={type}
                          className={`text-[10px] px-2 py-0.5 rounded font-medium ${
                            type === 'tempo'
                              ? 'bg-orange-500/10 text-orange-400'
                              : type === 'interval'
                              ? 'bg-red-500/10 text-red-400'
                              : type === 'long'
                              ? 'bg-blue-500/10 text-blue-400'
                              : 'bg-emerald-500/10 text-emerald-400'
                          }`}
                        >
                          {type}
                        </span>
                      ))}
                    </div>
                  </Card>
                ))}
              </div>
            </div>

            {/* Similar Athletes */}
            {selectedAthlete && similarAthletes.length > 0 && (
              <div>
                <h2 className="font-semibold mb-3">Similar Athletes to {selectedAthlete.name}</h2>
                <div className="space-y-2">
                  {similarAthletes.map(match => (
                    <Card key={match.athlete.id} className="p-4 bg-zinc-900/50 border-zinc-800">
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex-1">
                          <h3 className="font-medium">{match.athlete.name}</h3>
                          <p className="text-xs text-zinc-400">{match.athlete.age} years old</p>
                        </div>
                        <div className="text-right">
                          <div className="flex items-center gap-2">
                            <div className="text-2xl font-bold text-emerald-400">
                              {match.matchScore}%
                            </div>
                          </div>
                          <div className="text-xs text-zinc-400">match</div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 mb-3">
                        <div className="text-xs">
                          <span className="text-zinc-500">Pace:</span>{' '}
                          <span className="text-white font-mono">{formatPace(match.athlete.stats.avgPace)}</span>
                        </div>
                        <div className="text-xs">
                          <span className="text-zinc-500">Consistency:</span>{' '}
                          <span className="text-white">{match.athlete.stats.paceConsistency}%</span>
                        </div>
                        <div className="text-xs">
                          <span className="text-zinc-500">HR:</span>{' '}
                          <span className="text-white">{match.athlete.stats.avgHeartRate} bpm</span>
                        </div>
                        <div className="text-xs">
                          <span className="text-zinc-500">Volume:</span>{' '}
                          <span className="text-white">{match.athlete.stats.weeklyVolume} km/wk</span>
                        </div>
                      </div>

                      {/* Match Reasons */}
                      <div className="flex flex-wrap gap-1">
                        {match.matchReasons.map((reason, idx) => (
                          <span
                            key={idx}
                            className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400"
                          >
                            {reason}
                          </span>
                        ))}
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>

          {/* Suggested Groups Tab */}
          <TabsContent value="groups" className="space-y-4">
            <div className="mb-4">
              <p className="text-sm text-zinc-400">
                {suggestedGroupsList.length} training groups based on performance similarity
              </p>
            </div>

            {suggestedGroupsList.map(group => (
              <Card key={group.id} className="p-4 bg-zinc-900/50 border-zinc-800">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="font-semibold text-lg">{group.name}</h3>
                    <p className="text-xs text-zinc-400">{group.athletes.length} athletes</p>
                  </div>
                  <div className="text-right">
                    <div className="flex items-center gap-1">
                      <Zap className="w-4 h-4 text-purple-400" />
                      <span className="text-lg font-bold text-purple-400">{group.avgMatchScore}%</span>
                    </div>
                    <div className="text-xs text-zinc-400">cohesion</div>
                  </div>
                </div>

                {/* Group Characteristics */}
                <div className="flex flex-wrap gap-1 mb-3">
                  {group.characteristics.map((char, idx) => (
                    <span
                      key={idx}
                      className="text-xs px-2 py-1 rounded bg-purple-500/10 text-purple-400 font-medium"
                    >
                      {char}
                    </span>
                  ))}
                </div>

                {/* Group Members */}
                <div className="space-y-2">
                  {group.athletes.map(athlete => (
                    <div
                      key={athlete.id}
                      className="flex items-center justify-between p-2 rounded bg-zinc-800/50"
                    >
                      <div>
                        <div className="font-medium text-sm">{athlete.name}</div>
                        <div className="text-xs text-zinc-400">
                          {formatPace(athlete.stats.avgPace)} • {athlete.stats.avgHeartRate} bpm
                        </div>
                      </div>
                      <div className="text-xs text-zinc-400">
                        {athlete.stats.weeklyVolume} km/wk
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            ))}

            {suggestedGroupsList.length === 0 && (
              <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
                <p className="text-zinc-400">
                  Not enough athletes to form groups. Select different filters or add more athletes.
                </p>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <BottomNav />
    </div>
  );
}
