import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { ExecutionStatus } from '../../api/execution-status';
import { ReviewedMark, StatusChip, getWorkoutRowName, shouldShowRowChip } from '../glass';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import { EMPTY_METRIC } from '../../utils/formatters';
import type { WorkoutSort, WorkoutSortKey } from '../../utils/workoutKinds.ts';
import { AVG_PACE_LABEL } from '../../utils/paceMetrics';

export type WorkoutTableRow = {
  id: string;
  activityId: string | null;
  name: string;
  status: ExecutionStatus;
  dayLabel: string;
  distanceText: string;
  durationText: string;
  paceText: string;
  hrText: string;
  canOpen: boolean;
  canCompare: boolean;
  /** The coach marked it reviewed. */
  reviewed?: boolean;
};

type WorkoutsTableProps = {
  rows: readonly WorkoutTableRow[];
  sort: WorkoutSort;
  onSort: (key: WorkoutSortKey) => void;
  selectMode: boolean;
  selectedIds: readonly string[];
  maxSelection: number;
  onOpen: (row: WorkoutTableRow) => void;
  onToggle: (row: WorkoutTableRow) => void;
};

const COLUMNS: ReadonlyArray<{ key: WorkoutSortKey; label: string; numeric?: boolean }> = [
  { key: 'date', label: 'Date' },
  { key: 'name', label: 'Workout' },
  { key: 'distance', label: 'Distance', numeric: true },
  { key: 'duration', label: 'Duration', numeric: true },
  { key: 'pace', label: AVG_PACE_LABEL, numeric: true },
  { key: 'hr', label: 'Heart rate', numeric: true },
  { key: 'status', label: 'Status' },
];

/** Desktop view of the workouts: column headers sort, a checkbox for Compare shows on hover or focus. */
export function WorkoutsTable({ rows, sort, onSort, selectMode, selectedIds, maxSelection, onOpen, onToggle }: WorkoutsTableProps) {
  return (
    <div className="g-table-scroll">
      <table className="g-table w-full" data-testid="workouts-table">
        <caption className="sr-only">{t('Workout table')}</caption>
        <thead>
          <tr>
            <th scope="col" className="w-12"><span className="sr-only">{t('Select for compare')}</span></th>
            {COLUMNS.map((column) => {
              const active = sort.key === column.key;
              const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
              return (
                <th key={column.key} scope="col" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className="!normal-case !tracking-normal">
                  <button
                    type="button"
                    onClick={() => onSort(column.key)}
                    className={cn('inline-flex min-h-9 items-center gap-1.5 bg-transparent p-0 font-[inherit] text-[length:inherit] text-start', active ? 'text-[var(--g-text)]' : 'text-inherit hover:text-[var(--g-text)]')}
                  >
                    {t(column.label)}
                    <Icon className={cn('h-3.5 w-3.5 shrink-0', !active && 'opacity-50')} aria-hidden="true" />
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const selected = Boolean(row.activityId) && selectedIds.includes(row.activityId!);
            const showChip = shouldShowRowChip(row.name, row.status);
            return (
              <tr
                key={row.id}
                data-status={row.status}
                data-selected={selected ? 'true' : undefined}
                onClick={() => (selectMode && row.canCompare ? onToggle(row) : row.canOpen ? onOpen(row) : undefined)}
                className={cn('group transition-colors hover:bg-white/[0.05]', (row.canOpen || selectMode) && 'cursor-pointer', selected && 'bg-[var(--g-accent)]/10')}
              >
                <td className="w-12">
                  {row.canCompare && row.activityId ? (
                    <input
                      type="checkbox"
                      className={cn('h-[18px] w-[18px] cursor-pointer accent-[var(--g-accent)] transition-opacity focus-visible:opacity-100 group-hover:opacity-100', selectMode || selected ? 'opacity-100' : 'opacity-0')}
                      checked={selected}
                      disabled={!selected && selectedIds.length >= maxSelection}
                      aria-label={selected ? t('Selected for compare') : t('Select for compare')}
                      onClick={(event) => event.stopPropagation()}
                      onChange={() => onToggle(row)}
                    />
                  ) : null}
                </td>
                <td className="g-num whitespace-nowrap text-[var(--g-muted)]">{row.dayLabel}</td>
                <td className="min-w-0 max-w-[28rem]">
                  <button
                    type="button"
                    disabled={!row.canOpen}
                    onClick={(event) => { event.stopPropagation(); onOpen(row); }}
                    className="bg-transparent p-0 font-semibold text-[var(--g-text)] text-start [overflow-wrap:anywhere]"
                    aria-label={t('Open {title}', { title: getWorkoutRowName(row.name, row.status) })}
                  >
                    {getWorkoutRowName(row.name, row.status)}
                  </button>
                </td>
                <td className="g-num whitespace-nowrap">{row.distanceText || EMPTY_METRIC}</td>
                <td className="g-num whitespace-nowrap">{row.durationText || EMPTY_METRIC}</td>
                <td className="g-num whitespace-nowrap" style={{ unicodeBidi: 'isolate' }}>{row.paceText || EMPTY_METRIC}</td>
                <td className="g-num whitespace-nowrap">{row.hrText || EMPTY_METRIC}</td>
                <td className="whitespace-nowrap">
                  <span className="inline-flex items-center gap-2">
                    {showChip ? <StatusChip status={row.status} /> : <span className="g-muted">{EMPTY_METRIC}</span>}
                    {row.reviewed ? <ReviewedMark /> : null}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
