import { LucideIcon } from 'lucide-react';
import { Card } from './ui/card';
import { cn } from './ui/utils';
import type { IconSemantic } from '../design/iconSemantics';
import { getIconSemanticClass } from '../design/iconSemantics';

interface WorkoutValue {
  label: string;
  value: string;
  color: string; // text-blue-400, text-purple-400, etc.
}

interface ComparisonMetricCardProps {
  icon: LucideIcon;
  label: string;
  iconSemantic?: IconSemantic;
  workoutValues: WorkoutValue[];
}

export function ComparisonMetricCard({
  icon: Icon,
  label,
  iconSemantic = 'action',
  workoutValues,
}: ComparisonMetricCardProps) {
  return (
    <Card className="p-4 bg-zinc-900/50 border-zinc-800">
      <div className="flex items-center gap-2 mb-2">
        <Icon className={cn('w-4 h-4', getIconSemanticClass(iconSemantic))} />
        <span className="text-xs text-zinc-400">{label}</span>
      </div>
      <div className="space-y-2">
        {workoutValues.map((workout, idx) => (
          <div key={idx}>
            <div className={`text-xs font-medium ${workout.color}`}>{workout.label}</div>
            <div className="text-xl font-semibold text-white">{workout.value}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}
