import { Plus, X, Calendar as CalendarIcon } from 'lucide-react';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';

interface Period {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
}

interface PeriodSelectorProps {
  periods: Period[];
  onAdd: () => void;
  onRemove: (id: string) => void;
  onUpdateLabel: (id: string, label: string) => void;
  onUpdateStartDate: (id: string, date: string) => void;
  onUpdateEndDate: (id: string, date: string) => void;
  maxPeriods: number;
  colors: string[];
}

export function PeriodSelector({
  periods,
  onAdd,
  onRemove,
  onUpdateLabel,
  onUpdateStartDate,
  onUpdateEndDate,
  maxPeriods,
  colors,
}: PeriodSelectorProps) {
  return (
    <div className="space-y-3">
      {/* Selected Periods */}
      {periods.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs text-zinc-400 mb-2">Selected Periods ({periods.length}/{maxPeriods})</div>
          {periods.map((period, idx) => (
            <Card
              key={period.id}
              className={`p-3 bg-zinc-900/50 border-2 ${colors[idx] || 'border-zinc-700'}`}
            >
              <div className="flex items-start gap-3">
                <div className="flex-1 space-y-3">
                  {/* Period Label */}
                  <div>
                    <label className="text-[10px] text-zinc-500 uppercase tracking-wide mb-1 block">
                      Period Name
                    </label>
                    <Input
                      type="text"
                      value={period.label}
                      onChange={(e) => onUpdateLabel(period.id, e.target.value)}
                      placeholder={`Period ${idx + 1}`}
                      className="bg-zinc-800 border-zinc-700 text-sm h-8"
                    />
                  </div>

                  {/* Date Range */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-zinc-500 uppercase tracking-wide mb-1 block">
                        Start Date
                      </label>
                      <div className="relative">
                        <Input
                          type="date"
                          value={period.startDate}
                          onChange={(e) => onUpdateStartDate(period.id, e.target.value)}
                          className="bg-zinc-800 border-zinc-700 text-sm h-8"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] text-zinc-500 uppercase tracking-wide mb-1 block">
                        End Date
                      </label>
                      <div className="relative">
                        <Input
                          type="date"
                          value={period.endDate}
                          onChange={(e) => onUpdateEndDate(period.id, e.target.value)}
                          className="bg-zinc-800 border-zinc-700 text-sm h-8"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Remove Button */}
                <button
                  onClick={() => onRemove(period.id)}
                  className="w-6 h-6 rounded-full bg-zinc-800 hover:bg-red-500/20 flex items-center justify-center transition-colors flex-shrink-0"
                >
                  <X className="w-3 h-3 text-zinc-400 hover:text-red-400" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Add Period Button */}
      {periods.length < maxPeriods && (
        <Button
          onClick={onAdd}
          variant="outline"
          className="w-full border-2 border-dashed border-zinc-700 hover:border-purple-500 hover:bg-purple-500/10 transition-colors"
        >
          <Plus className="w-4 h-4 mr-2" />
          Add Period {periods.length > 0 && `(${maxPeriods - periods.length} remaining)`}
        </Button>
      )}
    </div>
  );
}
