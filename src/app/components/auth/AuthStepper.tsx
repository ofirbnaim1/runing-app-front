import { Check } from 'lucide-react';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import { resolveStepState, stepProgressPercent } from './auth-steps.ts';

/**
 * "Step N of M" header for the guided screens: labelled step pills (in reading order, so right to left
 * in Hebrew) and a thin progress bar. `current` is 1-based. Labels are already translated.
 * `numbered={false}` drops the numbers and the "N of M" line, for labels that already name the step ("שלב א׳").
 */
export function AuthStepper({ steps, current, title, className, numbered = true }: { steps: readonly string[]; current: number; title?: string; className?: string; numbered?: boolean }) {
  const percent = stepProgressPercent(current, steps.length);
  return (
    <div className={cn('flex min-w-0 flex-col gap-3', className)} data-testid="auth-stepper">
      {numbered || title ? (
        <div className="flex min-w-0 items-baseline justify-between gap-3">
          {title ? <span className="g-h3 m-0 min-w-0">{title}</span> : <span />}
          {numbered ? <span className="g-small g-muted shrink-0 g-num">{t('{current} of {total}', { current, total: steps.length })}</span> : null}
        </div>
      ) : null}
      <ol className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label={t('Steps')}>
        {steps.map((label, index) => {
          const state = resolveStepState(index, current);
          return (
            <li
              key={label}
              aria-current={state === 'current' ? 'step' : undefined}
              data-step-state={state}
              className={cn('g-badge', state === 'current' ? 'g-badge-brand' : 'g-badge-neutral g-badge-plain', state === 'upcoming' && 'opacity-70')}
            >
              {state === 'done' ? <Check className="h-3 w-3" aria-hidden="true" /> : numbered ? <span className="g-num">{index + 1}</span> : null}
              {label}
            </li>
          );
        })}
      </ol>
      <div className="g-progress" role="progressbar" aria-label={t('Progress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span className="transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
