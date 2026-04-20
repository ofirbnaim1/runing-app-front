import { LucideIcon } from 'lucide-react';
import { Card } from './ui/card';
import { cn } from './ui/utils';
import type { IconSemantic } from '../design/iconSemantics';
import { getIconSemanticClass } from '../design/iconSemantics';

interface MetricCardProps {
  icon: LucideIcon;
  label: string;
  value: string;
  iconSemantic?: IconSemantic;
  unit?: string;
  change?: number;
  compact?: boolean;
}

export function MetricCard({ icon: Icon, label, value, iconSemantic = 'action', unit, change, compact = false }: MetricCardProps) {
  const hasImprovement = change !== undefined;
  const isPositive = change && change > 0;
  
  return (
    <Card className={`${compact ? 'p-3' : 'p-4'} bg-zinc-900/50 border-zinc-800`}>
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <Icon className={cn('w-4 h-4', getIconSemanticClass(iconSemantic))} />
            <span className="text-xs text-zinc-400">{label}</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className={`${compact ? 'text-xl' : 'text-2xl'} font-semibold text-white`}>
              {value}
            </span>
            {unit && <span className="text-sm text-zinc-400">{unit}</span>}
          </div>
        </div>
        {hasImprovement && (
          <div className={`text-xs font-medium px-2 py-1 rounded ${
            isPositive 
              ? 'bg-emerald-500/10 text-emerald-400' 
              : 'bg-red-500/10 text-red-400'
          }`}>
            {isPositive ? '+' : ''}{change.toFixed(1)}%
          </div>
        )}
      </div>
    </Card>
  );
}
