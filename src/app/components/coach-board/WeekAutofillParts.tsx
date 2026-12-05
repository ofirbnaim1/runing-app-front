import { useMemo, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import * as Popover from '@radix-ui/react-popover';
import * as HoverCard from '@radix-ui/react-hover-card';
import { AlertTriangle, Check, Flag, Minus, Plus, Scale, X } from 'lucide-react';
import type { WeekAutofillAthleteContext } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { AppSelect, SegmentedControl } from '../glass';
import type { TipRich } from '../ui/app-tooltip';
import { formatDayLabel } from '../planning/schedule-weeks';
import {
  formatPaceInput,
  parsePaceInput,
  type AutofillResult,
  type AutofillSuggestion,
  type AutofillTarget,
  type SuggestionEdit,
} from './week-autofill.ts';
import {
  approvableKm,
  ghostDetail,
  ghostLabel,
  hasApprovable,
  parseHrInput,
  parseKmInput,
  warningText,
} from './week-autofill-view.ts';
import { WorkoutTypeTag } from './LibraryRecipeCard';
import { scheduledKm, weekOverTargetKm } from './mobile-board.ts';

// Pieces of the board's week autofill: ghost chips, the athlete's week summary (target, meter,
// approve), the suggestion editor, the rest-day block and the sticky approval bar.

const ltrIsolate = { unicodeBidi: 'isolate' as const };

/**
 * A workout code in a narrow day cell: it breaks only at its joints, never inside a part, so
 * "INTV · 6×(30 s@5K+30s)" never leaves "s )" alone on a line and "20.0KM" never splits (2026-11-29).
 * A "·" or "›" stays at the end of its line (the next part starts the new one); "+", "@", "/" and "→" may
 * start a line, as in breakAtJoints.
 */
export function codeLines(code: string): string {
  let depth = 0;
  let out = '';
  for (const char of code) {
    if (char === '(') depth += 1;
    else if (char === ')') depth = Math.max(0, depth - 1);
    out += char === ' ' && depth > 0 ? '\u00a0' : char;
  }
  return out
    .replace(/\u00a0+\)/g, ')')
    .replace(/( *)([·›])( *)/g, (_match, before: string, joint: string, after: string) => `${before ? '\u00a0' : ''}${joint}${after || '\u200b'}`)
    .replace(/-/g, '\u2011')
    .replace(/([+@/→])/g, '\u200b$1');
}

// ---- ghost chip ------------------------------------------------------------------------------------

export function GhostChip({
  item,
  dimmed = false,
  onClick,
  onPointerDown,
  athleteName,
}: {
  item: AutofillSuggestion;
  dimmed?: boolean;
  onClick: () => void;
  onPointerDown?: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  athleteName: string;
}) {
  const detail = ghostDetail(item);
  const label = ghostLabel(item);
  return (
    <button
      type="button"
      className={`g-ghost-chip flex min-h-11 w-full min-w-0 select-none flex-col items-start gap-0.5 rounded-g-sm px-2 py-1.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent ${onPointerDown ? 'cursor-grab active:cursor-grabbing' : ''} ${dimmed ? 'opacity-40' : ''}`}
      data-locked={item.locked ? 'true' : 'false'}
      data-ghost-chip={item.id}
      aria-label={t('Suggested run for {name}: {label}. Edit', { name: athleteName, label })}
      onPointerDown={(event) => {
        if (!onPointerDown) return;
        event.preventDefault();
        onPointerDown(event);
      }}
      onClick={onClick}
      onContextMenu={(event) => event.preventDefault()}
    >
      {item.kind === 'quality' ? <WorkoutTypeTag workoutType={item.workoutType} className="g-type-tag-sm" /> : null}
      <bdi dir={item.kind === 'quality' || (item.kind === 'long' && item.code) ? 'ltr' : undefined} className="g-num t-small max-w-full break-words font-semibold leading-tight text-g-text">{item.code && (item.kind === 'quality' || item.kind === 'long') ? codeLines(label) : label}</bdi>
      {detail.slot || detail.target ? (
        <span className="flex min-w-0 flex-wrap items-center gap-x-1 t-caption text-g-text-2">
          {detail.slot ? <span>{detail.slot}</span> : null}
          {detail.target ? <span className="g-num" dir="ltr" style={ltrIsolate}>{detail.target}</span> : null}
        </span>
      ) : null}
    </button>
  );
}

