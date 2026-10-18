// S10-03: marked body regions as small text chips ("Left knee · Moderate"). Used where there is no
// room for the drawing (day cards, lists) and under the read-only map.
import type { AthletePainPointDto } from '../../api/contracts';
import { describePainPoint } from '../../utils/bodyMap.ts';
import { ToneBadge } from '../glass/StatusBadge';
import { cn } from '../ui/utils';

export function PainPointChips({ points, className }: { points: readonly AthletePainPointDto[] | null | undefined; className?: string }) {
  if (!points?.length) return null;
  return (
    <span className={cn('inline-flex min-w-0 flex-wrap items-center gap-1.5', className)} data-testid="pain-point-chips-readonly">
      {points.map((point) => (
        <ToneBadge key={point.region} tone="bad" plain>{describePainPoint(point)}</ToneBadge>
      ))}
    </span>
  );
}
