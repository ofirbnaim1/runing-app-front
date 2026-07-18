import { formatDistanceKm } from '../utils/formatters';

interface PaceTrendTableProps {
  data: Array<{
    id: string;
    date: string;
    pace: number;
    distance: number;
  }>;
  formatPace: (pace: number) => string;
}

export function PaceTrendTable({ data, formatPace }: PaceTrendTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-800">
            <th className="text-left py-2 px-3 text-zinc-400 font-medium text-xs">Date</th>
            <th className="text-right py-2 px-3 text-zinc-400 font-medium text-xs">Distance</th>
            <th className="text-right py-2 px-3 text-zinc-400 font-medium text-xs">Pace</th>
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={row.id} className="border-b border-zinc-800/50 hover:bg-zinc-900/30 transition-colors">
              <td className="py-2 px-3 font-medium">{row.date}</td>
              <td className="py-2 px-3 text-right text-blue-400">{formatDistanceKm(row.distance)}</td>
              <td className="py-2 px-3 text-right text-blue-400">{formatPace(row.pace)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