// ---- rest day -------------------------------------------------------------------------------------

export function RestBlock({ onCancel, label }: { onCancel: () => void; label: string }) {
  return (
    <button
      type="button"
      className="g-rest-block flex min-h-11 w-full items-center justify-center rounded-g-sm px-2 t-small hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent"
      title={t('Cancel rest day')}
      aria-label={label}
      onClick={onCancel}
      data-testid="rest-block"
    >
      {t('Rest')}
    </button>
  );
}

// ---- the week meter --------------------------------------------------------------------------------

/** Planned km (solid), the race day (yellow, between them) and the suggested km (hatched). */
export function WeekMeter({ targetKm, solidKm, suggestedKm, raceKm = 0 }: { targetKm: number | null; solidKm: number; suggestedKm: number; raceKm?: number }) {
  const scale = Math.max(targetKm ?? 0, solidKm + raceKm + suggestedKm, 1);
  const solid = Math.min(100, (solidKm / scale) * 100);
  const race = Math.min(100 - solid, (raceKm / scale) * 100);
  const suggested = Math.min(100 - solid - race, (suggestedKm / scale) * 100);
  const label = t('{planned} of {target} planned, {suggested} suggested', { planned: Math.round(solidKm), target: Math.round(targetKm ?? 0), suggested: Math.round(suggestedKm) });
  return (
    <div
      className="relative h-2 w-full min-w-0 overflow-hidden rounded-full bg-white/10"
      role="img"
      aria-label={raceKm > 0 ? `${label}, ${t('race {km}', { km: Math.round(raceKm * 10) / 10 })}` : label}
      data-testid="week-meter"
    >
      <span className="absolute inset-y-0 rounded-full" style={{ insetInlineStart: 0, width: `${solid}%`, background: 'var(--g-planned)' }} />
      {race > 0 ? <span className="absolute inset-y-0" style={{ insetInlineStart: `${solid}%`, width: `${race}%`, background: 'var(--g-partial)' }} data-testid="week-meter-race" /> : null}
      <span className="g-hatch-good absolute inset-y-0" style={{ insetInlineStart: `${solid + race}%`, width: `${suggested}%` }} />
    </div>
  );
}

// ---- the athlete's week summary --------------------------------------------------------------------

export type AthleteWeekSummaryProps = {
  context: WeekAutofillAthleteContext | undefined;
  result: AutofillResult | undefined;
  /** Suggestions are shown (the toggle is on and not cancelled). */
  active: boolean;
  busy: boolean;
  onApprove: () => void;
  /** Computer board: one short line (km of the week, the race), the full rows on hover or focus. */
  compact?: boolean;
};

