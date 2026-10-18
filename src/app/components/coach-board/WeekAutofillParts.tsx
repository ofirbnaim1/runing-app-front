import { useMemo, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { AlertTriangle, Check, Minus, Pencil, Plus } from 'lucide-react';
import type { WeekAutofillAthleteContext } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { AppSelect, GlassCard, SegmentedControl, ToneBadge } from '../glass';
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
  approvalBarText,
  ghostDetail,
  ghostLabel,
  parseHrInput,
  parseKmInput,
  qualityLine,
  warningText,
  type ApprovalSummary,
} from './week-autofill-view.ts';

// Pieces of the board's week autofill: ghost chips, the athlete's week summary (target, meter,
// approve), the suggestion editor, the rest-day block and the sticky approval bar.

const ltrIsolate = { unicodeBidi: 'isolate' as const };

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
      <span className="g-num t-small font-semibold leading-tight text-g-text">{label}</span>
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

export function WeekMeter({ targetKm, solidKm, suggestedKm }: { targetKm: number | null; solidKm: number; suggestedKm: number }) {
  const scale = Math.max(targetKm ?? 0, solidKm + suggestedKm, 1);
  const solid = Math.min(100, (solidKm / scale) * 100);
  const suggested = Math.min(100 - solid, (suggestedKm / scale) * 100);
  return (
    <div
      className="relative h-2 w-full min-w-0 overflow-hidden rounded-full bg-white/10"
      role="img"
      aria-label={t('{planned} of {target} planned, {suggested} suggested', { planned: Math.round(solidKm), target: Math.round(targetKm ?? 0), suggested: Math.round(suggestedKm) })}
      data-testid="week-meter"
    >
      <span className="absolute inset-y-0 rounded-full" style={{ insetInlineStart: 0, width: `${solid}%`, background: 'var(--g-planned)' }} />
      <span className="g-hatch-good absolute inset-y-0" style={{ insetInlineStart: `${solid}%`, width: `${suggested}%` }} />
    </div>
  );
}

// ---- editable target -------------------------------------------------------------------------------

