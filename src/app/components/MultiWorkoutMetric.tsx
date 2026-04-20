import { LucideIcon } from 'lucide-react';
import { Card } from './ui/card';
import { cn } from './ui/utils';
import type { IconSemantic } from '../design/iconSemantics';
import { getIconSemanticClass } from '../design/iconSemantics';

interface MetricValue {
  value: string;
  unit?: string;
  color: string;
}

interface MultiWorkoutMetricProps {
  icon: LucideIcon;
  label: string;
  iconSemantic?: IconSemantic;
  values: MetricValue[];
  workoutNames: string[];
}

export function MultiWorkoutMetric({ icon: Icon, label, iconSemantic = 'action', values, workoutNames }: MultiWorkoutMetricProps) {
  return (
    <Card className="p-4 bg-zinc-900/50 border-zinc-800">
      <div className="flex items-center gap-2 mb-3">
        <Icon className={cn('w-4 h-4', getIconSemanticClass(iconSemantic))} />
        <span className="text-xs text-zinc-400">{label}</span>
      </div>
      
      <div className="space-y-2">
        {values.map((metric, idx) => (
          <div key={idx} className="flex items-baseline justify-between">
            <div className={`flex items-baseline gap-1 flex-1 ${metric.color}`}>
              <span className="text-lg font-semibold">{metric.value}</span>
              {metric.unit && <span className="text-xs opacity-70">{metric.unit}</span>}
            </div>
            <div className="text-xs text-zinc-500 ml-2 truncate max-w-[120px]">
              {workoutNames[idx]}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