/** Under the athlete's name, one field per row: km run of the week's plan, scheduled, suggested, quality runs done, race; then a small approve. */
export function AthleteWeekSummary({ context, result, active, busy, onApprove, compact = false }: AthleteWeekSummaryProps) {
  if (!context || !result) return null;
  const hasSuggestions = active && hasApprovable(result);
  const raceKm = Math.round((result.raceKm ?? 0) * 10) / 10;
  const extension = active && !hasSuggestions ? result.extension : null;
  const scheduled = scheduledKm(result);
  const plannedKm = result.targetKm ?? scheduled;
  const doneKm = Math.round(context.completedKm);
  // The suggestions still waiting (ghosts), so the line adds up to what approval gives.
  const suggested = active ? Math.round(result.suggestedKm * 10) / 10 : 0;
  const over = weekOverTargetKm(result, active);
  // One field per row (label, then its number), the numbers lined up in one column: the old single line
  // broke in the middle of a field in the narrow name column ("מוצעים 96 0/0 · איכות", 2026-11-08).
  const row = (testId: string, label: ReactNode, value: ReactNode, tone?: 'over', title?: string) => (
    <div className="contents" data-testid={testId}>
      <dt className={tone === 'over' ? 'text-partial' : 'text-g-muted'} title={title}>{label}</dt>
      <dd className={`m-0 text-end${tone === 'over' ? ' text-partial' : ''}`} title={title}><bdi dir="ltr" style={ltrIsolate}>{value}</bdi></dd>
    </div>
  );
  const kmValue = result.targetIsProposal ? String(doneKm) : `${doneKm}/${Math.round(plannedKm)}`;
  return (
    <div className={compact ? 'mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1' : 'mt-0.5 flex min-w-0 flex-col items-start gap-1.5'} data-testid="athlete-week-summary">
        {compact ? (
          <HoverCard.Root openDelay={200} closeDelay={80}>
            <HoverCard.Trigger asChild>
              <button
                type="button"
                className={`g-num inline-flex min-w-0 flex-wrap items-center gap-x-1.5 rounded-g-sm t-caption focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent ${over > 0 ? 'text-partial' : 'text-g-text-2'}`}
                data-testid="athlete-week-compact"
              >
                <span className="whitespace-nowrap"><bdi dir="ltr" style={ltrIsolate}>{kmValue}</bdi> {t('km')}</span>
                {raceKm > 0 ? (
                  <span className="whitespace-nowrap text-partial">· <Flag className="inline h-3 w-3 align-[-2px]" aria-hidden="true" /> {t('Race')}</span>
                ) : null}
              </button>
            </HoverCard.Trigger>
            <HoverCard.Portal>
              <HoverCard.Content side="bottom" align="start" sideOffset={6} collisionPadding={12} dir="rtl" className="g-solid z-[65] rounded-g-md border border-g-hair p-3 shadow-lg">
                <dl className="g-num t-small m-0 grid grid-cols-[auto_auto] gap-x-5 gap-y-1 text-g-text-2" data-testid="athlete-week-line">
                  {row('athlete-week-km', t('Km'), kmValue)}
                  {result.targetKm != null ? row('athlete-week-scheduled', t('Scheduled'), scheduled) : null}
                  {suggested > 0 && !result.targetIsProposal ? row('athlete-week-suggested', t('Suggested'), suggested) : null}
                  {over > 0 ? row('athlete-week-over', t('Over the target'), over, 'over') : null}
                  {result.targetIsProposal && result.targetKm != null ? row('athlete-week-proposed', t('Suggested'), Math.round(result.targetKm)) : null}
                  {row('athlete-week-quality', t('Quality'), `${result.qualityDoneCount}/${result.qualityCount}`)}
                  {raceKm > 0 ? row('athlete-week-race', <><Flag className="inline h-3 w-3 align-[-2px]" aria-hidden="true" /> {t('Race')}</>, raceKm, 'over') : null}
                </dl>
              </HoverCard.Content>
            </HoverCard.Portal>
          </HoverCard.Root>
        ) : (
        <dl className="g-num t-caption m-0 grid grid-cols-[auto_auto] gap-x-3 gap-y-px text-g-text-2" data-testid="athlete-week-line">
          {row('athlete-week-km', t('Km'), result.targetIsProposal ? doneKm : `${doneKm}/${Math.round(plannedKm)}`)}
          {result.targetKm != null
            ? row('athlete-week-scheduled', t('Scheduled'), scheduled, undefined, t('Scheduled now this week: {km} km', { km: scheduled }))
            : null}
          {suggested > 0 && !result.targetIsProposal ? row('athlete-week-suggested', t('Suggested'), suggested) : null}
          {over > 0
            ? row('athlete-week-over', t('Over the target'), over, 'over', t('Scheduled and suggested together pass the target by {km} km', { km: over }))
            : null}
          {result.targetIsProposal && result.targetKm != null
            ? row('athlete-week-proposed', t('Suggested'), Math.round(result.targetKm))
            : null}
          {row('athlete-week-quality', t('Quality'), `${result.qualityDoneCount}/${result.qualityCount}`)}
          {raceKm > 0
            ? row('athlete-week-race', <><Flag className="inline h-3 w-3 align-[-2px]" aria-hidden="true" /> {t('Race')}</>, raceKm, 'over')
            : null}
        </dl>
        )}
        {hasSuggestions || extension ? (
          <button
            type="button"
            className="relative inline-flex h-5 shrink-0 items-center gap-0.5 rounded-full border border-g-accent/20 px-1.5 t-caption font-medium text-g-accent/85 transition-colors hover:border-g-accent/40 hover:bg-g-accent/10 hover:text-g-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent disabled:opacity-50 [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2.5 [@media(pointer:coarse)]:after:content-['']"
            disabled={busy}
            onClick={onApprove}
            title={extension
              ? t(extension.kind === 'long' ? 'Extend the long run of {day} from {from} to {to} km' : 'Extend the run of {day} from {from} to {to} km', { day: formatDayLabel(extension.date), from: extension.fromKm, to: extension.toKm }) + (extension.sent ? ` · ${t('updated on the watch too')}` : '')
              : t('Approve the suggested easy runs ({km} km)', { km: Math.round(approvableKm(result)) })}
            data-testid={extension ? 'approve-extension' : 'approve-row'}
          >
            <Check className="h-3 w-3" aria-hidden="true" />
            {extension ? t('Extend') : t('Approve')}
          </button>
        ) : null}
    </div>
  );
}

