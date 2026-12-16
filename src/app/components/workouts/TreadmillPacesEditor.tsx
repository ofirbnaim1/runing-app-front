// Treadmill paces typed by the athlete (owner 2026-12-09, sketch v2 approved; Michael Bondovsky was the first case).
// A wrist watch misreads distance on a treadmill, so on a treadmill run the athlete can type what the treadmill showed:
// a speed per segment, or only the total. The coach sees the tag and the treadmill / watch switch, never the editor.
// The score, weekly km and lists follow the typed paces once saved (owner 2026-12-09, phase 2).
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Pencil, Plus } from 'lucide-react';
import type { ManualSplitsDto, SaveManualSplitsRequestDto, WorkoutLapDto } from '../../api/contracts';
import { clearMyManualSplits, saveMyManualSplits } from '../../api/runcompare';
import type { StepBlock } from '../../utils/plannedVsActualSummary';
import {
  clockOf, formatSpeed, gapText, parseSpeed, savedTotalKm, segmentsRequest, segmentsTotalKm, stepSpeed, totalFactor, totalRequest,
  treadmillGroups, watchTotalKm, type SpeedUnit, type TreadmillGroup, type TreadmillSegment,
} from '../../utils/treadmillSplits.ts';
import { ChoiceChips, GroupedSection, SegmentedControl, ToneBadge } from '../glass';
import { BottomSheet } from '../ui/bottom-sheet';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';

export type TreadmillView = 'treadmill' | 'watch';

export type TreadmillState = {
  activityId: string;
  /** The athlete edits; the coach only switches the view. */
  canEdit: boolean;
  manual: ManualSplitsDto | null;
  view: TreadmillView;
  onView: (view: TreadmillView) => void;
  /** Reloads the run after a save or a revert. */
  onChanged: () => Promise<void> | void;
  laps: ReadonlyArray<WorkoutLapDto>;
  workoutName: string | null;
  /** Home's "treadmill pace calibration" opens the run with the sheet already open (once). */
  autoOpen?: boolean;
  onAutoOpened?: () => void;
};

type Method = 'segments' | 'total';

const LTR = ({ children }: { children: ReactNode }) => <bdi dir="ltr">{children}</bdi>;

/** The main block's title: the workout code's middle part when there is one main block ("5×(1.5K+90s)"). */
function groupsOf(blocks: ReadonlyArray<StepBlock> | null | undefined, laps: ReadonlyArray<WorkoutLapDto>, manual: ManualSplitsDto | null, workoutName: string | null): TreadmillGroup[] {
  const groups = treadmillGroups(blocks, laps, manual, (count, block) => {
    if (!block.splitLabel) return t('Rep {n}', { n: count });
    if (count <= 1) return block.splitLabel;
    // "5×1 ק"מ": the N×M run is isolated LTR, or an RTL line reads it "1×5".
    const [, number = '', unit = block.splitLabel] = block.splitLabel.match(/^([\d.,:]+)(.*)$/) ?? [];
    return `⁦${count}×${number}⁩${unit}`;
  });
  const mains = groups.filter((group) => group.key.startsWith('main-'));
  const parts = (workoutName ?? '').split('·').map((part) => part.trim()).filter(Boolean);
  if (mains.length === 1 && parts.length >= 3) mains[0].title = parts.slice(1, -1).join(' · ');
  return groups;
}

const speedOfWatch = (segment: TreadmillSegment) => (segment.watchKm > 0 ? segment.watchKm / (segment.seconds / 3600) : 10);

