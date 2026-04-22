interface ChartLegendListItem {
  id: string;
  label: string;
  color: string;
}

interface ChartLegendListProps {
  items: ChartLegendListItem[];
  className?: string;
}

export function ChartLegendList({ items, className = '' }: ChartLegendListProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <div className={`mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs ${className}`.trim()}>
      {items.map((item) => (
        <div key={item.id} className="inline-flex items-center gap-2 text-zinc-300">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
          <span>{item.label}</span>
        </div>
      ))}
    </div>
  );
}
