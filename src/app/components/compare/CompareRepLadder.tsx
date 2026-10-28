import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import { formatPaceClock } from '../../utils/formatters';
import { describeDelta, type RepRow } from '../../utils/compareReps';
import type { CompareColorStyle } from '../../utils/compareColors';
import { deltaToneClass } from './CompareVerdictCard';

type LadderRun = { activityId: string; date: string };

type CompareRepLadderProps = {
  rows: ReadonlyArray<RepRow>;
  /** Newest first; the first run is the one whose value and gap are written at the row end. */
  runs: ReadonlyArray<LadderRun>;
  referenceId: string | null;
  referenceDate: string;
  colorFor: (activityId: string) => CompareColorStyle;
  includeEasy: boolean;
  onIncludeEasyChange: (value: boolean) => void;
};

/**
 * The rep ladder: one row per rep, one dot per run on a shared pace axis (slower at the right, faster at the left),
 * so the eye reads each rep across the runs. The reference dot has a ring.
 */
export function CompareRepLadder({ rows, runs, referenceId, referenceDate, colorFor, includeEasy, onIncludeEasyChange }: CompareRepLadderProps) {
  const latest = runs[0];
  const paces = rows.flatMap((row) => runs.map((run) => row.values[run.activityId]?.paceSeconds ?? null)).filter((value): value is number => value != null);
  if (!latest || paces.length === 0) {
    return <p className="g-small g-muted m-0">{t('No comparison data is available for this selection yet.')}</p>;
  }
  const lo = Math.min(...paces) - 3;
  const hi = Math.max(...paces) + 3;
  // Distance from the right edge: the slowest pace sits at the right, the fastest at the left.
  const fromRight = (pace: number) => ((hi - pace) / (hi - lo)) * 100;

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="compare-rep-ladder">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h3 className="g-label m-0">
          {referenceDate ? t('Pace per rep · vs {date}', { date: referenceDate }) : t('Pace per rep')}
        </h3>
        <button
          type="button"
          className="g-chip g-chip-sm"
          aria-pressed={includeEasy}
          onClick={() => onIncludeEasyChange(!includeEasy)}
        >
          {t('Warm-up and recoveries too')}
        </button>
      </div>

      <ul className="m-0 flex min-w-0 list-none flex-col p-0" role="list">
        {rows.map((row) => {
          const present = runs
            .map((run) => ({ run, pace: row.values[run.activityId]?.paceSeconds ?? null }))
            .filter((entry): entry is { run: LadderRun; pace: number } => entry.pace != null);
          if (present.length === 0) return null;
          const positions = present.map((entry) => fromRight(entry.pace));
          const latestPace = row.values[latest.activityId]?.paceSeconds ?? null;
          const referencePace = referenceId ? row.values[referenceId]?.paceSeconds ?? null : null;
          const delta = latestPace != null && referencePace != null && latest.activityId !== referenceId
            ? describeDelta(latestPace - referencePace, 'pace')
            : null;
          const easy = row.role !== 'work' && row.role !== 'lap';
          return (
            <li
              key={row.key}
              className={cn('grid min-w-0 grid-cols-[4.75rem_minmax(0,1fr)_4.5rem] items-center gap-3 border-b border-white/5 py-2.5 last:border-b-0', easy && 'opacity-60')}
            >
              <span className="flex min-w-0 flex-col">
                <span className="t-small truncate font-semibold text-g-text">{row.label}</span>
                {row.sub ? <span className="t-caption truncate text-g-muted">{row.sub}</span> : null}
              </span>
              <span className="relative h-6 min-w-0" aria-hidden="true">
                <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/10" />
                <span
                  className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-white/25"
                  style={{ right: `${Math.min(...positions)}%`, width: `${Math.max(...positions) - Math.min(...positions)}%` }}
                />
                {present.map(({ run, pace }) => (
                  <span
                    key={run.activityId}
                    title={`${run.date}: ${formatPaceClock(pace)}`}
                    className={cn(
                      'absolute top-1/2 h-3 w-3 -translate-y-1/2 translate-x-1/2 rounded-full border-2 border-[var(--g-bg)]',
                      run.activityId === referenceId && 'h-3.5 w-3.5 ring-2 ring-white/70',
                    )}
                    style={{ right: `${fromRight(pace)}%`, background: colorFor(run.activityId).color }}
                  />
                ))}
              </span>
              <span className="flex min-w-0 flex-col items-end text-end">
                <span className="t-small font-bold tabular-nums text-g-text">{latestPace != null ? formatPaceClock(latestPace) : '—'}</span>
                {delta ? <span className={cn('t-caption font-semibold', deltaToneClass(delta.tone))}>{delta.text}</span> : null}
              </span>
              <span className="sr-only">
                {present.map(({ run, pace }) => `${run.date}: ${formatPaceClock(pace)}`).join(', ')}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="grid grid-cols-[4.75rem_minmax(0,1fr)_4.5rem] gap-3 t-caption text-g-muted" aria-hidden="true">
        <span />
        <span className="flex justify-between">
          <span>{t('slower')}</span>
          <span>{t('faster')}</span>
        </span>
        <span />
      </div>
    </div>
  );
}