export function TreadmillPaces({ state, blocks }: { state: TreadmillState; blocks?: ReadonlyArray<StepBlock> | null }) {
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const saved = state.manual != null && state.manual.laps.length > 0;

  // Opened from Home: the sheet is up as the run loads, only for the athlete and only while nothing was typed.
  useEffect(() => {
    if (!state.autoOpen || !state.canEdit || saved) return;
    setOpen(true);
    state.onAutoOpened?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.autoOpen]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const revert = async () => {
    await clearMyManualSplits(state.activityId);
    state.onView('treadmill');
    await state.onChanged();
    setOpen(false);
  };

  return (
    <>
      <div className="g-tm-controls" data-testid="treadmill-controls">
        {saved ? (
          <>
            <ToneBadge tone="brand" plain>{t('From the treadmill')}</ToneBadge>
            <SegmentedControl
              className="g-seg-mini"
              ariaLabel={t('Show the distances of')}
              value={state.view}
              onChange={state.onView}
              options={[{ value: 'treadmill', label: t('Treadmill') }, { value: 'watch', label: t('Watch') }]}
            />
            {state.canEdit ? (
              <span className="g-tm-links">
                <button type="button" className="g-link" onClick={() => setOpen(true)} data-testid="treadmill-edit">{t('Edit')}</button>
                <span aria-hidden="true">·</span>
                <button type="button" className="g-link" onClick={() => void revert()} data-testid="treadmill-revert">{t('Back to the watch data')}</button>
              </span>
            ) : null}
          </>
        ) : state.canEdit ? (
          <button type="button" className="g-meta-action g-tm-open" onClick={() => setOpen(true)} data-testid="treadmill-open">
            <Pencil aria-hidden="true" className="h-4 w-4" />
            {t('Treadmill pace calibration')}
          </button>
        ) : null}
      </div>
      {state.canEdit ? (
        <TreadmillEditor
          open={open}
          onOpenChange={setOpen}
          state={state}
          blocks={blocks}
          onSaved={() => setToast(t('Paces updated'))}
          onRevert={revert}
        />
      ) : null}
      {/* On the page, not in the card: a glass card's blur makes it the frame of anything fixed inside it. */}
      {toast && typeof document !== 'undefined' ? createPortal(
        <span role="status" className="g-toast-pill g-tm-toast" data-testid="treadmill-toast">{toast}</span>,
        document.body,
      ) : null}
    </>
  );
}

type EditorProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: TreadmillState;
  blocks?: ReadonlyArray<StepBlock> | null;
  onSaved: () => void;
  onRevert: () => Promise<void>;
};