/** Sits on the athlete's name line: a warning sign (details on hover) and, for an unbalanced week, rebalance. */
export function AthleteWeekFlags({ result, active, rebalancing, onToggleRebalance }: {
  result: AutofillResult | undefined;
  active: boolean;
  rebalancing: boolean;
  onToggleRebalance: () => void;
}) {
  if (!result) return null;
  const warnings = active ? result.warnings.map((item) => warningText(item.code)) : [];
  if (result.unbalanced) warnings.push(t('The week is not balanced: the planned km are far from the weekly target'));
  if (warnings.length === 0) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {/* Hover shows the warnings in the app's bubble (computer); a tap or click still opens the list,
          since a phone has no hover (2026-12-05: the coach hovered and saw nothing). */}
      <Popover.Root>
        <Popover.Trigger asChild>
          <button
            type="button"
            data-tip-rich={JSON.stringify({ title: t('Week warnings'), tone: 'partial', lines: warnings } satisfies TipRich)}
            className="g-badge g-badge-partial relative cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-2 [@media(pointer:coarse)]:after:content-['']"
            aria-label={t('Week warnings: {list}', { list: warnings.join('. ') })}
            data-testid="autofill-warnings"
          >
            {/* "לבדיקה" in words, as on the suggestions card: a bare ⚠ said nothing (2026-11-29). */}
            <span aria-hidden="true">{t('To review')}</span>
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            side="bottom"
            align="start"
            sideOffset={8}
            collisionPadding={12}
            dir="rtl"
            className="g-solid z-[65] w-64 max-w-[calc(100vw-1.5rem)] rounded-g-md border border-g-hair p-3 shadow-lg"
            data-testid="autofill-warnings-list"
          >
            <p className="m-0 mb-1.5 flex items-center gap-1.5 t-small font-semibold text-partial">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{t('Week warnings')}
            </p>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {warnings.map((warning) => <li key={warning} className="t-small text-g-text">{warning}</li>)}
            </ul>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {result.unbalanced ? (
        <button
          type="button"
          className="relative inline-flex h-5 items-center gap-0.5 rounded-full border border-partial/40 bg-partial/10 px-1.5 t-caption font-semibold text-partial hover:bg-partial/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent [@media(pointer:coarse)]:after:absolute [@media(pointer:coarse)]:after:-inset-3 [@media(pointer:coarse)]:after:content-['']"
          aria-pressed={rebalancing}
          title={rebalancing ? t('Cancel rebalance') : t('Rebalance')}
          onClick={onToggleRebalance}
          data-testid="rebalance"
        >
          {rebalancing ? <X className="h-3 w-3" aria-hidden="true" /> : <Scale className="h-3 w-3" aria-hidden="true" />}
          <span>{t('Balance')}</span>
        </button>
      ) : null}
    </span>
  );
}

