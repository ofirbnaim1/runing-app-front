import { useMemo, useState } from 'react';
import * as HoverCard from '@radix-ui/react-hover-card';
import { AlertTriangle, ArrowDown, ArrowUp, ChevronLeft, Flag, Plus, RotateCcw, X } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { formatDayLabel } from '../planning/schedule-weeks';
import {
  MAX_RACE_SEGMENTS,
  addSegment,
  buildNegativeSplit,
  canAddSegment,
  cumulativeSeconds,
  describeGoalGap,
  formatDuration,
  formatKm,
  formatPace,
  parseGoalTime,
  planTotals,
  raceDistanceSpec,
  removeSegment,
  segmentLabel,
  segmentRanges,
  withRaceEdit,
  type RaceDayEdit,
  type RaceDayPlan,
  type RaceSegment,
} from './race-plan.ts';
import { parsePaceInput } from './week-autofill.ts';
import { parseKmInput } from './week-autofill-view.ts';

// The race day on the coach board: the suggested negative-split plan (a ghost like the easy runs), the
// marker of a race without a goal time, and the editor of the plan (goal, segments, warm-up).

const ltrIsolate = { unicodeBidi: 'isolate' as const };

const CHAIN_MAX = 4;

/** The paces from the opening to the finish, in reading order (right to left); many splits show first → last. */
export function PaceChain({ segments }: { segments: readonly RaceSegment[] }) {
  const shown = segments.length > CHAIN_MAX ? [segments[0]!, segments[segments.length - 1]!] : segments;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-0.5 t-caption text-g-text-2" data-testid="race-pace-chain">
      {segments.length > CHAIN_MAX ? <span className="text-g-muted">{t('{count} segments', { count: segments.length })} ·</span> : null}
      {shown.map((segment, index) => (
        <span key={index} className="inline-flex items-center gap-x-0.5">
          {index > 0 ? <ChevronLeft className="h-3 w-3 shrink-0 text-g-muted" aria-hidden="true" /> : null}
          <bdi className="g-num" dir="ltr" style={ltrIsolate}>{formatPace(segment.paceSeconds)}</bdi>
        </span>
      ))}
    </span>
  );
}

/** The name of each split: the default plan's names, or the km of the coach's own splits. */
function splitLabels(plan: RaceDayPlan, ranges: readonly string[]): string[] {
  const spec = plan.distance ? raceDistanceSpec(plan.distance) : null;
  return plan.segments.map((_, index) =>
    plan.distance && spec && plan.segments.length === spec.segments.length ? segmentLabel(plan.distance, index, plan.segments.length) : ranges[index] ?? String(index + 1));
}

