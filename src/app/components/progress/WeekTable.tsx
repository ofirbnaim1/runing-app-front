import { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { SortableColumnHeader, useSortableRows, type SortValue } from '../table/sorting';
import { formatDistance, formatDuration, formatWeekRangeCompact } from '../../utils/formatters';
import { getStatusTone } from '../../utils/statusTone';
import { TABLE_PREVIEW_ROWS, type WeekTableRow } from '../../utils/progressWeeks';
import { ltr, t } from '../../i18n/i18n.ts';

type SortKey = 'week' | 'planned' | 'km' | 'time' | 'runs';

function sortValue(row: WeekTableRow, key: SortKey): SortValue {
  switch (key) {
    case 'week': return row.weekStart;
    case 'planned': return row.plannedKm;
    case 'km': return row.km;
    case 'time': return row.seconds;
    default: return row.runs;
  }
}

/** % change vs the week before: signed text plus an arrow, so direction never depends on colour. Less volume stays neutral. */
function Change({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="g-muted" aria-hidden="true">—</span>;
  if (Math.abs(pct) < 0.05) return <span className="g-muted g-num">0.0%</span>;
  const up = pct > 0;
  const tone = up ? getStatusTone('good').textClass : getStatusTone('neutral').textClass;
  const Arrow = up ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 g-num ${tone}`}>
      <Arrow aria-hidden="true" className="h-3 w-3 shrink-0" />
      <bdi dir="ltr">{ltr(`${up ? '+' : '−'}${Math.abs(pct).toFixed(1)}%`)}</bdi>
    </span>
  );
}

const TH = 'px-2 py-2.5 text-start font-medium t-caption text-g-muted sm:px-4';
const TH_BTN = 'inline-flex max-w-full items-center gap-1 text-start transition-colors hover:text-g-text';
const TD = 'px-2 py-2.5 text-start align-top sm:px-4';

/**
 * Week-by-week table: fixed columns, every cell start-aligned with tabular digits so the figures line up
 * on phone and desktop. Six rows, then "Show more".
 */
export function WeekTable({ rows }: { rows: WeekTableRow[] }) {
  const [expanded, setExpanded] = useState(false);
  const { sortedRows, sortState, setSort } = useSortableRows<WeekTableRow, SortKey>({
    rows,
    initialSort: { key: 'week', direction: 'desc' },
    getValue: sortValue,
  });
  const shown = expanded ? sortedRows : sortedRows.slice(0, TABLE_PREVIEW_ROWS);
  const header = (key: SortKey, label: string) => (
    <SortableColumnHeader sortKey={key} sortState={sortState} onSort={setSort} className={TH} buttonClassName={TH_BTN}>{label}</SortableColumnHeader>
  );

  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="week-table">
      <div className="g-table-scroll w-full overflow-x-auto">
        <table className="w-full table-fixed border-collapse text-start" data-weekly-table>
          <colgroup>
            <col className="w-[27%] lg:w-[24%]" />
            <col className="w-[17%] lg:w-[16%]" />
            <col className="w-[22%] lg:w-[22%]" />
            <col className="w-[22%] lg:w-[22%]" />
            <col className="w-[12%] lg:w-[16%]" />
          </colgroup>
          <thead>
            <tr>
              {header('week', t('Week'))}
              {header('planned', t('Planned'))}
              {header('km', t('Distance'))}
              {header('time', t('Duration'))}
              {header('runs', t('Runs'))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.weekStart} className="border-t border-g-hair-soft">
                <td className={`${TD} t-cell font-medium text-g-text`}>
                  <bdi dir="ltr" className="g-num">{formatWeekRangeCompact(row.weekStart, row.weekEnd)}</bdi>
                </td>
                <td className={`${TD} t-cell g-num g-sub`}>{row.plannedKm > 0 ? <bdi dir="ltr">{formatDistance(row.plannedKm)}</bdi> : <span className="g-muted">—</span>}</td>
                <td className={`${TD} t-cell`}>
                  <div className="flex flex-col gap-0.5">
                    <bdi dir="ltr" className="g-num self-start text-g-text">{formatDistance(row.km)}</bdi>
                    <span className="t-caption"><Change pct={row.kmChangePct} /></span>
                  </div>
                </td>
                <td className={`${TD} t-cell`}>
                  <div className="flex flex-col gap-0.5">
                    <bdi dir="ltr" className="g-num self-start text-g-text">{formatDuration(row.seconds)}</bdi>
                    <span className="t-caption"><Change pct={row.secondsChangePct} /></span>
                  </div>
                </td>
                <td className={`${TD} t-cell g-num text-g-text`}>{row.runs}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > TABLE_PREVIEW_ROWS ? (
        <div className="flex items-center justify-between gap-3 border-t border-g-hair-soft pt-2">
          <span className="t-small g-muted">{t('Showing {shown} of {total} weeks', { shown: shown.length, total: rows.length })}</span>
          <button type="button" className="g-btn g-btn-sm min-h-11" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
            {expanded ? t('Show less') : t('Show more')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
