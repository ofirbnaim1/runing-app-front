import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, GripHorizontal, Pencil, X } from 'lucide-react';
import { ltr, t, tn } from '../../i18n/i18n.ts';
import { EMPTY_METRIC, formatDuration, formatPace, formatPaceRange, formatPlannedDistance } from '../../utils/formatters';
import { cn } from '../ui/utils';
import {
  clampLensHeight, LENS_HEIGHT_KEY, LENS_SIZE_KEY, LENS_WARNING_LABELS, readLensSize,
  type LensCell, type LensColumn, type LensFooter, type LensGroup, type LensRow, type LensSize,
} from './fit-lens';
import { RECIPE_PART_LABELS } from './workout-recipe';

// Board studio, stage 3: the fit lens under the board. A workout (the open Library card, the one pointed at, or
// one on the board) for every target athlete, segment by segment. Four sizes: a bar, normal, dragged to any
// height by its grip (double-click maximizes), and a window above the page (Esc returns). The size is remembered.

export type LensPlanTable = {
  kind: 'plan';
  key: string;
  title: string;
  /** ✎ on this athlete's row: the same editor as in the assign flow, opened under the row. */
  edit?: LensRowEdit;
  /** "Tue 21.10 · 6 athletes"; the day, or "no day picked yet". */
  subtitle: string;
  columns: LensColumn[];
  groups: LensGroup[];
  footer: LensFooter;
};

export type ActualCell = { pace: number | null; seconds: number | null; meters: number | null; tone: 'good' | 'fast' | 'slow' | null };
export type LensActualTable = {
  kind: 'actual';
  key: string;
  title: string;
  subtitle: string;
  /** "Warm-up", "Rep 1"…: the steps of the first athlete's run. */
  columns: string[];
  rows: Array<{ athleteId: string; name: string; state: 'loading' | 'ready' | 'none'; cells: ActualCell[] }>;
};

export type LensTable = LensPlanTable | LensActualTable;

function readHeight(): number {
  try {
    const value = Number(window.localStorage.getItem(LENS_HEIGHT_KEY));
    return Number.isFinite(value) && value > 0 ? value : 320;
  } catch {
    return 320;
  }
}

function remember(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* Private mode: the size is not remembered. */ }
}

export function useLensSize() {
  const [size, setSizeState] = useState<LensSize>(() => readLensSize(typeof window === 'undefined' ? null : window.localStorage));
  const [height, setHeightState] = useState<number>(() => (typeof window === 'undefined' ? 320 : readHeight()));
  const previous = useRef<LensSize>(size === 'window' ? 'normal' : size);
  const setSize = useCallback((next: LensSize) => {
    setSizeState((current) => {
      if (current !== 'window') previous.current = current;
      return next;
    });
    remember(LENS_SIZE_KEY, next);
  }, []);
  const setHeight = useCallback((next: number) => {
    setHeightState(next);
    remember(LENS_HEIGHT_KEY, String(next));
  }, []);
  const closeWindow = useCallback(() => setSize(previous.current === 'collapsed' ? 'normal' : previous.current), [setSize]);
  return { size, setSize, height, setHeight, closeWindow };
}

type BoardFitLensProps = {
  tables: ReadonlyArray<LensTable>;
  /** Shown when there is nothing to show yet. */
  hint: string;
  /** Under the title: "3 targets · Enter assigns", or "skipped: 2". */
  status?: ReactNode;
  lens: ReturnType<typeof useLensSize>;
};

