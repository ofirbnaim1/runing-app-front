import { useState } from 'react';
import { ltr, t, tk } from '../../i18n/i18n.ts';
import { EMPTY_METRIC, formatDuration, formatPace, formatPaceRange, formatPlannedDistance } from '../../utils/formatters';
import { cn } from '../ui/utils';
import { focusPartRows, MAX_FOCUS_COLUMNS, type FocusSummary, type PartRow, type Range } from './library-focus';
import { FitOneLine } from '../brand/FitOneLine';

// The per-athlete breakdown of a Library workout: warm-up / main part / cool-down / total. Up to four athletes
// get a column each; with more, each part shows the range, and "Show each athlete" lists them one by one.

const PART_LABELS: Record<PartRow['part'], string> = {
  warmup: tk('Warm-up'),
  main: tk('Main part'),
  cooldown: tk('Cool-down'),
  total: tk('Total'),
};

const UNIT_SPACE = ' ';

/** "12.4 km", or "11.8–13.1 km" for several athletes. */
export function formatDistanceRange(range: { low: number; high: number } | null): string {
  if (!range) return EMPTY_METRIC;
  const low = Math.round(range.low / 100) / 10;
  const high = Math.round(range.high / 100) / 10;
  if (low === high) return formatPlannedDistance(low);
  return `${ltr(`${low.toFixed(1)}–${high.toFixed(1)}`)}${UNIT_SPACE}${t('km')}`;
}

export function formatFocusPace(range: Range | null): string {
  return range ? formatPaceRange(range.low, range.high) : EMPTY_METRIC;
}

function cellRange(row: PartRow, key: 'meters' | 'seconds' | 'pace'): Range | null {
  const known = row.cells.map((cell) => cell[key]).filter((value): value is number => value != null);
  return known.length > 0 ? { low: Math.min(...known), high: Math.max(...known) } : null;
}

function durationRange(range: Range | null): string {
  if (!range) return EMPTY_METRIC;
  return range.low === range.high ? ltr(formatDuration(range.low)) : ltr(`${formatDuration(range.low)}–${formatDuration(range.high)}`);
}

function Cell({ meters, seconds, pace }: { meters: number | null; seconds: number | null; pace: number | null }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="g-num font-medium text-g-text">{meters != null ? formatPlannedDistance(meters / 1000) : seconds != null ? ltr(formatDuration(seconds)) : EMPTY_METRIC}</span>
      <span className="g-num g-small g-muted">{formatPace(pace)}</span>
    </span>
  );
}

export function LibraryFocusParts({ summary, className }: { summary: FocusSummary; className?: string }) {
  const [showEach, setShowEach] = useState(false);
  const athletes = summary.perAthlete.map(({ athlete }) => athlete);
  if (athletes.length === 0) return null;
  const rows = focusPartRows(summary);
  const columns = athletes.length <= MAX_FOCUS_COLUMNS;

  if (columns) {
    return (
      <table className={cn('w-full table-fixed border-separate border-spacing-0 text-start text-sm', className)} data-testid="library-focus-parts">
        <thead>
          <tr>
            <th scope="col" className="w-20 pb-1 text-start"><span className="sr-only">{t('Part')}</span></th>
            {athletes.map((athlete) => (
              <th key={athlete.athleteId} scope="col" className="pb-1 text-start font-semibold text-g-text" title={athlete.name}><FitOneLine>{athlete.name}</FitOneLine></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.part} className={row.part === 'main' ? 'bg-g-accent/10' : ''}>
              <th scope="row" className={cn('py-1 ps-1 text-start align-top font-normal', row.part === 'total' ? 'border-t border-g-hair-soft' : '')}>
                <span className={cn('g-small', row.part === 'main' ? 'font-semibold text-g-text' : 'g-muted')}>{t(PART_LABELS[row.part])}</span>
              </th>
              {row.cells.map((cell, index) => (
                <td key={athletes[index].athleteId} className={cn('py-1 align-top', row.part === 'total' ? 'border-t border-g-hair-soft' : '')}>
                  <Cell {...cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  return (
    <div className={cn('flex min-w-0 flex-col gap-2', className)} data-testid="library-focus-parts">
      <dl className="m-0 grid grid-cols-[5rem_1fr] gap-x-2 gap-y-1 text-sm">
        {rows.map((row) => (
          <div key={row.part} className="contents">
            <dt className={cn('g-small', row.part === 'main' ? 'font-semibold text-g-text' : 'g-muted')}>{t(PART_LABELS[row.part])}</dt>
            <dd className="m-0 flex min-w-0 flex-wrap items-baseline gap-x-2">
              <span className="g-num font-medium text-g-text">{cellRange(row, 'meters') ? formatDistanceRange(cellRange(row, 'meters')) : durationRange(cellRange(row, 'seconds'))}</span>
              <span className="g-num g-small g-muted">{formatFocusPace(cellRange(row, 'pace'))}</span>
            </dd>
          </div>
        ))}
      </dl>
      <button type="button" className="g-btn g-btn-sm self-start" aria-expanded={showEach} onClick={() => setShowEach((open) => !open)} data-testid="library-focus-show-each">
        {showEach ? t('Hide athletes') : t('Show each athlete')}
      </button>
      {showEach ? (
        <ul className="m-0 flex max-h-56 list-none flex-col gap-1 overflow-y-auto p-0">
          {summary.perAthlete.map(({ athlete, estimate }) => (
            <li key={athlete.athleteId} className="flex min-w-0 items-baseline gap-2 text-sm">
              <FitOneLine className="flex-1 text-g-text" title={athlete.name}>{athlete.name}</FitOneLine>
              <span className="g-num">{estimate.status === 'complete' && estimate.meters != null ? formatPlannedDistance(estimate.meters / 1000) : EMPTY_METRIC}</span>
              <span className="g-num g-small g-muted">{formatPace(estimate.parts.main?.avgPace)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
