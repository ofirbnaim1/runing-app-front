import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

export type SortDirection = 'asc' | 'desc';
export type SortValue = string | number | null | undefined;
export type SortOption<TKey extends string> = { key: TKey; label: string };
export type SortState<TKey extends string> = { key: TKey; direction: SortDirection };

type UseSortableRowsOptions<TRow, TKey extends string> = {
  rows: TRow[];
  initialSort: SortState<TKey>;
  getValue: (row: TRow, key: TKey) => SortValue;
  compareValues?: (left: SortValue, right: SortValue, key: TKey, direction: SortDirection) => number;
  tieBreaker?: (left: TRow, right: TRow) => number;
};

function isMissingSortValue(value: SortValue) {
  return value == null || (typeof value === 'number' && !Number.isFinite(value));
}

export function compareSortValues(left: SortValue, right: SortValue, direction: SortDirection) {
  const leftMissing = isMissingSortValue(left);
  const rightMissing = isMissingSortValue(right);

  if (leftMissing && rightMissing) return 0;
  if (leftMissing) return 1;
  if (rightMissing) return -1;

  if (typeof left === 'number' && typeof right === 'number') {
    return direction === 'asc' ? left - right : right - left;
  }

  const result = String(left).localeCompare(String(right), undefined, { sensitivity: 'base' });
  return direction === 'asc' ? result : -result;
}

export function parseDateSortValue(value: string | null | undefined) {
  const parsed = Date.parse(value ?? '');
  return Number.isNaN(parsed) ? null : parsed;
}

export function parsePaceSortValue(value: string | null | undefined) {
  const match = (value ?? '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) {
    return null;
  }

  const minutes = Number.parseInt(match[1], 10);
  const seconds = Number.parseInt(match[2], 10);
  return minutes * 60 + seconds;
}

export function useSortableRows<TRow, TKey extends string>({
  rows,
  initialSort,
  getValue,
  compareValues = compareSortValues,
  tieBreaker,
}: UseSortableRowsOptions<TRow, TKey>) {
  const [sortState, setSortState] = useState<SortState<TKey>>(initialSort);

  const sortedRows = useMemo(() => {
    return [...rows].sort((left, right) => {
      const result = compareValues(getValue(left, sortState.key), getValue(right, sortState.key), sortState.key, sortState.direction);
      return result || tieBreaker?.(left, right) || 0;
    });
  }, [compareValues, getValue, rows, sortState.direction, sortState.key, tieBreaker]);

  const setSort = (key: TKey) => {
    setSortState((current) => (
      current.key === key
        ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: 'asc' }
    ));
  };

  const toggleDirection = () => {
    setSortState((current) => ({
      ...current,
      direction: current.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const setSortKey = (key: TKey) => {
    setSortState({ key, direction: 'asc' });
  };

  return { sortedRows, sortState, setSort, setSortKey, toggleDirection };
}

export function SortableColumnHeader<TKey extends string>({
  sortKey,
  sortState,
  onSort,
  children,
  className = 'px-4 py-3 font-medium',
  buttonClassName = 'inline-flex items-center gap-1.5 text-left text-zinc-400 transition-colors hover:text-zinc-100',
}: {
  sortKey: TKey;
  sortState: SortState<TKey>;
  onSort: (key: TKey) => void;
  children: ReactNode;
  className?: string;
  buttonClassName?: string;
}) {
  const active = sortState.key === sortKey;

  return (
    <th className={className} aria-sort={active ? (sortState.direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => onSort(sortKey)} className={buttonClassName}>
        <span>{children}</span>
        {active ? (
          sortState.direction === 'asc'
            ? <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
            : <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <ArrowUpDown className="h-3.5 w-3.5 text-zinc-600" aria-hidden="true" />
        )}
      </button>
    </th>
  );
}

export function MobileSortControl<TKey extends string>({
  id,
  options,
  sortState,
  onSortKeyChange,
  onToggleDirection,
  className = 'border-zinc-800 bg-zinc-900/60 p-3',
}: {
  id: string;
  options: SortOption<TKey>[];
  sortState: SortState<TKey>;
  onSortKeyChange: (key: TKey) => void;
  onToggleDirection: () => void;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="shrink-0 text-xs font-medium text-zinc-400">
          Sort by
        </label>
        <select
          id={id}
          value={sortState.key}
          onChange={(event) => onSortKeyChange(event.target.value as TKey)}
          className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-sm text-zinc-100"
        >
          {options.map((option) => (
            <option key={option.key} value={option.key}>{option.label}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={onToggleDirection}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-950 text-zinc-100"
          aria-label={sortState.direction === 'asc' ? 'Sort ascending' : 'Sort descending'}
        >
          {sortState.direction === 'asc' ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}