export function TargetInline({ value, carried, onSave }: { value: number | null; carried: boolean; onSave: (km: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const start = () => { setDraft(value != null ? String(value) : ''); setEditing(true); };
  const commit = () => {
    const km = parseKmInput(draft);
    setEditing(false);
    if (km != null && km !== value) onSave(km);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') { event.preventDefault(); commit(); }
    if (event.key === 'Escape') { event.preventDefault(); setEditing(false); }
  };
  if (editing) {
    return (
      <input
        className="g-input !h-9 w-24 !px-2 text-[16px]"
        inputMode="decimal"
        autoFocus
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
        aria-label={t('Weekly target (km)')}
        data-testid="target-input"
      />
    );
  }
  return (
    <button
      type="button"
      className="inline-flex min-h-8 items-center gap-1 rounded-g-sm text-start t-small font-semibold text-g-text hover:text-g-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent [@media(pointer:coarse)]:min-h-11"
      onClick={start}
      title={carried ? t('Continues from the previous week') : t('Edit weekly target')}
      aria-label={value != null ? t('Weekly target {km}. Edit', { km: value }) : t('Set a weekly target')}
      data-testid="target-edit"
    >
      <span className="g-num">{value != null ? t('Target {km}', { km: value }) : t('Set a target')}</span>
      <Pencil className="h-3 w-3 shrink-0" aria-hidden="true" />
    </button>
  );
}

// ---- the athlete's week summary --------------------------------------------------------------------

export type AthleteWeekSummaryProps = {
  context: WeekAutofillAthleteContext | undefined;
  result: AutofillResult | undefined;
  /** Suggestions are shown (the toggle is on and not cancelled). */
  active: boolean;
  busy: boolean;
  rebalancing: boolean;
  onSaveTarget: (km: number) => void;
  onApprove: () => void;
  onToggleRebalance: () => void;
  /** Phone: the warnings are written out instead of sitting in a tooltip. */
  compact?: boolean;
};

export function AthleteWeekSummary({ context, result, active, busy, rebalancing, onSaveTarget, onApprove, onToggleRebalance, compact = false }: AthleteWeekSummaryProps) {
  if (!context || !result) return null;
  const warnings = result.warnings.map((item) => warningText(item.code));
  const hasSuggestions = active && result.suggestions.length > 0;
  const extension = active && !hasSuggestions ? result.extension : null;
  const solid = result.plannedQualityKm + result.plannedAutofillKm + result.unplannedKm;
  return (
    <div className="mt-1 flex min-w-0 flex-col gap-1" data-testid="athlete-week-summary">
      <TargetInline value={result.targetKm} carried={context.targetIsCarried} onSave={onSaveTarget} />
      {result.targetKm != null ? (
        <>
          <WeekMeter targetKm={result.targetKm} solidKm={solid} suggestedKm={active ? result.suggestedKm + (extension ? extension.toKm - extension.fromKm : 0) : 0} />
          <span className="g-num t-caption text-g-text-2">{qualityLine({ ...result, suggestedKm: active ? result.suggestedKm : 0 })}</span>
        </>
      ) : null}
      {context.targetIsCarried && result.targetKm != null ? <span className="t-caption text-g-muted">{t('Continues from the previous week')}</span> : null}
      {warnings.length > 0 && active ? (
        compact ? (
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0" data-testid="autofill-warnings">
            {warnings.map((text) => (
              <li key={text} className="flex items-start gap-1 t-caption text-partial"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{text}</span></li>
            ))}
          </ul>
        ) : (
          <span className="inline-flex" title={warnings.join('\n')}>
            <ToneBadge tone="partial" plain title={warnings.join('\n')} className="max-w-full">
              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="sr-only">{warnings.join('. ')}</span>
              <span aria-hidden="true">{t('Warning')}</span>
            </ToneBadge>
          </span>
        )
      ) : null}
      {result.unbalanced ? (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5" data-testid="unbalanced-row">
          <ToneBadge tone="partial" plain>{t('The week is not balanced')}</ToneBadge>
          <button type="button" className="g-btn g-btn-sm" aria-pressed={rebalancing} onClick={onToggleRebalance} data-testid="rebalance">
            {rebalancing ? t('Cancel rebalance') : t('Rebalance')}
          </button>
        </div>
      ) : null}
      {extension ? (
        <div className="flex min-w-0 flex-col gap-1" data-testid="extension-row">
          <span className="g-num t-caption min-w-0 break-words text-g-text-2">
            {t(extension.kind === 'long' ? 'Extend the long run of {day} from {from} to {to} km' : 'Extend the run of {day} from {from} to {to} km', {
              day: formatDayLabel(extension.date),
              from: extension.fromKm,
              to: extension.toKm,
            })}
            {extension.sent ? ` · ${t('updated on the watch too')}` : ''}
          </span>
          <button type="button" className="g-btn g-btn-sm g-btn-accent self-start" disabled={busy} onClick={onApprove} data-testid="approve-extension">
            <Check aria-hidden="true" />
            {t('Extend the run')}
          </button>
        </div>
      ) : null}
      {hasSuggestions ? (
        <button type="button" className="g-btn g-btn-sm g-btn-accent self-start" disabled={busy} onClick={onApprove} data-testid="approve-row">
          <Check aria-hidden="true" />
          {compact ? t('Approve week') : t('Approve')}
        </button>
      ) : null}
    </div>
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
};

export function SuggestionEditor({ athleteName, inSheet = false, targetKm, date, group, days, onSave, onDelete }: SuggestionEditorProps) {
  const first = group[0];
  const evening = group.find((item) => item.slot === 'evening');
  const main = group.find((item) => item.slot !== 'evening') ?? first;
  const kind = first?.kind ?? 'easy';
  const [toDate, setToDate] = useState(date);
  const [split, setSplit] = useState<'single' | 'double'>(group.length > 1 ? 'double' : 'single');
  const [km, setKm] = useState(String(main?.km ?? 8));
  const [eveningKm, setEveningKm] = useState(String(evening?.km ?? 6));
  const initialTarget = first?.target ?? { mode: 'none' as const };
  const [mode, setMode] = useState<'pace' | 'hr'>(initialTarget.mode === 'hr' ? 'hr' : 'pace');
  const [pace, setPace] = useState(initialTarget.mode === 'pace' ? formatPaceInput(initialTarget.paceSeconds) : '');
  const [hrLow, setHrLow] = useState(String(initialTarget.mode === 'hr' ? initialTarget.hrLow : 150));
  const [hrHigh, setHrHigh] = useState(String(initialTarget.mode === 'hr' ? initialTarget.hrHigh : 155));
  const [error, setError] = useState('');

  const dayOptions = useMemo(() => days.map((value) => ({ value, label: formatDayLabel(value) })), [days]);

  const save = () => {
    const mainKm = parseKmInput(km, 60);
    if (mainKm == null) { setError(t('Enter a distance in km')); return; }
    const eveningValue = split === 'double' ? parseKmInput(eveningKm, 60) : 0;
    if (eveningValue == null) { setError(t('Enter a distance in km')); return; }
    let target: AutofillTarget = { mode: 'none' };
    if (mode === 'pace') {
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
            { value: 'pace', label: t('Pace') },
            { value: 'hr', label: t('Heart rate') },
          ]}
        />
        {mode === 'pace' ? (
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

// ---- the approval bar ------------------------------------------------------------------------------

export function ApproveBar({
  summary,
  groupScope,
  busy,
  onCancel,
  onApprove,
}: {
  summary: ApprovalSummary;
  groupScope: boolean;
  busy: boolean;
  onCancel: () => void;
  onApprove: () => void;
}) {
  if (summary.withSuggestions.length === 0) return null;
  return (
    <GlassCard
      padding="sm"
      className="sticky bottom-3 z-30 flex min-w-0 flex-wrap items-center justify-between gap-3"
      data-testid="approve-bar"
      role="region"
      aria-label={t('Approve suggestions')}
    >
      <span className="g-num min-w-0 break-words font-semibold text-g-text">{approvalBarText(summary)}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button type="button" className="g-btn" onClick={onCancel} data-testid="cancel-suggestions">{t('Cancel suggestions')}</button>
        <button type="button" className="g-btn g-btn-accent" disabled={busy || summary.approvable.length === 0} onClick={onApprove} data-testid="approve-all">
          <Check aria-hidden="true" />
          {groupScope ? t('Approve group') : t('Approve all suggestions')}
        </button>
      </div>
    </GlassCard>
  );
}
