interface ComparisonMetricsTableProps {
  data: Array<{
    id: string;
    metric: string;
    [key: string]: any;
  }>;
  columns: string[];
  colors: Array<{
    text: string;
    border: string;
  }>;
}

export function ComparisonMetricsTable({
  data,
  columns,
  colors,
}: ComparisonMetricsTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-800">
            <th className="text-left py-2 px-3 text-zinc-400 font-medium text-xs">Metric</th>
            {columns.map((col, idx) => (
              <th key={idx} className="text-right py-2 px-3 text-zinc-400 font-medium text-xs">
                <div className="flex items-center justify-end gap-2">
                  <div className={`w-2 h-2 rounded-full ${colors[idx].border.replace('border-', 'bg-')}`} />
                  <span>{col}</span>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={row.id} className="border-b border-zinc-800/50 hover:bg-zinc-900/30 transition-colors">
              <td className="py-2 px-3 font-medium">{row.metric}</td>
              {columns.map((_, idx) => {
                const key = idx === 0 ? 'period1' : idx === 1 ? 'period2' : `week${idx + 1}`;
                const value = row[key];
                return (
                  <td key={idx} className={`py-2 px-3 text-right ${colors[idx].text}`}>
                    {value !== undefined ? value : '-'}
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
