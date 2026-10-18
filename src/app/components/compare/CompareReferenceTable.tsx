import { t } from '../../i18n/i18n.ts';
import { cn } from '../ui/utils';
import { AppSelect } from '../ui/app-select';
import { ToneBadge } from '../glass';
import type { CompareDelta, ReferenceMetricRow } from '../../utils/workoutComparisonSummary';
import type { CompareSeries } from './CompareLineChart';

type CompareReferenceTableProps = {
  rows: ReferenceMetricRow[];
  series: CompareSeries[];
  referenceId: string | null;
  onSetReference: (activityId: string) => void;
};

/** A difference from the reference: green when better, coral when worse, muted when equal or not judged. */
export function DeltaText({ delta, className }: { delta: CompareDelta | null; className?: string }) {
  if (!delta) return null;
  const tone = delta.tone === 'better' ? 'g-pos' : delta.tone === 'worse' ? 'g-neg' : 'text-g-muted';
  return (
    <span className={cn('g-num whitespace-nowrap text-[12.5px] font-semibold', tone, className)} dir="ltr">
      {delta.display}
      {delta.tone === 'better' ? <span className="sr-only"> {t('better than the reference')}</span> : null}
      {delta.tone === 'worse' ? <span className="sr-only"> {t('worse than the reference')}</span> : null}
    </span>
  );
}

function ReferenceMark() {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-g-text-2">
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-g-muted" />
      {t('Reference')}
    </span>
  );
}

/**
 * The metrics of every run next to its difference from the reference run. Desktop: a table with the
 * reference column marked and a "set as reference" action in the other headers. Mobile: one card per
 * metric, with a dropdown to pick the reference.
 */
export function CompareReferenceTable({ rows, series, referenceId, onSetReference }: CompareReferenceTableProps) {
  const referenceOptions = series.map((entry) => ({ value: entry.activityId, label: entry.label }));

  return (
    <>
      <div className="flex min-w-0 flex-col gap-1.5 lg:hidden">
        <span className="text-[12.5px] text-g-muted">{t('Reference run')}</span>
        <AppSelect
          value={referenceId ?? ''}
          onChange={onSetReference}
          options={referenceOptions}
          aria-label={t('Reference run')}
          data-testid="compare-reference-select"
        />
      </div>

      <div className="g-table-scroll hidden lg:block">
        <table className="g-table" data-testid="compare-reference-table">
          <thead>
            <tr>
              <th scope="col">{t('Metric')}</th>
              {series.map((entry) => (
                <th scope="col" key={entry.activityId} aria-current={entry.activityId === referenceId ? 'true' : undefined}>
                  <span className="flex min-w-0 flex-col items-start gap-1">
                    <span className="inline-flex items-center gap-2 text-g-text">
                      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: entry.color }} />
                      {entry.label}
                    </span>
                    {entry.activityId === referenceId ? (
                      <ReferenceMark />
                    ) : (
                      <button
                        type="button"
                        className="cursor-pointer rounded-md border-0 bg-transparent p-0 text-[12px] font-medium text-g-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-g-accent"
                        onClick={() => onSetReference(entry.activityId)}
                      >
                        {t('Set as reference')}
                      </button>
                    )}
                  </span>
                </th>
              ))}
              <th scope="col">{t('Best')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <td className="text-g-text">{row.label}</td>
                {row.cells.map((cell) => (
                  <td key={cell.activityId} className={cn(cell.activityId === referenceId && 'bg-white/[0.03]')}>
                    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className={cn('g-num whitespace-nowrap', row.best?.activityId === cell.activityId ? 'font-semibold text-g-text' : 'text-g-text')}>{cell.display}</span>
                      <DeltaText delta={cell.delta} />
                    </span>
                  </td>
                ))}
                <td>{row.best ? <ToneBadge tone="good">{row.best.label}</ToneBadge> : <span className="g-muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-3 lg:hidden">
        {rows.map((row) => (
          <div key={row.key} className="g-tile flex min-w-0 flex-col gap-2.5 p-3.5">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <h3 className="g-h3 m-0">{row.label}</h3>
              {row.best ? <ToneBadge tone="good">{t('Best {label}', { label: row.best.label })}</ToneBadge> : null}
            </div>
            <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3">
              {row.cells.map((cell, index) => (
                <div
                  key={cell.activityId}
                  className={cn(
                    'flex min-w-0 flex-col gap-1 rounded-g-sm border px-2.5 py-2',
                    cell.activityId === referenceId ? 'border-white/25 bg-white/[0.06]' : 'border-g-hair bg-white/[0.02]',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-1.5 text-xs text-g-muted">
                    <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: series[index]?.color }} />
                    <span className="truncate">{series[index]?.label}</span>
                  </span>
                  <span className="g-num truncate text-[15px] text-g-text">{cell.display}</span>
                  {cell.activityId === referenceId ? <ReferenceMark /> : <DeltaText delta={cell.delta} className="text-[13px]" />}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
