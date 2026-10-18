import { t } from '../../i18n/i18n.ts';
import { cn } from '../ui/utils';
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
    <span className={cn('g-num whitespace-nowrap t-small font-semibold', tone, className)} dir="ltr">
      {delta.display}
      {delta.tone === 'better' ? <span className="sr-only"> {t('better than the reference')}</span> : null}
      {delta.tone === 'worse' ? <span className="sr-only"> {t('worse than the reference')}</span> : null}
    </span>
  );
}

function ReferenceMark() {
  return (
    <span className="inline-flex items-center gap-1.5 t-caption font-semibold text-g-text-2">
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-g-muted" />
      {t('Reference')}
    </span>
  );
}

/**
 * The short reference table, one layout for every width (a phone shows the same four rows): the
 * metric, one column per run (the reference marked, the others with a "set as reference" action) and
 * one "difference" column per run except the reference. Reads right to left; values keep their own
 * left-to-right order inside a cell. With many runs the table scrolls inside its own container.
 */
export function CompareReferenceTable({ rows, series, referenceId, onSetReference }: CompareReferenceTableProps) {
  const others = series.filter((entry) => entry.activityId !== referenceId);
  const reference = series.find((entry) => entry.activityId === referenceId) ?? null;
  // The reference column first, then the other runs: the eye starts from the thing being compared against.
  const ordered = [...(reference ? [reference] : []), ...others];
  // Two runs: a separate "difference" column. More runs: the difference sits under each value, so the table stays narrow.
  const inline = others.length > 1;

  return (
    <div className="g-table-scroll" role="region" aria-label={t('The reference run and its difference from the other runs')} tabIndex={0}>
      <table className="g-table w-full [&_td]:px-2 [&_th]:px-2 sm:[&_td]:px-3 sm:[&_th]:px-3" data-testid="compare-reference-table">
        <thead>
          <tr>
            <th scope="col">{t('Metric')}</th>
            {ordered.map((entry) => (
              <th scope="col" key={entry.activityId} aria-current={entry.activityId === referenceId ? 'true' : undefined}>
                <span className="flex min-w-0 flex-col items-start gap-1">
                  <span className="inline-flex items-center gap-2 text-g-text">
                    <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: entry.color }} />
                    <span className="g-num">{entry.label}</span>
                  </span>
                  {entry.activityId === referenceId ? (
                    <ReferenceMark />
                  ) : (
                    <button
                      type="button"
                      className="-my-2 inline-flex min-h-11 cursor-pointer items-center rounded-md border-0 bg-transparent p-0 t-caption font-medium normal-case tracking-normal text-g-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-g-accent"
                      onClick={() => onSetReference(entry.activityId)}
                    >
                      {t('Set as reference')}
                    </button>
                  )}
                </span>
              </th>
            ))}
            {inline ? null : others.map((entry) => (
              <th scope="col" key={`${entry.activityId}-delta`}>{t('Difference')}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td className="font-medium text-g-text-2">
                <span className="block">{row.label}</span>
                {row.unit ? <span className="block t-caption font-normal text-g-muted" dir="auto">{row.unit}</span> : null}
              </td>
              {ordered.map((entry) => {
                const cell = row.cells.find((c) => c.activityId === entry.activityId);
                return (
                  <td key={entry.activityId} className={cn(entry.activityId === referenceId && 'bg-white/[0.03]')}>
                    <span className="flex flex-col items-start gap-0.5">
                      <span className="g-num whitespace-nowrap text-g-text" dir="ltr">{cell?.short ?? '—'}</span>
                      {inline && cell?.delta ? <DeltaText delta={cell.delta} className="t-caption" /> : null}
                    </span>
                  </td>
                );
              })}
              {inline ? null : others.map((entry) => {
                const cell = row.cells.find((c) => c.activityId === entry.activityId);
                return (
                  <td key={`${entry.activityId}-delta`}>
                    {cell?.delta ? <DeltaText delta={cell.delta} /> : <span className="g-muted">—</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
