import { CheckCheck } from 'lucide-react';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';

export type ReviewedMarkProps = {
  className?: string;
};

/**
 * The coach reviewed this workout: a small round check and the word "Reviewed" (נבדק), next to the status chip.
 * One look everywhere the athlete sees a workout; never a second status chip.
 */
export function ReviewedMark({ className }: ReviewedMarkProps) {
  return (
    <span className={cn('g-small inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-medium text-actual', className)} data-testid="reviewed-mark">
      <span aria-hidden="true" className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--g-actual)_16%,transparent)]">
        <CheckCheck className="h-3 w-3" />
      </span>
      {t('Reviewed')}
    </span>
  );
}