export function BoardFitLens({ tables, hint, status, lens }: BoardFitLensProps) {
  const { size, setSize, height, setHeight, closeWindow } = lens;
  const drag = useRef<{ startY: number; startHeight: number } | null>(null);
  const [liveHeight, setLiveHeight] = useState<number | null>(null);

  useEffect(() => {
    if (size !== 'window') return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeWindow(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeWindow, size]);

  const beginDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const start = size === 'normal' ? 260 : size === 'collapsed' ? 140 : height;
    drag.current = { startY: event.clientY, startHeight: start };
    setLiveHeight(start);
  };
  const moveDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state) return;
    setLiveHeight(clampLensHeight(state.startHeight + (state.startY - event.clientY), window.innerHeight));
  };
  const endDrag = () => {
    if (!drag.current) return;
    drag.current = null;
    if (liveHeight != null) {
      setHeight(liveHeight);
      setSize('tall');
    }
    setLiveHeight(null);
  };

  const title = tables.length === 1 ? tables[0].title : tables.length > 1 ? tn(tables.length, '{count} workout', '{count} workouts') : t('Fit lens');
  const bodyHeight = liveHeight ?? (size === 'tall' ? height : 260);
  const header = (
    <div className="flex min-w-0 items-center gap-2 px-3 py-2">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="g-h3 min-w-0 truncate" data-testid="fit-lens-title">{title}</span>
        {status ? <span className="g-small g-muted min-w-0 truncate">{status}</span> : null}
      </span>
      {size !== 'window' ? (
        <button
          type="button"
          className="g-icon-btn shrink-0"
          aria-label={size === 'collapsed' ? t('Expand') : t('Collapse')}
          title={size === 'collapsed' ? t('Expand') : t('Collapse')}
          onClick={() => setSize(size === 'collapsed' ? 'normal' : 'collapsed')}
          data-testid="fit-lens-collapse"
        >
          {size === 'collapsed' ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
        </button>
      ) : null}
      <button
        type="button"
        className="g-icon-btn shrink-0"
        aria-label={size === 'window' ? t('Close') : t('Open in a window')}
        title={size === 'window' ? t('Close') : t('Open in a window')}
        onClick={() => (size === 'window' ? closeWindow() : setSize('window'))}
        data-testid="fit-lens-window"
      >
        {size === 'window' ? <X aria-hidden="true" /> : <ExternalLink aria-hidden="true" />}
      </button>
    </div>
  );
  const body = (
    <div className="flex min-w-0 flex-col gap-4 overflow-auto px-3 pb-3" style={size === 'window' ? undefined : { height: bodyHeight }} data-testid="fit-lens-body">
      {tables.length === 0 ? <p className="g-small g-muted m-0 py-2">{hint}</p> : tables.map((table) => (
        <section key={table.key} className="flex min-w-0 flex-col gap-1.5" aria-label={table.title}>
          {tables.length > 1 || table.subtitle ? (
            <h4 className="m-0 flex min-w-0 items-baseline gap-2 t-small font-semibold text-g-text">
              {tables.length > 1 ? <span className="truncate">{table.title}</span> : null}
              {table.subtitle ? <span className="g-small g-muted font-normal">{table.subtitle}</span> : null}
            </h4>
          ) : null}
          {table.kind === 'plan' ? <PlanTable table={table} /> : <ActualTable table={table} />}
        </section>
      ))}
    </div>
  );

  if (size === 'window') {
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4" onClick={closeWindow} data-testid="fit-lens-window-backdrop">
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className="g-solid flex max-h-[90dvh] w-[min(96vw,80rem)] min-w-0 flex-col rounded-g-lg border border-g-hair shadow-2xl"
          onClick={(event) => event.stopPropagation()}
          data-testid="fit-lens"
          data-size="window"
        >
          {header}
          {body}
        </div>
      </div>
    );
  }

  return (
    <section className="g-solid relative min-w-0 rounded-g-lg border border-g-hair shadow-lg" aria-label={t('Fit lens')} data-testid="fit-lens" data-size={size}>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('Fit lens height')}
        tabIndex={0}
        className="absolute inset-x-0 top-0 z-10 flex h-3 cursor-row-resize justify-center rounded-t-g-lg hover:bg-g-accent/20 focus-visible:bg-g-accent/30 focus-visible:outline-none"
        onPointerDown={beginDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={() => { setHeight(clampLensHeight(window.innerHeight, window.innerHeight)); setSize('tall'); }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          setHeight(clampLensHeight(bodyHeight + (event.key === 'ArrowUp' ? 40 : -40), window.innerHeight));
          setSize('tall');
        }}
        data-testid="fit-lens-grip"
      >
        <GripHorizontal className="h-3 w-4 text-g-muted" aria-hidden="true" />
      </div>
      {header}
      {size === 'collapsed' ? null : body}
    </section>
  );
}

