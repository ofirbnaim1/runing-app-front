import { formatDistanceKm } from '../utils/formatters';

interface WorkoutSegmentsTableProps {
  data: Array<{
    id: string;
    type: string;
    distance: number;
    pace: number;
    heartRate: number;
  }>;
  formatPace: (pace: number) => string;
}

export function WorkoutSegmentsTable({ data, formatPace }: WorkoutSegmentsTableProps) {
  const getSegmentColor = (type: string) => {
    const lowerType = type.toLowerCase();
    if (lowerType === 'warmup') return 'text-blue-400';
    if (lowerType === 'main') return 'text-orange-400';
    if (lowerType === 'cooldown') return 'text-purple-400';
    return 'text-zinc-300';
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-800">
            <th className="text-left py-2 px-3 text-zinc-400 font-medium text-xs">Phase</th>
            <th className="text-right py-2 px-3 text-zinc-400 font-medium text-xs">Distance</th>
            <th className="text-right py-2 px-3 text-zinc-400 font-medium text-xs">Pace</th>
            <th className="text-right py-2 px-3 text-zinc-400 font-medium text-xs">HR</th>
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={row.id} className="border-b border-zinc-800/50 hover:bg-zinc-900/30 transition-colors">
              <td className={`py-2 px-3 font-medium ${getSegmentColor(row.type)}`}>
                {row.type}
              </td>
              <td className="py-2 px-3 text-right">{formatDistanceKm(row.distance)}</td>
              <td className="py-2 px-3 text-right">{formatPace(row.pace)}</td>
              <td className="py-2 px-3 text-right">{row.heartRate} bpm</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
