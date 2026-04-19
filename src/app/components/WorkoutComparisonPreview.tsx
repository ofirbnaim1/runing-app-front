import { Card } from './ui/card';
import { Link } from 'react-router';
import { Workout } from '../data/workouts';

interface WorkoutComparisonPreviewProps {
  workout: Workout;
  color: {
    border: string;
    text: string;
    bg: string;
  };
  formatPace: (pace: number) => string;
}

export function WorkoutComparisonPreview({ workout, color, formatPace }: WorkoutComparisonPreviewProps) {
  return (
    <Link to={`/workout/${workout.id}`}>
      <Card className={`p-3 bg-zinc-900/50 border-2 ${color.border} hover:bg-zinc-900/70 transition-colors`}>
        <div className="mb-2">
          <div className={`text-xs ${color.text} mb-1 font-medium`}>
            {new Date(workout.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          </div>
          <div className="text-xs text-zinc-400 truncate">{workout.title}</div>
        </div>
        <div className="space-y-1.5">
          <div>
            <div className="text-[10px] text-zinc-500 uppercase tracking-wide">Distance</div>
            <div className={`text-sm font-semibold ${color.text}`}>{workout.distance} km</div>
          </div>
          <div>
            <div className="text-[10px] text-zinc-500 uppercase tracking-wide">Pace</div>
            <div className={`text-sm font-semibold ${color.text}`}>{formatPace(workout.avgPace)}</div>
          </div>
        </div>
      </Card>
    </Link>
  );
}