export function paceLine(cell: LensCell, paced: boolean): string {
  return paced ? formatPace(cell.pace) : EMPTY_METRIC;
}

export function extentLine(cell: LensCell): string {
  if (cell.show === 'time') return formatDuration(cell.seconds);
  if (cell.show === 'distance') return cell.meters != null ? formatPlannedDistance(cell.meters / 1000) : EMPTY_METRIC;
  return '';
}

export function WeekBar({ row }: { row: LensRow }) {
  const week = row.week;
  if (!week) return <span className="g-muted">{EMPTY_METRIC}</span>;
  const share = week.targetKm ? Math.min(1.25, week.afterKm / week.targetKm) : null;
  const over = week.targetKm != null && week.afterKm > week.targetKm * 1.1;
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="g-num whitespace-nowrap">
        {ltr(`${week.beforeKm} → ${week.afterKm}`)}{week.targetKm != null ? <span className="g-muted"> / {ltr(String(week.targetKm))}</span> : null}
      </span>
      {share != null ? (
        <span className="g-lens-week" aria-hidden="true">
          <span className={cn('g-lens-week-fill', over ? 'is-over' : '')} style={{ inlineSize: `${Math.round((share / 1.25) * 100)}%` }} />
          <span className="g-lens-week-target" style={{ insetInlineStart: '80%' }} />
        </span>
      ) : null}
    </span>
  );
}

export type LensRowEdit = { athleteId: string; open: boolean; onToggle: () => void; content: ReactNode };