// ---- the suggestion editor -------------------------------------------------------------------------

function KmStepper({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const bump = (delta: number) => {
    const current = parseKmInput(value) ?? 0;
    onChange(String(Math.max(1, Math.round(current) + delta)));
  };
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="g-field-label">{label}</span>
      <div className="flex min-w-0 items-center gap-1.5">
        <button type="button" className="g-icon-btn shrink-0" aria-label={t('Decrease distance')} onClick={() => bump(-1)}><Minus aria-hidden="true" /></button>
        <input className="g-input g-num min-w-0 text-center text-[16px]" inputMode="decimal" value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} />
        <button type="button" className="g-icon-btn shrink-0" aria-label={t('Increase distance')} onClick={() => bump(1)}><Plus aria-hidden="true" /></button>
      </div>
    </div>
  );
}

export type SuggestionEditorProps = {
  athleteName: string;
  /** Inside a bottom sheet, whose header already carries the title. */
  inSheet?: boolean;
  targetKm: number | null;
  date: string;
  /** The suggestions of that athlete on that day (one run, or morning + evening). */
  group: ReadonlyArray<AutofillSuggestion>;
  /** Days the suggestion can move to, its own day included. */
  days: ReadonlyArray<string>;
  onSave: (edit: SuggestionEdit) => void;
  onDelete: () => void;
  /** The athlete's own easy heart-rate band (70% of max HR), where a run switched to heart rate starts. */
  easyHr?: { low: number; high: number };
};