export function TreadmillEditor({ open, onOpenChange, state, blocks, onSaved, onRevert }: EditorProps) {
  const { laps, manual } = state;
  const groups = useMemo(() => groupsOf(blocks, laps, manual, state.workoutName), [blocks, laps, manual, state.workoutName]);
  const watchKm = useMemo(() => watchTotalKm(laps, manual), [laps, manual]);
  const [method, setMethod] = useState<Method>('segments');
  const [unit, setUnit] = useState<SpeedUnit>('kmh');
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [totalText, setTotalText] = useState('');
  const [recoveriesOpen, setRecoveriesOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Every opening starts from what is saved.
  useEffect(() => {
    if (!open) return;
    const next: Record<string, string> = {};
    for (const segment of groups.flatMap((group) => group.segments)) {
      next[segment.key] = segment.savedSpeed != null ? formatSpeed(segment.savedSpeed, 'kmh') : '';
    }
    setTexts(next);
    setUnit('kmh');
    setMethod('segments');
    setTotalText((savedTotalKm(laps, manual) ?? watchKm).toFixed(2));
    setRecoveriesOpen(groups.some((group) => group.optional && group.segments.some((segment) => segment.savedSpeed != null)));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const speeds = useMemo(() => {
    const out: Record<string, number | null> = {};
    for (const [key, text] of Object.entries(texts)) out[key] = parseSpeed(text, unit);
    return out;
  }, [texts, unit]);
  const invalidKeys = Object.entries(texts).filter(([key, text]) => text.trim() !== '' && speeds[key] == null).map(([key]) => key);

  const typedTotal = Number(totalText.replace(',', '.'));
  const factor = totalText.trim() && Number.isFinite(typedTotal) ? totalFactor(typedTotal, laps, manual) : null;

  const changeUnit = (next: SpeedUnit) => {
    if (next === unit) return;
    setTexts((current) => Object.fromEntries(Object.entries(current).map(([key, text]) => {
      const speed = parseSpeed(text, unit);
      return [key, speed != null ? formatSpeed(speed, next) : text];
    })));
    setUnit(next);
  };

  const step = (segment: TreadmillSegment, direction: 1 | -1) => {
    const next = stepSpeed(speeds[segment.key] ?? null, unit, direction, speedOfWatch(segment));
    setTexts((current) => ({ ...current, [segment.key]: formatSpeed(next, unit) }));
  };

  const fillGroup = (group: TreadmillGroup) => {
    const source = group.segments.find((segment) => speeds[segment.key] != null);
    if (!source) return;
    const text = texts[source.key];
    setTexts((current) => ({ ...current, ...Object.fromEntries(group.segments.map((segment) => [segment.key, text])) }));
  };

  const stepTotal = (direction: 1 | -1) => {
    const base = Number.isFinite(typedTotal) && totalText.trim() ? typedTotal : watchKm;
    setTotalText(Math.max(0, base + direction * 0.01).toFixed(2));
  };

  const request: SaveManualSplitsRequestDto | null = method === 'total'
    ? (factor != null ? totalRequest(factor, laps, manual) : null)
    : (invalidKeys.length === 0 ? segmentsRequest(groups, speeds) : null);
  const canSave = !saving && request != null && (request.laps.length > 0 || manual != null);
  const segmentsKm = invalidKeys.length === 0 ? segmentsTotalKm(groups, speeds, laps, manual) : null;

  const save = async () => {
    if (!request) return;
    setSaving(true);
    setError(null);
    try {
      if (request.laps.length === 0) await clearMyManualSplits(state.activityId);
      else await saveMyManualSplits(state.activityId, request);
      state.onView('treadmill');
      await state.onChanged();
      onOpenChange(false);
      if (request.laps.length > 0) onSaved();
    } catch {
      setError(t('The paces could not be saved. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const unitLabel = unit === 'kmh' ? t('km/h') : t('min/km');
  const reps = groups.flatMap((group) => group.segments).filter((segment) => segment.isRep);

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('Treadmill paces')}
      size="md"
      side
      dismissible={!saving}
      data-testid="treadmill-sheet"
      footer={(
        <>
          <button type="button" className="g-btn" onClick={() => onOpenChange(false)} disabled={saving}>{t('Cancel')}</button>
          <button type="button" className="g-btn g-btn-accent" onClick={() => void save()} disabled={!canSave} data-testid="treadmill-save">{saving ? t('Saving...') : t('Save')}</button>
        </>
      )}
    >
      <div className="g-glist-stack g-tm-body">
        <div className="g-tm-choices">
          <ChoiceChips<Method>
            ariaLabel={t('Entry method')}
            value={method}
            onChange={setMethod}
            options={[{ value: 'segments', label: t('Per segment') }, { value: 'total', label: t('Total only') }]}
          />
          {method === 'segments' ? (
            <ChoiceChips<SpeedUnit>
              ariaLabel={t('Unit')}
              value={unit}
              onChange={changeUnit}
              options={[{ value: 'kmh', label: t('km/h') }, { value: 'pace', label: t('min/km') }]}
            />
          ) : null}
        </div>

        {method === 'total' ? (
          <GroupedSection data-testid="treadmill-total">
            <div className="g-tm-row">
              <div className="g-tm-name">{t('The distance the treadmill showed')}</div>
              <Stepper
                value={totalText}
                onChange={setTotalText}
                onStep={stepTotal}
                unit={t('km')}
                label={t('The distance the treadmill showed')}
                invalid={totalText.trim() !== '' && factor == null}
                testId="treadmill-total-input"
              />
            </div>
            <div className="g-tm-total-notes">
              {factor != null ? (
                <>
                  <p className="m-0">{t('The watch measured {km} km. Every segment grows by {factor}', { km: '⁨' + watchKm.toFixed(2) + '⁩', factor: '⁨' + factor.toFixed(3) + '⁩' })}</p>
                  {reps.map((segment) => {
                    const km = segment.watchKm * factor;
                    const pace = segment.seconds / km;
                    const gap = gapText(pace, segment.target);
                    return (
                      <p key={segment.key} className="m-0 g-tm-preview">
                        {segment.name}: <LTR>{km.toFixed(2)}</LTR> {t('km')} · <LTR>{clockOf(pace)}</LTR>
                        {gap ? <> · <span className={`g-tm-gap g-tm-gap-${gap.tone} whitespace-nowrap`}>{gap.text}</span></> : null}
                      </p>
                    );
                  })}
                </>
              ) : (
                <p className="m-0 g-tm-error" role="alert">{t('This total does not fit the run')}</p>
              )}
            </div>
          </GroupedSection>
        ) : (
          groups.map((group) => {
            const shown = !group.optional || recoveriesOpen;
            const filled = group.segments.some((segment) => speeds[segment.key] != null);
            return (
              <section key={group.key} className="g-tm-group" data-testid={`treadmill-group-${group.key}`}>
                <div className="g-tm-group-head">
                  {group.optional ? (
                    <button type="button" className="g-tm-fold" aria-expanded={shown} onClick={() => setRecoveriesOpen((current) => !current)}>
                      <span aria-hidden="true">{shown ? '▾' : '◂'}</span> <bdi>{group.title}</bdi>
                    </button>
                  ) : (
                    <h3 className="g-tm-group-title"><bdi>{group.title}</bdi></h3>
                  )}
                  {shown && filled && group.segments.length > 1 ? (
                    <button type="button" className="g-tm-chip" onClick={() => fillGroup(group)}>{t('Same value for all')}</button>
                  ) : group.optional ? (
                    <span className="g-tm-optional">{t('Optional')}</span>
                  ) : null}
                </div>
                {shown ? (
                  <div className="g-milky g-glist">
                    {group.segments.map((segment) => (
                      <SegmentRow
                        key={segment.key}
                        segment={segment}
                        text={texts[segment.key] ?? ''}
                        speed={speeds[segment.key] ?? null}
                        unit={unit}
                        unitLabel={unitLabel}
                        onChange={(text) => setTexts((current) => ({ ...current, [segment.key]: text }))}
                        onStep={(direction) => step(segment, direction)}
                      />
                    ))}
                  </div>
                ) : null}
              </section>
            );
          })
        )}

        {method === 'segments' && segmentsKm != null ? (
          <p className="m-0 g-tm-sum" data-testid="treadmill-segments-total">
            {t('By your paces: {km} km', { km: '⁨' + segmentsKm.toFixed(2) + '⁩' })}
          </p>
        ) : null}

        {error ? <p className="m-0 g-tm-error" role="alert">{error}</p> : null}
        {manual ? (
          <button type="button" className="g-link g-tm-revert" onClick={() => void onRevert()} disabled={saving} data-testid="treadmill-sheet-revert">
            {t('Back to the watch data')}
          </button>
        ) : null}
      </div>
    </BottomSheet>
  );
}

function SegmentRow({ segment, text, speed, unit, unitLabel, onChange, onStep }: {
  segment: TreadmillSegment; text: string; speed: number | null; unit: SpeedUnit; unitLabel: string;
  onChange: (text: string) => void; onStep: (direction: 1 | -1) => void;
}) {
  const invalid = text.trim() !== '' && speed == null;
  let result: ReactNode;
  if (invalid) {
    result = <span className="g-tm-error">{unit === 'kmh' ? t('Speed between 3 and 30 km/h') : t('Pace between 2:00 and 20:00')}</span>;
  } else if (speed != null) {
    const km = speed * segment.seconds / 3600;
    const pace = 3600 / speed;
    const gap = segment.isRep ? gapText(pace, segment.target) : null;
    result = (
      <>
        <LTR>{km.toFixed(2)}</LTR> {t('km')} · <LTR>{clockOf(pace)}</LTR>
        {gap ? <span className={`g-tm-gap g-tm-gap-${gap.tone} block`}>{gap.text}</span> : null}
      </>
    );
  } else {
    const pace = segment.watchKm > 0 ? segment.seconds / segment.watchKm : null;
    result = (
      <span className="g-tm-watch">
        {t('From the watch: {km} km · {pace}', { km: '⁨' + segment.watchKm.toFixed(2) + '⁩', pace: '⁨' + (pace ? clockOf(pace) : '—') + '⁩' })}
      </span>
    );
  }
  return (
    <div className="g-tm-row" data-testid={`treadmill-row-${segment.key}`}>
      <div className="min-w-0">
        <div className="g-tm-name"><bdi>{segment.name}</bdi></div>
        <div className="g-tm-meta">{t('Time {time}', { time: '⁨' + clockOf(segment.seconds) + '⁩' })}</div>
        <div className="g-tm-result">{result}</div>
      </div>
      <Stepper value={text} onChange={onChange} onStep={onStep} unit={unitLabel} label={segment.name} invalid={invalid} placeholder={unit === 'kmh' ? '—' : '-:--'} />
    </div>
  );
}

function Stepper({ value, onChange, onStep, unit, label, invalid, placeholder, testId }: {
  value: string; onChange: (value: string) => void; onStep: (direction: 1 | -1) => void; unit: string; label: string;
  invalid: boolean; placeholder?: string; testId?: string;
}) {
  return (
    <div className="g-tm-stepper">
      <button type="button" className="g-tm-step" aria-label={`${t('Raise')} · ${label}`} onClick={() => onStep(1)}><Plus aria-hidden="true" /></button>
      <input
        className={cn('g-glist-input g-tm-input', invalid && 'g-tm-input-bad')}
        inputMode="decimal"
        dir="ltr"
        value={value}
        placeholder={placeholder}
        aria-label={label}
        aria-invalid={invalid || undefined}
        onChange={(event) => onChange(event.target.value)}
        data-testid={testId}
      />
      <button type="button" className="g-tm-step" aria-label={`${t('Lower')} · ${label}`} onClick={() => onStep(-1)}><Minus aria-hidden="true" /></button>
      <span className="g-glist-unit">{unit}</span>
    </div>
  );
}
