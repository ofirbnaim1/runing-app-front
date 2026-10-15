import { ArrowDown, ArrowUp, LucideIcon } from 'lucide-react';
import { ltr } from '../i18n/i18n.ts';
import { cn } from './ui/utils';
import type { IconSemantic } from '../design/iconSemantics';
import { getIconSemanticClass } from '../design/iconSemantics';
import { getChangeMeaning, getStatusTone } from '../utils/statusTone';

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
  const hasChange = change !== undefined && Number.isFinite(change);
  const direction = !hasChange || change === 0 ? 'flat' : change > 0 ? 'up' : 'down';
  // Colour by meaning plus an arrow and a sign, so the direction never depends on colour.
  const tone = getStatusTone(getChangeMeaning(direction, { decreaseIsBad: true }));

  return (
    <div className={cn('g-tile', compact ? 'p-3' : 'p-4')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-2">
            <Icon aria-hidden="true" className={cn('h-4 w-4 shrink-0', getIconSemanticClass(iconSemantic))} />
            <span className="g-small g-muted truncate">{label}</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className={cn('g-num text-g-text', compact ? 'text-xl' : 'text-2xl')}>{value}</span>
            {unit && <span className="g-unit">{unit}</span>}
          </div>
        </div>
        {hasChange && (
          <span className={cn('g-badge', tone.badgeClass, 'g-badge-plain gap-1')}>
            {direction === 'up' ? <ArrowUp aria-hidden="true" className="h-3 w-3" /> : direction === 'down' ? <ArrowDown aria-hidden="true" className="h-3 w-3" /> : null}
            {ltr(`${change > 0 ? '+' : change < 0 ? '−' : ''}${Math.abs(change).toFixed(1)}%`)}
          </span>
        )}
      </div>
    </div>
  );
}
