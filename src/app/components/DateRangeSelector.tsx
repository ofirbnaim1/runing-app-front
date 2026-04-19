import { Calendar } from 'lucide-react';
import { Card } from './ui/card';
import { Input } from './ui/input';

interface DateRangeSelectorProps {
  label: string;
  startDate: string;
  endDate: string;
  onStartDateChange: (date: string) => void;
  onEndDateChange: (date: string) => void;
  color: string;
}

export function DateRangeSelector({
  label,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  color
}: DateRangeSelectorProps) {
  return (
    <Card className={`p-4 bg-zinc-900/50 border-2 ${color}`}>
      <div className="flex items-center gap-2 mb-3">
        <Calendar className="w-4 h-4 text-zinc-400" />
        <span className="text-sm font-medium text-white">{label}</span>
      </div>
      
      <div className="space-y-2">
        <div>
          <label className="text-xs text-zinc-400 block mb-1">Start Date</label>
          <Input
            type="date"
            value={startDate}
            onChange={(e) => onStartDateChange(e.target.value)}
            className="bg-zinc-800 border-zinc-700 text-white text-sm"
          />
        </div>
        <div>
          <label className="text-xs text-zinc-400 block mb-1">End Date</label>
          <Input
            type="date"
            value={endDate}
            onChange={(e) => onEndDateChange(e.target.value)}
            className="bg-zinc-800 border-zinc-700 text-white text-sm"
          />
        </div>
      </div>
    </Card>
  );
}
