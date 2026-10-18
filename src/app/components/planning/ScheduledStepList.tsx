import { Repeat } from 'lucide-react';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import type { ResolvedWorkoutStep } from '../../api/planning-contracts';
import { buildScheduledStepRows, type ScheduledStepRow } from './scheduled-step-rows.ts';
import type { StructureSegmentKind } from './workout-structure.ts';

const KIND_BAR: Record<StructureSegmentKind, string> = {
  easy: 'bg-[var(--g-z2)]',
  work: 'bg-partial',
  recovery: 'bg-[rgba(147,164,255,0.45)]',
};

function StepRow({ row }: { row: ScheduledStepRow }) {
  return (
    <li className="flex min-w-0 items-center gap-3 py-2.5" data-step-kind={row.kind} data-repeat={row.repeatCount ?? undefined}>
      <span aria-hidden="true" className={cn('h-9 w-1 shrink-0 rounded-full', KIND_BAR[row.kind])} />
      <div className="min-w-0 flex-1">
        <p className="g-h3 m-0 flex min-w-0 items-center gap-1.5 break-words">
          {row.repeatCount ? <Repeat aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-partial" /> : null}
          {row.repeatCount ? (
            // The count is its own left-to-right run so "5×" never swaps sides inside the Hebrew line.
            <span className="min-w-0 break-words" aria-label={row.title}>
              <bdi className="g-num" dir="ltr">{row.repeatCount}×</bdi> <span>({row.repeatParts})</span>
            </span>
          ) : (
            <span className="min-w-0 break-words">{row.title}</span>
          )}
        </p>
        {row.subtitle ? <p className="g-small g-muted m-0 mt-0.5 break-words">{row.subtitle}</p> : null}
      </div>
      {row.pace ? (
        <div className="shrink-0 text-end">
          <p className="g-num g-h3 m-0" dir="ltr" style={{ unicodeBidi: 'isolate' }}>{row.pace}</p>
          <p className="g-small g-muted m-0">{t('/km')}</p>
        </div>
      ) : null}
    </li>
  );
}

/** The workout as the athlete runs it: identical repetitions are one row, each with its target pace. */
export function ScheduledStepList({ steps, className }: { steps: ReadonlyArray<ResolvedWorkoutStep>; className?: string }) {
  const rows = buildScheduledStepRows(steps);
  return (
    <ol className={cn('m-0 flex min-w-0 list-none flex-col divide-y divide-[var(--g-hair)] p-0', className)} aria-label={t('Workout step instructions')} data-testid="scheduled-step-list">
      {rows.map((row) => <StepRow key={row.key} row={row} />)}
    </ol>
  );
}