/** The hover card of the race ghost: every planned split with its pace and the time at its end. */
function RaceSplitsPreview({ plan }: { plan: RaceDayPlan }) {
  const totals = planTotals(plan.segments);
  const ranges = segmentRanges(plan.segments);
  const labels = splitLabels(plan, ranges);
  const named = labels[0] !== ranges[0];
  const cumulative = cumulativeSeconds(plan.segments);
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="race-splits-preview">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="block w-full min-w-0 truncate font-semibold text-g-text" title={plan.title}>{plan.title || t('Race-day plan')}</span>
        <span className="g-num text-sm text-g-text-2">
          <bdi dir="ltr" style={ltrIsolate}>{formatKm(totals.km)}</bdi> {t('km')} · <bdi dir="ltr" style={ltrIsolate}>{formatDuration(plan.goalSeconds ?? totals.seconds)}</bdi>
        </span>
      </div>
      <div className="max-h-72 overflow-y-auto">
        <table className="g-lens-table g-chip-parts">
          <thead>
            <tr>
              <th scope="col">{t('Segment')}</th>
              {named ? <th scope="col">{t('Km')}</th> : null}
              <th scope="col">{t('Pace')}</th>
              <th scope="col">{t('Time at the end')}</th>
            </tr>
          </thead>
          <tbody>
            {plan.segments.map((segment, index) => (
              <tr key={index}>
                <th scope="row"><bdi className="g-num" dir="ltr" style={ltrIsolate}>{labels[index]}</bdi></th>
                {named ? <td className="g-num g-muted"><bdi dir="ltr" style={ltrIsolate}>{ranges[index]}</bdi></td> : null}
                <td className="g-num font-semibold text-g-text"><bdi dir="ltr" style={ltrIsolate}>{formatPace(segment.paceSeconds)}</bdi></td>
                <td className="g-num g-muted"><bdi dir="ltr" style={ltrIsolate}>{formatDuration(cumulative[index] ?? 0)}</bdi></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {plan.warmup.enabled ? (
        <span className="g-small g-muted">
          {t('+ warm-up {km} km', { km: formatKm(plan.warmup.km) })}
          {plan.warmup.strides > 0 ? <> · <bdi dir="ltr" style={ltrIsolate}>{plan.warmup.strides}×Strides</bdi></> : null}
        </span>
      ) : null}
    </div>
  );
}

export function RaceGhostChip({ plan, athleteName, onClick, preview = false }: {
  plan: RaceDayPlan;
  athleteName: string;
  onClick: () => void;
  /** The splits on hover (a mouse, while the editor is closed). */
  preview?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const totals = planTotals(plan.segments);
  const time = formatDuration(plan.goalSeconds ?? totals.seconds);
  const button = (
    <button
      type="button"
      className="g-ghost-chip flex min-h-11 w-full min-w-0 select-none flex-col items-start gap-0.5 rounded-g-sm px-2 py-1.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent"
      data-race-ghost={plan.date}
      aria-label={t('Suggested race plan for {name}: {km} km in {time}. Edit', { name: athleteName, km: formatKm(totals.km), time })}
      onClick={onClick}
    >
      <span className="flex min-w-0 items-center gap-1 t-small font-semibold leading-tight text-g-text">
        <Flag className="h-3 w-3 shrink-0 text-partial" aria-hidden="true" />
        <span className="min-w-0">
          <bdi className="g-num" dir="ltr" style={ltrIsolate}>{formatKm(totals.km)}</bdi> {t('km')} · <bdi className="g-num" dir="ltr" style={ltrIsolate}>{time}</bdi>
        </span>
      </span>
      <PaceChain segments={plan.segments} />
      {plan.warmup.enabled ? (
        <span className="t-caption text-g-muted">
          {t('+ warm-up {km} km', { km: formatKm(plan.warmup.km) })}
          {plan.warmup.strides > 0 ? <> · <bdi dir="ltr" style={ltrIsolate}>{plan.warmup.strides}×Strides</bdi></> : null}
        </span>
      ) : null}
    </button>
  );
  return (
    <HoverCard.Root open={hovered && preview} onOpenChange={setHovered} openDelay={400} closeDelay={80}>
      <HoverCard.Trigger asChild>
        <div className="min-w-0">{button}</div>
      </HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content
          side="bottom"
          align="center"
          sideOffset={8}
          collisionPadding={12}
          dir="rtl"
          className="g-solid z-[65] w-72 max-w-[calc(100vw-1.5rem)] rounded-g-md border border-g-hair p-3 shadow-lg"
        >
          <RaceSplitsPreview plan={plan} />
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}

/** A race without a goal time (or a distance): no plan yet; the button opens the race to fill it in. */
export function RaceGoalMarker({ plan, onAddGoal }: { plan: RaceDayPlan; onAddGoal?: () => void }) {
  const noDistance = plan.status === 'missing_distance';
  const pending = plan.status === 'pending_approval';
  return (
    <button
      type="button"
      className="flex min-h-11 w-full min-w-0 flex-col items-start gap-0.5 rounded-g-sm border border-dashed border-partial/50 bg-partial/10 px-2 py-1.5 text-start transition-colors hover:bg-partial/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent disabled:cursor-default"
      disabled={!onAddGoal}
      onClick={onAddGoal}
      data-testid="race-missing-goal"
      data-race-marker={plan.date}
    >
      <span className="inline-flex min-w-0 items-center gap-1 t-caption font-semibold text-partial">
        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">
          {noDistance ? t('Missing race distance') : pending ? t('Awaiting goal approval') : t('Missing goal time')}
        </span>
      </span>
      {onAddGoal ? (
        <span className="t-caption font-medium text-g-text-2 underline decoration-dotted underline-offset-2">
          {noDistance ? t('Add the distance') : pending ? t('Approve the goal') : t('Add goal time')}
        </span>
      ) : null}
    </button>
  );
}

// ---- the editor ------------------------------------------------------------------------------------

type Row = { km: string; pace: string };

const toRows = (segments: readonly RaceSegment[]): Row[] => segments.map((item) => ({ km: formatKm(item.distanceKm), pace: formatPace(item.paceSeconds) }));

function parseRows(rows: readonly Row[]): RaceSegment[] | null {
  const segments: RaceSegment[] = [];
  for (const row of rows) {
    const km = parseKmInput(row.km, 43);
    const pace = parsePaceInput(row.pace);
    if (km == null || km < 0.1 || pace == null) return null;
    segments.push({ distanceKm: Math.round(km * 1000) / 1000, paceSeconds: pace });
  }
  return segments.length > 0 ? segments : null;
}

export type RaceDayEditorProps = {
  plan: RaceDayPlan;
  /** The coach's current edit of this plan (kept until approval). */
  edit: RaceDayEdit | undefined;
  athleteName: string;
  /** Inside a bottom sheet, whose header already carries the title. */
  inSheet?: boolean;
  busy?: boolean;
  /** Saves the edit locally; undefined puts the plan back to its default. */
  onChange: (edit: RaceDayEdit | undefined) => void;
  onApprove: (plan: RaceDayPlan) => void;
  onReject: () => void;
};

export function RaceDayEditor({ plan, edit, athleteName, inSheet = false, busy = false, onChange, onApprove, onReject }: RaceDayEditorProps) {
  const distance = plan.distance;
  const [goal, setGoal] = useState(plan.goalSeconds ? formatDuration(plan.goalSeconds) : '');
  const [rows, setRows] = useState<Row[]>(() => toRows(plan.segments));
  const [manual, setManual] = useState(plan.edited);
  const [warmupOn, setWarmupOn] = useState(plan.warmup.enabled);
  const [warmupKm, setWarmupKm] = useState(formatKm(plan.warmup.km));
  const [strides, setStrides] = useState(String(plan.warmup.strides));
  const [error, setError] = useState('');

  const goalSeconds = parseGoalTime(goal);
  const segments = useMemo(() => parseRows(rows), [rows]);
  const totals = segments ? planTotals(segments) : null;
  const cumulative = segments ? cumulativeSeconds(segments) : [];
  const diff = totals && goalSeconds ? Math.round(totals.seconds - goalSeconds) : null;
  const spec = distance ? raceDistanceSpec(distance) : null;

  const changeGoal = (value: string) => {
    setGoal(value);
    const seconds = parseGoalTime(value);
    // Until the coach edits a segment, the plan follows the goal.
    if (seconds && distance && !manual) setRows(toRows(buildNegativeSplit(distance, seconds)));
  };
  const changeRow = (index: number, patch: Partial<Row>) => {
    setManual(true);
    setRows((current) => current.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  };
  // Adding or removing a split keeps the total distance; the plan is the coach's from then on.
  const addRow = () => {
    if (!segments || !canAddSegment(segments)) return;
    setManual(true);
    setRows(toRows(addSegment(segments)));
  };
  const removeRow = (index: number) => {
    setManual(true);
    setRows((current) => {
      const parsed = parseRows(current);
      return parsed ? toRows(removeSegment(parsed, index)) : current.filter((_, at) => at !== index);
    });
  };
  // ↑ / ↓ swaps a split with its neighbour (its km and pace move together); the plan is the coach's from then on.
  const moveRow = (index: number, step: -1 | 1) => {
    const to = index + step;
    if (to < 0 || to >= rows.length) return;
    setManual(true);
    setRows((current) => current.map((row, at) => (at === index ? current[to]! : at === to ? current[index]! : row)));
  };
  const ranges = segments ? segmentRanges(segments) : [];
  // The default plan keeps its names; the coach's own splits are named by their km.
  const labelOf = (index: number) =>
    distance && spec && rows.length === spec.segments.length ? segmentLabel(distance, index, rows.length) : ranges[index] ?? String(index + 1);
  const replan = () => {
    if (!distance || !goalSeconds) return;
    setManual(false);
    setRows(toRows(buildNegativeSplit(distance, goalSeconds)));
  };

  const build = (): RaceDayEdit | null => {
    if (!goalSeconds) { setError(t('Enter a goal time such as 45:00 or 1:35:00')); return null; }
    if (!segments) { setError(t('Every segment needs a distance (at least 0.1 km) and a pace such as 4:25')); return null; }
    const km = parseKmInput(warmupKm, 10);
    const count = Number(strides.trim() || '0');
    if (warmupOn && (km == null || km < 0.5)) { setError(t('Enter a warm-up of 0.5 to 10 km')); return null; }
    if (warmupOn && (!Number.isInteger(count) || count < 0 || count > 10)) { setError(t('Strides: 0 to 10')); return null; }
    setError('');
    return {
      goalSeconds: goalSeconds !== plan.goalSeconds ? goalSeconds : edit?.goalSeconds,
      segments: manual ? segments : undefined,
      warmup: { enabled: warmupOn, km: km ?? plan.warmup.km, strides: warmupOn ? count : plan.warmup.strides },
    };
  };

  const save = () => {
    const next = build();
    if (next) onChange(next);
  };
  const approve = () => {
    const next = build();
    if (!next) return;
    onChange(next);
    onApprove(withRaceEdit(plan, next));
  };

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="race-day-editor">
      <div className="flex min-w-0 flex-col gap-0.5">
        {inSheet ? null : <span className="g-h3 break-words">{t('Race-day plan')}</span>}
        <span className="g-small g-muted break-words">
          {athleteName} · {formatDayLabel(plan.date)}{plan.title ? ` · ${plan.title}` : ''}
        </span>
      </div>

      <div className="grid min-w-0 grid-cols-2 gap-2">
        <label className="flex min-w-0 flex-col gap-1">
          <span className="g-field-label">{t('Goal time')}</span>
          <input className="g-input g-num text-[16px]" dir="ltr" inputMode="numeric" placeholder="45:00" value={goal} onChange={(event) => changeGoal(event.target.value)} data-testid="race-goal" />
        </label>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="g-field-label">{t('Plan distance')}</span>
          <span className="g-input g-num flex items-center text-[16px]" aria-live="polite">
            <bdi dir="ltr" style={ltrIsolate}>{totals ? formatKm(totals.km) : formatKm(plan.planKm)}</bdi>&nbsp;{t('km')}
          </span>
          {spec ? (
            <span className="t-caption text-g-muted">{t('{distance} + {meters} m for the course', { distance, meters: Math.round(spec.excessKm * 1000) })}</span>
          ) : null}
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        <div className="grid max-h-[22rem] min-w-0 grid-cols-[auto_minmax(2.5rem,2fr)_minmax(3.25rem,3fr)_auto_auto_2rem] items-center gap-x-1.5 gap-y-1.5 overflow-y-auto">
          <span className="t-caption text-g-muted">{t('Segment')}</span>
          <span className="t-caption text-g-muted">{t('Km')}</span>
          <span className="t-caption text-g-muted">{t('Pace')}</span>
          <span className="t-caption text-end text-g-muted">{t('Time')}</span>
          <span aria-hidden="true" />
          <span aria-hidden="true" />
          {rows.map((row, index) => (
            <RaceRow
              key={index}
              label={labelOf(index)}
              row={row}
              cumulative={cumulative[index]}
              onChange={(patch) => changeRow(index, patch)}
              onUp={index > 0 ? () => moveRow(index, -1) : undefined}
              onDown={index < rows.length - 1 ? () => moveRow(index, 1) : undefined}
              onRemove={rows.length > 1 ? () => removeRow(index) : undefined}
            />
          ))}
        </div>
        <button
          type="button"
          className="g-btn g-btn-sm self-start"
          onClick={addRow}
          disabled={!segments || !canAddSegment(segments)}
          title={rows.length >= MAX_RACE_SEGMENTS ? t('Up to {count} segments', { count: MAX_RACE_SEGMENTS }) : undefined}
          data-testid="race-add-segment"
        >
          <Plus aria-hidden="true" />
          {t('Add segment')}
        </button>
        <div className="mt-1 flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-g-hair-soft pt-2">
          <span className="g-num t-small text-g-text">
            {totals ? (
              <>
                {t('Average')} <bdi dir="ltr" style={ltrIsolate}>{formatPace(totals.seconds / totals.km)}</bdi>
                {' · '}
                <bdi dir="ltr" style={ltrIsolate}>{formatDuration(totals.seconds)}</bdi>
              </>
            ) : '—'}
          </span>
          {diff != null ? (
            Math.abs(diff) <= 1
              ? <span className="t-caption font-semibold text-actual" data-testid="race-goal-match">{t('Meets the goal')}</span>
              : <span className="t-caption font-semibold text-partial" data-testid="race-goal-match">{describeGoalGap(diff)}</span>
          ) : null}
        </div>
        {manual && goalSeconds && distance ? (
          <button type="button" className="g-btn g-btn-sm self-start" onClick={replan} data-testid="race-replan">
            <RotateCcw aria-hidden="true" />
            {t('Re-plan from the goal')}
          </button>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-col gap-2 rounded-g-sm border border-g-hair-soft p-2.5">
        <label className="flex min-w-0 items-center gap-2">
          <input type="checkbox" className="h-5 w-5 shrink-0 cursor-pointer accent-[var(--g-accent)]" checked={warmupOn} onChange={(event) => setWarmupOn(event.target.checked)} data-testid="race-warmup-toggle" />
          <span className="min-w-0 break-words t-small font-semibold text-g-text">{t('Warm-up as a separate run, before the race')}</span>
        </label>
        {warmupOn ? (
          <div className="grid min-w-0 grid-cols-2 gap-2">
            <label className="flex min-w-0 flex-col gap-1">
              <span className="g-field-label">{t('Warm-up (km)')}</span>
              <input className="g-input g-num text-[16px]" dir="ltr" inputMode="decimal" value={warmupKm} onChange={(event) => setWarmupKm(event.target.value)} data-testid="race-warmup-km" />
            </label>
            <label className="flex min-w-0 flex-col gap-1">
              <span className="g-field-label">Strides</span>
              <input className="g-input g-num text-[16px]" dir="ltr" inputMode="numeric" value={strides} onChange={(event) => setStrides(event.target.value)} data-testid="race-warmup-strides" />
            </label>
          </div>
        ) : null}
      </div>

      {error ? <p className="g-small m-0 text-missed" role="alert">{error}</p> : null}

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button type="button" className="g-btn g-btn-sm g-btn-danger" disabled={busy} onClick={onReject} data-testid="race-reject">{t('Reject')}</button>
          {edit ? <button type="button" className="g-btn g-btn-sm" disabled={busy} onClick={() => onChange(undefined)} data-testid="race-reset">{t('Reset')}</button> : null}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="g-btn g-btn-sm" disabled={busy} onClick={save} data-testid="race-save">{t('Save')}</button>
          <button type="button" className="g-btn g-btn-sm g-btn-accent" disabled={busy} onClick={approve} data-testid="race-approve">{t('Approve and schedule')}</button>
        </div>
      </div>
    </div>
  );
}

const ROW_ICON_BTN = 'flex h-8 w-8 items-center justify-center rounded-full text-g-muted transition-colors hover:bg-white/[0.06] hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent';

function RaceRow({ label, row, cumulative, onChange, onUp, onDown, onRemove }: {
  label: string;
  row: Row;
  cumulative: number | undefined;
  onChange: (patch: Partial<Row>) => void;
  onUp?: () => void;
  onDown?: () => void;
  onRemove?: () => void;
}) {
  return (
    <>
      <bdi className="min-w-0 truncate t-small font-medium text-g-text" style={ltrIsolate}>{label}</bdi>
      <input className="g-input g-num min-w-0 px-1.5 text-center text-[16px]" dir="ltr" inputMode="decimal" value={row.km} onChange={(event) => onChange({ km: event.target.value })} aria-label={t('{segment} distance (km)', { segment: label })} />
      <input className="g-input g-num min-w-0 px-1.5 text-center text-[16px]" dir="ltr" inputMode="numeric" value={row.pace} onChange={(event) => onChange({ pace: event.target.value })} aria-label={t('{segment} pace per km', { segment: label })} />
      <bdi className="g-num t-small text-end text-g-text-2" dir="ltr" style={ltrIsolate}>{cumulative != null ? formatDuration(cumulative) : '—'}</bdi>
      <span className="flex items-center" data-testid="race-move-segment">
        {/* Both arrows always hold their place, so the column never shifts between the first and the last split. */}
        <button type="button" className={ROW_ICON_BTN} onClick={onUp} disabled={!onUp} aria-label={t('Move {segment} up', { segment: label })} data-testid="race-move-up">
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" className={ROW_ICON_BTN} onClick={onDown} disabled={!onDown} aria-label={t('Move {segment} down', { segment: label })} data-testid="race-move-down">
          <ArrowDown className="h-4 w-4" aria-hidden="true" />
        </button>
      </span>
      {onRemove ? (
        <button type="button" className="flex h-8 w-8 items-center justify-center rounded-full text-g-muted transition-colors hover:bg-white/[0.06] hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent" onClick={onRemove} aria-label={t('Remove {segment}', { segment: label })} data-testid="race-remove-segment">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : <span aria-hidden="true" />}
    </>
  );
}