export function SuggestionEditor({ athleteName, inSheet = false, targetKm, date, group, days, onSave, onDelete, easyHr }: SuggestionEditorProps) {
  const first = group[0];
  const evening = group.find((item) => item.slot === 'evening');
  const main = group.find((item) => item.slot !== 'evening') ?? first;
  const kind = first?.kind ?? 'easy';
  const [toDate, setToDate] = useState(date);
  const [split, setSplit] = useState<'single' | 'double'>(group.length > 1 ? 'double' : 'single');
  const [km, setKm] = useState(String(main?.km ?? 8));
  const [eveningKm, setEveningKm] = useState(String(evening?.km ?? 6));
  const initialTarget = first?.target ?? { mode: 'none' as const };
  const [mode, setMode] = useState<'none' | 'pace' | 'hr'>(initialTarget.mode);
  const [pace, setPace] = useState(initialTarget.mode === 'pace' ? formatPaceInput(initialTarget.paceSeconds) : '');
  const [hrLow, setHrLow] = useState(String(initialTarget.mode === 'hr' ? initialTarget.hrLow : (easyHr?.low ?? 150)));
  const [hrHigh, setHrHigh] = useState(String(initialTarget.mode === 'hr' ? initialTarget.hrHigh : (easyHr?.high ?? 155)));
  const [error, setError] = useState('');

  const dayOptions = useMemo(() => days.map((value) => ({ value, label: formatDayLabel(value) })), [days]);

  const save = () => {
    const mainKm = parseKmInput(km, 60);
    if (mainKm == null) { setError(t('Enter a distance in km')); return; }
    const eveningValue = split === 'double' ? parseKmInput(eveningKm, 60) : 0;
    if (eveningValue == null) { setError(t('Enter a distance in km')); return; }
    let target: AutofillTarget = { mode: 'none' };
    if (mode === 'none') {
      target = { mode: 'none' };
    } else if (mode === 'pace') {
      if (pace.trim()) {
        const seconds = parsePaceInput(pace);
        if (seconds == null) { setError(t('Enter a pace such as 5:35')); return; }
        target = { mode: 'pace', paceSeconds: seconds };
      }
    } else {
      const low = parseHrInput(hrLow);
      const high = parseHrInput(hrHigh);
      if (low == null || high == null || low > high) { setError(t('Enter a heart-rate range such as 150-155')); return; }
      target = { mode: 'hr', hrLow: low, hrHigh: high };
    }
    setError('');
    onSave({ fromDate: date, toDate, kind, split: kind === 'long' ? 'single' : split, km: mainKm, eveningKm: eveningValue, target });
  };

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="suggestion-editor">
      <div className="flex min-w-0 flex-col gap-0.5">
        {inSheet ? null : <span className="g-h3 break-words">{kind === 'long' ? t('Edit the long run') : t('Edit the suggested run')}</span>}
        <span className="g-small g-muted break-words">{athleteName} · {formatDayLabel(date)}</span>
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        <span className="g-field-label">{t('Day')}</span>
        <AppSelect value={toDate} onChange={setToDate} options={dayOptions} aria-label={t('Day')} searchable={false} data-testid="suggestion-day" />
      </div>

      {kind === 'easy' ? (
        <div className="flex min-w-0 flex-col gap-1">
          <span className="g-field-label">{t('Run split')}</span>
          <SegmentedControl
            ariaLabel={t('Run split')}
            value={split}
            onChange={setSplit}
            options={[
              { value: 'single', label: t('One run') },
              { value: 'double', label: t('Morning + evening') },
            ]}
          />
        </div>
      ) : null}

      <div className={`grid min-w-0 gap-2 ${split === 'double' && kind === 'easy' ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <KmStepper label={split === 'double' && kind === 'easy' ? t('Morning (km)') : t('Distance (km)')} value={km} onChange={setKm} />
        {split === 'double' && kind === 'easy' ? <KmStepper label={t('Evening (km)')} value={eveningKm} onChange={setEveningKm} /> : null}
      </div>

      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="g-field-label">{t('Target')}</span>
        <SegmentedControl
          ariaLabel={t('Target')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'none', label: t('No target') },
            { value: 'pace', label: t('Pace') },
            { value: 'hr', label: t('Heart rate') },
          ]}
        />
        {mode === 'none' ? null : mode === 'pace' ? (
          <input className="g-input g-num text-[16px]" dir="ltr" inputMode="numeric" placeholder="5:35" value={pace} onChange={(event) => setPace(event.target.value)} aria-label={t('Pace per km')} data-testid="suggestion-pace" />
        ) : (
          <div className="flex min-w-0 items-center gap-2" dir="ltr">
            <input className="g-input g-num min-w-0 text-center text-[16px]" inputMode="numeric" value={hrLow} onChange={(event) => setHrLow(event.target.value)} aria-label={t('Heart rate from')} />
            <span aria-hidden="true">-</span>
            <input className="g-input g-num min-w-0 text-center text-[16px]" inputMode="numeric" value={hrHigh} onChange={(event) => setHrHigh(event.target.value)} aria-label={t('Heart rate to')} />
          </div>
        )}
      </div>

      {error ? <p className="g-small m-0 text-missed" role="alert">{error}</p> : null}
      {targetKm != null ? <p className="g-small g-muted m-0">{t('The other runs of {name} will adjust to {target}', { name: athleteName, target: targetKm })}</p> : null}

      <div className="flex min-w-0 items-center justify-between gap-2">
        <button type="button" className="g-btn g-btn-sm g-btn-danger" onClick={onDelete}>{t('Delete')}</button>
        <button type="button" className="g-btn g-btn-sm g-btn-accent" onClick={save} data-testid="suggestion-save">{t('Save')}</button>
      </div>
    </div>
  );
}
