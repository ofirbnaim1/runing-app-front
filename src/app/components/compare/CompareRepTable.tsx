import { useState } from 'react';
import { cn } from '../ui/utils';
import { ltr, t, tk } from '../../i18n/i18n.ts';
import { formatDuration, formatPaceClock } from '../../utils/formatters';
import type { RepCell, RepRow } from '../../utils/compareReps';
import type { CompareColorStyle } from '../../utils/compareColors';

type TableMetric = 'pace' | 'hr' | 'time' | 'distance';

const METRICS: ReadonlyArray<{ value: TableMetric; label: string }> = [
  { value: 'pace', label: tk('Pace') },
  { value: 'hr', label: tk('Heart rate') },
  { value: 'time', label: tk('Time') },
  { value: 'distance', label: tk('Distance') },
];

type TableRun = { activityId: string; date: string };

type CompareRepTableProps = {
  /** The reps (work steps or laps), in order. */
  rows: ReadonlyArray<RepRow>;
  /** Totals rows: the main set (when every run has one) and the whole run. */
  totals: ReadonlyArray<{ key: string; label: string; values: Record<string, RepCell> }>;
  /** Newest first. */
  runs: ReadonlyArray<TableRun>;
  referenceId: string | null;
  referenceDate: string;
  colorFor: (activityId: string) => CompareColorStyle;
};

function valueOf(cell: RepCell | undefined, metric: TableMetric) {
  if (!cell) return null;
  if (metric === 'pace') return cell.paceSeconds;
  if (metric === 'hr') return cell.hr;
  if (metric === 'time') return cell.timeSeconds;
  return cell.distanceKm;
}

function show(value: number, metric: TableMetric) {
  if (metric === 'pace') return formatPaceClock(value);
  if (metric === 'time') return ltr(formatDuration(Math.round(value)));
  if (metric === 'distance') return ltr(value.toFixed(2));
  return ltr(String(Math.round(value)));
}

/** "+6s" / "−3": the gap from the reference, lower is better; distance has no gap (it is the plan, not a result). */
function gapOf(value: number, reference: number, metric: TableMetric) {
  if (metric === 'distance') return null;
  const diff = value - reference;
  if (Math.abs(diff) < 0.5) return null;
  const amount = Math.round(Math.abs(diff));
  return { good: diff < 0, text: ltr(`${diff > 0 ? '+' : '−'}${amount}${metric === 'hr' ? '' : 's'}`) };
}

/** Compact table: one metric at a time (chips), reps then the main set and the whole run, newest run first. */
export function CompareRepTable({ rows, totals, runs, referenceId, referenceDate, colorFor }: CompareRepTableProps) {
  const [metric, setMetric] = useState<TableMetric>('pace');

  const renderRow = (key: string, label: string, values: Record<string, RepCell>, total: boolean) => {
    const referenceValue = referenceId ? valueOf(values[referenceId], metric) : null;
    return (
      <tr key={key} className={cn('border-b border-white/5 last:border-b-0', total && 'bg-white/[0.03] font-semibold')}>
        <th scope="row" className="sticky start-0 z-[1] whitespace-nowrap bg-[var(--g-surface-popover)] py-2.5 pe-3 text-start t-small font-semibold text-g-text-2">
          {label}
        </th>
        {runs.map((run) => {
          const value = valueOf(values[run.activityId], metric);
          const gap = value != null && referenceValue != null && run.activityId !== referenceId ? gapOf(value, referenceValue, metric) : null;
          return (
            <td key={run.activityId} className="whitespace-nowrap px-2 py-2.5 text-center tabular-nums t-small text-g-text">
              {value != null ? show(value, metric) : '—'}
              {gap ? <span className={cn('ms-1.5 t-caption font-semibold', gap.good ? 'g-pos' : 'text-[var(--g-warning)]')}>{gap.text}</span> : null}
            </td>
          );
        })}
      </tr>
    );
  };

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="compare-rep-table">
      <h3 className="g-label m-0">{referenceDate ? t('Table · vs {date}', { date: referenceDate }) : t('Table')}</h3>
      <div className="g-chips" role="radiogroup" aria-label={t('Table metric')}>
        {METRICS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={metric === option.value}
            className="g-chip g-chip-sm"
            onClick={() => setMetric(option.value)}
          >
            {t(option.label)}
          </button>
        ))}
      </div>
      <div className="min-w-0 overflow-x-auto">
        <table className="w-full min-w-max border-collapse">
          <thead>
            <tr className="border-b border-white/10">
              <th scope="col" className="sticky start-0 z-[1] bg-[var(--g-surface-popover)]"><span className="sr-only">{t('Part')}</span></th>
              {runs.map((run) => (
                <th key={run.activityId} scope="col" className="whitespace-nowrap px-2 pb-2 text-center t-caption font-semibold text-g-text-2">
                  <span aria-hidden="true" className="me-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: colorFor(run.activityId).color }} />
                  {run.date}
                  {run.activityId === referenceId ? <span className="ms-1 text-g-accent">★</span> : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => renderRow(row.key, row.label, row.values, false))}
            {totals.map((row) => renderRow(row.key, row.label, row.values, true))}
          </tbody>
        </table>
      </div>
      {referenceId ? <p className="t-caption m-0 text-g-muted" data-testid="compare-rep-table-legend"><span className="text-g-accent" aria-hidden="true">★</span> {t('Reference')}</p> : null}
    </div>
  );
}
