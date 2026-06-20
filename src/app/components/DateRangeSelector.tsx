import { Calendar } from 'lucide-react';
import { DateInputField } from './DateRangeFields';
import { Card } from './ui/card';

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
        <DateInputField
          label="Start Date"
          value={startDate}
          onChange={onStartDateChange}
          className="w-full min-w-0 max-w-full"
          inputClassName="border-zinc-700 bg-zinc-800 text-white"
        />
        <DateInputField
          label="End Date"
          value={endDate}
          onChange={onEndDateChange}
          className="w-full min-w-0 max-w-full"
          inputClassName="border-zinc-700 bg-zinc-800 text-white"
        />
      </div>
    </Card>
  );
}
