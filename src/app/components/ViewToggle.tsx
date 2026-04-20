import { BarChart3, Table2 } from 'lucide-react';

interface ViewToggleProps {
  view: 'chart' | 'table';
  onViewChange: (view: 'chart' | 'table') => void;
}

export function ViewToggle({ view, onViewChange }: ViewToggleProps) {
  return (
    <div className="inline-flex items-center gap-1 p-1 bg-zinc-900 border border-zinc-800 rounded-lg">
      <button
        onClick={() => onViewChange('chart')}
        className={`px-2 py-1 rounded transition-all duration-200 ${
          view === 'chart'
            ? 'bg-blue-500 text-white'
            : 'text-zinc-400 hover:text-zinc-300'
        }`}
        aria-label="Chart view"
      >
        <BarChart3 className="w-4 h-4 icon-action" />
      </button>
      <button
        onClick={() => onViewChange('table')}
        className={`px-2 py-1 rounded transition-all duration-200 ${
          view === 'table'
            ? 'bg-blue-500 text-white'
            : 'text-zinc-400 hover:text-zinc-300'
        }`}
        aria-label="Table view"
      >
        <Table2 className="w-4 h-4 icon-action" />
      </button>
    </div>
  );
}
