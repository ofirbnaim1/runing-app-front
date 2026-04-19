interface SegmentTableProps {
  data: Array<{
    id: string;
    segment: string;
    [key: string]: any;
  }>;
  workoutNames: string[];
  colors: Array<{
    text: string;
    border: string;
  }>;
  formatPace: (pace: number) => string;
}

export function SegmentTable({
  data,
  workoutNames,
  colors,
  formatPace,
}: SegmentTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-800">
            <th className="text-left py-2 px-3 text-zinc-400 font-medium text-xs">Phase</th>
            {workoutNames.map((name, idx) => (
              <th key={idx} className="text-left py-2 px-3 text-zinc-400 font-medium text-xs">
                <div className="flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full ${colors[idx].border.replace('border-', 'bg-')}`} />
                  <span className="truncate max-w-[80px]">{name}</span>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={row.id} className="border-b border-zinc-800/50 hover:bg-zinc-900/30 transition-colors">
              <td className="py-2 px-3 font-medium">{row.segment}</td>
              {workoutNames.map((_, idx) => {
                const pace = row[`workout${idx}`];
                return (
                  <td key={idx} className={`py-2 px-3 ${colors[idx].text}`}>
                    {pace && pace > 0 ? formatPace(pace) : '-'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
