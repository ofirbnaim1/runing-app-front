import { useCallback, useEffect, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, ExternalLink, GripHorizontal, Pencil, X } from 'lucide-react';
import { ltr, t, tn } from '../../i18n/i18n.ts';
import type { WorkoutStep } from '../../api/planning-contracts';
import { EMPTY_METRIC, formatDuration, formatPace, formatPlannedDistance } from '../../utils/formatters';
import { cn } from '../ui/utils';
import {
  clampLensHeight, LENS_HEIGHT_KEY, LENS_SIZE_KEY, LENS_WARNING_LABELS, readLensSize,
  type LensCell, type LensColumn, type LensFooter, type LensGroup, type LensRow, type LensSize,
} from './fit-lens';
import type { AthletePaceContext } from './athlete-estimate';
import { AssignPartsTable, type PartsTableSection } from './AssignFlowReview';
import { FitOneLine } from '../brand/FitOneLine';

// Board studio, stage 3: the fit lens under the board. A workout (the open Library card, the one pointed at, or
// one on the board) for every target athlete, segment by segment. Four sizes: a bar, normal, dragged to any
// height by its grip (double-click maximizes), and a window above the page (Esc returns). The size is remembered.

export type LensPlanTable = {
  kind: 'plan';
  key: string;
  title: string;
  /** One workout on the board that can still change: opens it in the block builder. */
  builder?: () => void;
  /** "Tue 21.10 · 6 athletes"; the day, or "no day picked yet". */
  subtitle: string;
  columns: LensColumn[];
  groups: LensGroup[];
  footer: LensFooter;
  /** The workout, for the same parts table as the assign flow. */
  steps: ReadonlyArray<WorkoutStep>;
  paces: ReadonlyMap<string, AthletePaceContext | undefined>;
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

/** The same table as the assign flow's athletes step: warm-up, strides, each main set and its rest, cool-down, total.
 * The board's lens and the phone's workout sheet both show it, with the same "Edit in the builder" under it. */
/** `cards`: one card per athlete instead of the wide table, for a narrow popover or sheet that does not scroll sideways. */
export function PlanTable({ table, cards = false }: { table: LensPlanTable; cards?: boolean }) {
  const { groups, builder } = table;
  const multiGroup = groups.length > 1 || Boolean(groups[0]?.label);
  const sections: PartsTableSection[] = groups.map((group: LensGroup) => ({
    key: group.id || 'rest',
    name: multiGroup ? group.label : '',
    members: group.rows.map((row: LensRow) => ({
      key: `${row.athleteId}|${row.name}`,
      athleteId: row.athleteId,
      name: row.name,
      steps: table.steps,
      pace: table.paces.get(row.athleteId),
      off: row.status === 'skipped',
      chips: (
        <>
          {row.status === 'skipped' ? <span className="g-af-warn-chip">{t('Will be skipped')}</span> : null}
          {row.warnings.map((code) => (
            <span key={code} className="g-af-warn-chip"><AlertTriangle size={12} />{t(LENS_WARNING_LABELS[code])}</span>
          ))}
        </>
      ),
      meta: row.week ? (
        <span>
          {ltr(`${row.week.beforeKm} → ${row.week.afterKm}${row.week.targetKm != null ? `/${row.week.targetKm}` : ''}`)} {t('km')}
        </span>
      ) : null,
    })),
  }));
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <AssignPartsTable steps={table.steps} sections={sections} compact cards={cards} testIds={{ table: 'fit-lens-plan', edit: 'fit-lens-edit' }} />
      {builder ? (
        <button type="button" className="g-btn g-btn-sm gap-2 self-start" onClick={builder} data-testid="board-edit-builder">
          <Pencil className="h-4 w-4" aria-hidden="true" />
          {t('Edit in the builder')}
        </button>
      ) : null}
    </div>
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
              <th scope="row" className="g-lens-name"><FitOneLine title={row.name}>{row.name}</FitOneLine></th>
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
