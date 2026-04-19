import { Card } from './ui/card';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';

interface ComparisonCardProps {
  label: string;
  value1: string;
  value2: string;
  unit?: string;
  higherIsBetter?: boolean;
}

export function ComparisonCard({ label, value1, value2, unit, higherIsBetter = true }: ComparisonCardProps) {
  const num1 = parseFloat(value1);
  const num2 = parseFloat(value2);
  const diff = num1 - num2;
  const diffPercent = num2 !== 0 ? ((diff / num2) * 100) : 0;
  
  const isImproved = higherIsBetter ? diff > 0 : diff < 0;
  const isDeclined = higherIsBetter ? diff < 0 : diff > 0;
  
  return (
    <Card className="p-4 bg-zinc-900/50 border-zinc-800">
      <div className="text-xs text-zinc-400 mb-3">{label}</div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <div className="text-xs text-zinc-500 mb-1">Workout 1</div>
          <div className="flex items-baseline gap-1">
            <span className="text-lg font-semibold text-white">{value1}</span>
            {unit && <span className="text-xs text-zinc-400">{unit}</span>}
          </div>
        </div>
        <div>
          <div className="text-xs text-zinc-500 mb-1">Workout 2</div>
          <div className="flex items-baseline gap-1">
            <span className="text-lg font-semibold text-white">{value2}</span>
            {unit && <span className="text-xs text-zinc-400">{unit}</span>}
          </div>
        </div>
      </div>
      {diff !== 0 && (
        <div className={`mt-3 flex items-center gap-1.5 text-xs font-medium ${
          isImproved ? 'text-emerald-400' : isDeclined ? 'text-red-400' : 'text-zinc-400'
        }`}>
          {isImproved && <ArrowUp className="w-3 h-3" />}
          {isDeclined && <ArrowDown className="w-3 h-3" />}
          {!isImproved && !isDeclined && <Minus className="w-3 h-3" />}
          <span>
            {Math.abs(diffPercent).toFixed(1)}% {isImproved ? 'improvement' : isDeclined ? 'decline' : 'change'}
          </span>
        </div>
      )}
    </Card>
  );
}
