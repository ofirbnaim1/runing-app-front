import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { t } from '../../../i18n/i18n.ts';
import { formatClock, formatPaceClock } from '../../../utils/raceCalculator.ts';
import { Num, RunnerStatusCell, type Runner } from './shared';

export type RunnerRow = {
  runner: Runner;
  seconds: number | null;
  pace: number | null;
  /** Content shown when the row is open. */
  detail: ReactNode;
};

/** One compact table: runner, time, pace, VDOT. A row opens to show its own detail. */
export function RunnerTable({ rows, caption, timeHeader, openAll = false }: { rows: RunnerRow[]; caption: string; timeHeader: string; openAll?: boolean }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <div className="g-table-scroll">
      <table className="g-table w-full">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t('Runner')}</th>
            <th scope="col" className="text-end">{timeHeader}</th>
            <th scope="col" className="text-end">{t('Pace')}</th>
            <th scope="col" className="text-end">VDOT</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ runner, seconds, pace, detail }) => {
            const isOpen = openAll || Boolean(open[runner.id]);
            const ready = seconds != null;
            return [
              <tr key={runner.id} className={isOpen ? 'bg-white/[0.03]' : undefined}>
                <th scope="row" className="py-2 text-start font-medium normal-case tracking-normal text-g-text">
                  {ready && !openAll ? (
                    <button
                      type="button"
                      className="inline-flex min-h-11 w-full min-w-0 items-center gap-2 bg-transparent p-0 text-start text-inherit"
                      aria-expanded={isOpen}
                      onClick={() => setOpen((current) => ({ ...current, [runner.id]: !current[runner.id] }))}
                    >
                      <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-g-muted transition-transform ${isOpen ? '' : 'rtl:rotate-90 ltr:-rotate-90'}`} />
                      <span className="min-w-0 [overflow-wrap:anywhere]">{runner.name}</span>
                    </button>
                  ) : (
                    <span className="min-w-0 [overflow-wrap:anywhere]">{runner.name}</span>
                  )}
                </th>
                {ready ? (
                  <>
                    <td className="text-end"><Num className="t-lead font-semibold">{seconds != null ? formatClock(seconds) : '—'}</Num></td>
                    <td className="text-end"><Num>{pace != null ? formatPaceClock(pace) : '—'}</Num></td>
                    <td className="text-end"><Num>{runner.state.status === 'ready' ? runner.state.vdot.toFixed(1) : '—'}</Num></td>
                  </>
                ) : (
                  <td colSpan={3} className="text-end">{runner.state.status === 'ready' ? <span className="g-small g-muted">{t('Not available for this distance')}</span> : <RunnerStatusCell state={runner.state} />}</td>
                )}
              </tr>,
              isOpen && ready ? (
                <tr key={`${runner.id}-detail`}>
                  <td colSpan={4} className="pb-4 pt-1">{detail}</td>
                </tr>
              ) : null,
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}