export function PlanTable({ table }: { table: LensPlanTable }) {
  const { columns, groups, footer, edit } = table;
  const multiGroup = groups.length > 1 || Boolean(groups[0]?.label);
  const span = columns.length + 4;
  const paceRange = (index: number) => {
    const range = footer.paces[index];
    return range ? (range.low === range.high ? formatPace(range.low) : formatPaceRange(range.low, range.high)) : EMPTY_METRIC;
  };
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="g-lens-table" data-testid="fit-lens-plan">
        <thead>
          <tr>
            <th scope="col" className="g-lens-name">{t('Athlete')}</th>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={cn(column.main ? 'is-main' : '')}>
                <span className="block">{t(RECIPE_PART_LABELS[column.part])}</span>
                <span className="block g-num font-normal">
                  {column.repeats > 1 ? ltr(`${column.repeats}× `) : ''}{column.segment ? ltr(column.segment) : t('Lap button')}
                </span>
                {column.repeats > 1 ? <span className="block font-normal">{t('each')}</span> : null}
              </th>
            ))}
            <th scope="col">{t('Total')}</th>
            <th scope="col">{t('Week')}</th>
            <th scope="col">{t('Warnings')}</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <GroupRows key={group.id || 'rest'} group={group} columns={columns} span={span} showLabel={multiGroup} edit={edit} />
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="g-lens-name">{t('Range')}</th>
            {columns.map((column, index) => (
              <td key={column.key} className={cn('g-num', column.main ? 'is-main' : '')}>{paceRange(index)}</td>
            ))}
            <td className="g-num">
              {footer.meters ? ltr(`${formatPlannedDistance(footer.meters.low / 1000)}–${formatPlannedDistance(footer.meters.high / 1000)}`) : EMPTY_METRIC}
            </td>
            <td />
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function GroupRows({ group, columns, span, showLabel, edit }: { group: LensGroup; columns: LensColumn[]; span: number; showLabel: boolean; edit?: LensRowEdit }) {
  return (
    <>
      {showLabel && group.label ? (
        <tr className="g-lens-group"><th scope="rowgroup" colSpan={span}>{group.label}</th></tr>
      ) : null}
      {group.rows.map((row) => {
        const paced = row.status === 'ok';
        const editable = edit?.athleteId === row.athleteId;
        return (
          <Fragment key={`${row.athleteId}|${row.name}`}>
          <tr className={cn(row.status === 'skipped' ? 'is-skipped' : '')} data-athlete-id={row.athleteId}>
            <th scope="row" className="g-lens-name">
              <span className="flex min-w-0 items-center gap-1">
                <span className="block min-w-0 truncate" title={row.name}>{row.name}</span>
                {editable ? (
                  <button
                    type="button"
                    className={cn('g-icon-btn g-af-edit-btn shrink-0', edit.open ? 'is-on' : '')}
                    aria-label={t('Edit for {name}', { name: row.name })}
                    aria-expanded={edit.open}
                    title={t('Edit for {name}', { name: row.name })}
                    onClick={edit.onToggle}
                    data-testid="fit-lens-edit"
                  >
                    <Pencil size={14} />
                  </button>
                ) : null}
              </span>
              {row.status === 'skipped' ? <span className="g-lens-badge">{t('Will be skipped')}</span> : null}
              {row.status === 'noPaces' ? <span className="g-lens-badge is-quiet">{t('No paces, shown by time')}</span> : null}
            </th>
            {row.cells.map((cell, index) => (
              <td key={columns[index]?.key ?? index} className={cn('g-num', columns[index]?.main ? 'is-main' : '')}>
                <span className="block font-semibold text-g-text">{paceLine(cell, paced)}</span>
                <span className="block g-muted">{extentLine(cell)}</span>
              </td>
            ))}
            <td className="g-num">
              <span className="block font-semibold text-g-text">{row.meters != null ? formatPlannedDistance(row.meters / 1000) : EMPTY_METRIC}</span>
              <span className="block g-muted">{formatDuration(row.seconds)}</span>
            </td>
            <td><WeekBar row={row} /></td>
            <td>
              {row.warnings.length > 0 ? (
                <span className="flex min-w-0 flex-col gap-0.5">
                  {row.warnings.map((code) => <span key={code} className="g-lens-warn">{t(LENS_WARNING_LABELS[code])}</span>)}
                </span>
              ) : <span className="g-muted">{EMPTY_METRIC}</span>}
            </td>
          </tr>
          {editable && edit.open ? (
            <tr className="g-af-editor-row">
              <td colSpan={span}>{edit.content}</td>
            </tr>
          ) : null}
          </Fragment>
        );
      })}
    </>
  );
}

function ActualTable({ table }: { table: LensActualTable }) {
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="g-lens-table" data-testid="fit-lens-actual">
        <thead>
          <tr>
            <th scope="col" className="g-lens-name">{t('Athlete')}</th>
            {table.columns.map((label, index) => <th key={`${label}-${index}`} scope="col">{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.athleteId} data-athlete-id={row.athleteId}>
              <th scope="row" className="g-lens-name"><span className="block truncate" title={row.name}>{row.name}</span></th>
              {row.state !== 'ready' ? (
                <td colSpan={Math.max(1, table.columns.length)} className="g-muted">{row.state === 'loading' ? t('Loading…') : t('No laps for this run')}</td>
              ) : table.columns.map((label, index) => {
                const cell = row.cells[index];
                return (
                  <td key={`${label}-${index}`} className={cn('g-num', cell?.tone ? `is-${cell.tone}` : '')}>
                    <span className="block font-semibold">{cell ? formatPace(cell.pace) : EMPTY_METRIC}</span>
                    <span className="block g-muted">
                      {cell?.meters != null ? formatPlannedDistance(cell.meters / 1000) : ''}{cell?.seconds != null ? ` · ${formatDuration(cell.seconds)}` : ''}
                    </span>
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
