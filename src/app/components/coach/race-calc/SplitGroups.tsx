import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { t } from '../../../i18n/i18n.ts';
import { formatClock, formatKm, formatPaceClock, noteText } from '../../../utils/raceCalculator.ts';
import type { PlanGroup } from '../../../utils/raceGroup';
import { Num } from './shared';

/** Splits in 5 km blocks; a block opens to its single kilometres. A 5K (one block) shows the kilometres directly. */
export function SplitGroups({ groups, caption }: { groups: PlanGroup[]; caption: string }) {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const flat = groups.length === 1;

  const kmRows = (group: PlanGroup, nested: boolean) => group.rows.map((row) => (
    <tr key={`km-${row.endKm}`} className={nested ? 'text-g-text-2' : undefined}>
      <th scope="row" className={`py-[9px] text-start font-normal normal-case tracking-normal ${nested ? 'ps-7' : ''}`}>
        <Num>{formatKm(row.endKm)}</Num>
        {row.notes.length > 0 ? <span className="mt-0.5 block t-caption leading-snug text-g-muted">{row.notes.map((note) => noteText(note)).join(' · ')}</span> : null}
      </th>
      <td className="text-end"><Num>{formatPaceClock(row.paceSecondsPerKm)}</Num></td>
      <td className="text-end"><Num>{formatClock(row.segmentSeconds)}</Num></td>
      <td className="text-end"><Num>{formatClock(row.cumulativeSeconds)}</Num></td>
    </tr>
  ));

  return (
    <div className="g-table-scroll">
      <table className="g-table w-full">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{flat ? t('km') : t('Distance')}</th>
            <th scope="col" className="text-end">{t('Pace')}</th>
            <th scope="col" className="text-end">{t('Split')}</th>
            <th scope="col" className="text-end">{t('Cumulative')}</th>
          </tr>
        </thead>
        <tbody>
          {flat ? kmRows(groups[0], false) : groups.flatMap((group, index) => {
            const isOpen = Boolean(open[index]);
            return [
              <tr key={`g-${index}`} className={isOpen ? 'bg-white/[0.03]' : undefined}>
                <th scope="row" className="py-1 text-start font-medium normal-case tracking-normal text-g-text">
                  <button
                    type="button"
                    className="inline-flex min-h-11 w-full min-w-0 items-center gap-2 bg-transparent p-0 text-start text-inherit"
                    aria-expanded={isOpen}
                    onClick={() => setOpen((current) => ({ ...current, [index]: !current[index] }))}
                  >
                    <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-g-muted transition-transform ${isOpen ? '' : 'rtl:rotate-90 ltr:-rotate-90'}`} />
                    <Num>{formatKm(group.startKm)}–{formatKm(group.endKm)}</Num>
                  </button>
                </th>
                <td className="text-end"><Num>{formatPaceClock(group.paceSecondsPerKm)}</Num></td>
                <td className="text-end"><Num>{formatClock(group.segmentSeconds)}</Num></td>
                <td className="text-end"><Num className="text-g-text">{formatClock(group.cumulativeSeconds)}</Num></td>
              </tr>,
              ...(isOpen ? kmRows(group, true) : []),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}
