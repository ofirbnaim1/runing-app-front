import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Copy, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { WorkoutStep } from '../../api/planning-contracts';
import { cloneStepWithNewKeys, formatPace, generateStepKey } from './workout-step-utils';
import { commitDraftNumber, parseDraftNumberChange, resolveStepDurationValue } from './editable-number';
import {
  COACH_EFFORT_OPTIONS,
  normalizeCoachEffortLevel,
  type CoachEffortLevel,
} from './effort-options';
import { cn } from '../ui/utils';
import { ltr, t, tk } from '../../i18n/i18n.ts';
import { formatStepTypeTitle, formatValueWithUnit } from './step-labels';
import { formatVdotTargetLabel, isVdotTarget, VDOT_TARGET_OPTIONS, type VdotTarget } from './vdot-targets';
import { classifyStepIntensity, formatVdotZoneChip, type StepIntensity } from './builder-structure';
import {
  MIN_REPEAT_COUNT,
  createDefaultRepeatBlock,
  describeRepeatBlock,
  normalizeRepeatCount,
  readRepeatQuickFields,
  setRepeatChildDuration,
  setRepeatCount,
  type RepeatQuickField,
} from './repeat-block';
import { GLOSSARY } from '../../copy/glossary';

const STEP_TYPES = ['warmup', 'run', 'recover', 'rest', 'cooldown', 'repeat'] as const;
const CHILD_STEP_TYPES = ['warmup', 'run', 'recover', 'rest', 'cooldown'] as const;
const ADVANCEMENT_TYPES = ['automatic', 'lap_button_press'] as const;
const DURATION_KINDS = ['time', 'distance'] as const;
const TIME_DURATION_UNITS = ['seconds', 'minutes'] as const;
const DISTANCE_DURATION_UNITS = ['meters', 'km'] as const;

type TargetMode =
  | 'none'
  | 'custom_pace'
  | 'pace_offset'
  | 'pace_intensity_percent'
  | 'hr_intensity_percent'
  | 'heart_rate_bpm'
  | 'vdot'
  | 'effort'
  | 'legacy_text';

type TargetState = {
  mode: TargetMode;
  customPaceMinutes: number;
  customPaceSeconds: number;
  paceOffsetSeconds: number;
  paceDirection: 'faster' | 'slower';
  paceIntensityPercent: number;
  hrIntensityPercent: number;
  heartRateBpm: number;
  heartRateMin: number;
  heartRateMax: number;
  useHeartRateRange: boolean;
  vdotTarget: VdotTarget;
  effortLevel: CoachEffortLevel;
  legacyText: string;
};

function durationUnitOptions(durationKind: string) {
  if (durationKind === 'time') return TIME_DURATION_UNITS;
  if (durationKind === 'distance') return DISTANCE_DURATION_UNITS;
  return [] as readonly string[];
}

function normalizeDurationUnit(durationKind: string, durationUnit: string) {
  const options = durationUnitOptions(durationKind);
  if (options.length === 0) {
    return durationUnit || '';
  }
  return options.includes(durationUnit as (typeof options)[number]) ? durationUnit : options[0];
}

function createStep(partial?: Partial<WorkoutStep>): WorkoutStep {
  const durationKind = partial?.durationKind ?? 'time';
  const hasExplicitDurationValue = partial ? Object.prototype.hasOwnProperty.call(partial, 'durationValue') : false;
  return {
    stepKey: partial?.stepKey ?? generateStepKey(partial?.stepType),
    stepType: partial?.stepType ?? 'run',
    advancementType: partial?.advancementType ?? 'automatic',
    durationKind,
    durationValue: resolveStepDurationValue(partial?.durationValue, hasExplicitDurationValue),
    durationUnit: normalizeDurationUnit(durationKind, partial?.durationUnit ?? 'seconds'),
    plannedNotes: partial?.plannedNotes ?? '',
    repeatCount: partial?.repeatCount ?? null,
    children: partial?.children ?? [],
  };
}

function normalizeForEditor(step: WorkoutStep): WorkoutStep {
  return createStep({
    ...step,
    children: (step.children ?? []).map((child) => createStep(child)),
  });
}

function defaultTargetState(mode: TargetMode = 'none'): TargetState {
  return {
    mode,
    customPaceMinutes: 3,
    customPaceSeconds: 10,
    paceOffsetSeconds: 10,
    paceDirection: 'faster',
    paceIntensityPercent: 90,
    hrIntensityPercent: 85,
    heartRateBpm: 150,
    heartRateMin: 145,
    heartRateMax: 155,
    useHeartRateRange: false,
    vdotTarget: 'vdot_easy',
    effortLevel: 'easy',
    legacyText: '',
  };
}

function parseTarget(plannedNotes: string): TargetState {
  const value = (plannedNotes || '').trim();
  if (!value) return defaultTargetState('none');

  const fixedPaceMatch = value.match(/^(\d{1,2}):([0-5]\d)(?::\d{2})?(?:\s*\/km)?$/i);
  if (fixedPaceMatch) {
    return {
      ...defaultTargetState('custom_pace'),
      customPaceMinutes: Number(fixedPaceMatch[1]),
      customPaceSeconds: Number(fixedPaceMatch[2]),
    };
  }

  const paceOffsetMatch = value.match(/^pace\s*([+-])\s*(\d+)\s*s$/i);
  if (paceOffsetMatch) {
    return {
      ...defaultTargetState('pace_offset'),
      paceOffsetSeconds: Number(paceOffsetMatch[2]),
      paceDirection: paceOffsetMatch[1] === '-' ? 'faster' : 'slower',
    };
  }

  const paceIntensityMatch = value.match(/^(\d+(?:\.\d+)?)\s*%\s*(easier|slower|harder|faster)$/i);
  if (paceIntensityMatch) {
    const direction = paceIntensityMatch[2].toLowerCase();
    const delta = Number(paceIntensityMatch[1]);
    const intensity = direction === 'easier' || direction === 'slower' ? 100 - delta : 100 + delta;
    return {
      ...defaultTargetState('pace_intensity_percent'),
      paceIntensityPercent: Math.max(0, intensity),
    };
  }

  const hrIntensityMatch = value.match(/^(?:(\d+(?:\.\d+)?)\s*%\s*hr|hr\s*(\d+(?:\.\d+)?)\s*%)$/i);
  if (hrIntensityMatch) {
    const percent = Number(hrIntensityMatch[1] || hrIntensityMatch[2]);
    return {
      ...defaultTargetState('hr_intensity_percent'),
      hrIntensityPercent: percent,
    };
  }

  const hrRangeMatch = value.match(/^hr\s*(\d{2,3})\s*-\s*(\d{2,3})\s*bpm$/i);
  if (hrRangeMatch) {
    return {
      ...defaultTargetState('heart_rate_bpm'),
      useHeartRateRange: true,
      heartRateMin: Number(hrRangeMatch[1]),
      heartRateMax: Number(hrRangeMatch[2]),
      heartRateBpm: Number(hrRangeMatch[1]),
    };
  }

  const hrBpmMatch = value.match(/^hr\s*(\d{2,3})\s*bpm$/i);
  if (hrBpmMatch) {
    return {
      ...defaultTargetState('heart_rate_bpm'),
      useHeartRateRange: false,
      heartRateBpm: Number(hrBpmMatch[1]),
    };
  }

  const effortLevel = normalizeCoachEffortLevel(value);
  if (effortLevel) {
    return {
      ...defaultTargetState('effort'),
      effortLevel,
    };
  }

  if (isVdotTarget(value)) {
    return {
      ...defaultTargetState('vdot'),
      vdotTarget: value.toLowerCase() as VdotTarget,
    };
  }

  return {
    ...defaultTargetState('legacy_text'),
    legacyText: value,
  };
}

function formatTarget(target: TargetState): string {
  if (target.mode === 'none') return '';
  if (target.mode === 'custom_pace') {
    const minutes = Math.max(0, Math.floor(Number.isFinite(target.customPaceMinutes) ? target.customPaceMinutes : 0));
    const seconds = Math.max(
      0,
      Math.min(59, Math.floor(Number.isFinite(target.customPaceSeconds) ? target.customPaceSeconds : 0)),
    );
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  }
  if (target.mode === 'pace_offset') {
    const sign = target.paceDirection === 'faster' ? '-' : '+';
    return `pace ${sign}${Math.max(0, Math.floor(target.paceOffsetSeconds))}s`;
  }
  if (target.mode === 'pace_intensity_percent') {
    const intensity = Math.max(0, target.paceIntensityPercent);
    if (intensity === 100) return '0% faster';
    if (intensity < 100) return `${(100 - intensity).toString()}% easier`;
    return `${(intensity - 100).toString()}% faster`;
  }
  if (target.mode === 'hr_intensity_percent') {
    return `hr ${Math.max(0, target.hrIntensityPercent)}%`;
  }
  if (target.mode === 'heart_rate_bpm') {
    if (target.useHeartRateRange) {
      const min = Math.max(1, Math.floor(target.heartRateMin));
      const max = Math.max(min, Math.floor(target.heartRateMax));
      return `hr ${min}-${max} bpm`;
    }
    return `hr ${Math.max(1, Math.floor(target.heartRateBpm))} bpm`;
  }
  if (target.mode === 'vdot') return target.vdotTarget;
  if (target.mode === 'effort') return target.effortLevel;
  return target.legacyText.trim();
}

function summarizeDuration(step: WorkoutStep) {
  if (step.stepType === 'repeat') {
    return t('Repeat x{count}', { count: step.repeatCount ?? 2 });
  }
  if (step.advancementType === 'lap_button_press') {
    return t('Lap button press');
  }
  if (step.durationValue == null || Number.isNaN(step.durationValue)) {
    return t('No duration');
  }
  return formatValueWithUnit(step.durationValue, step.durationUnit);
}

function summarizeTarget(plannedNotes: string) {
  const target = parseTarget(plannedNotes);
  switch (target.mode) {
    case 'none':
      return t('No target');
    case 'custom_pace':
      return formatPace(target.customPaceMinutes * 60 + target.customPaceSeconds);
    case 'pace_offset':
      return t('pace {offset}', { offset: ltr(`${target.paceDirection === 'faster' ? '-' : '+'}${target.paceOffsetSeconds}s`) });
    case 'pace_intensity_percent':
      return t('Pace intensity {percent}%', { percent: target.paceIntensityPercent });
    case 'hr_intensity_percent':
      return t('HR intensity {percent}%', { percent: target.hrIntensityPercent });
    case 'heart_rate_bpm':
      return target.useHeartRateRange
        ? t('HR {low}-{high} bpm', { low: target.heartRateMin, high: target.heartRateMax })
        : t('HR {value} bpm', { value: target.heartRateBpm });
    case 'vdot':
      return t('VDOT {label}', { label: formatVdotTargetLabel(target.vdotTarget) });
    case 'effort':
      return t(COACH_EFFORT_OPTIONS.find((option) => option.value === target.effortLevel)?.label ?? 'Easy');
    default:
      return target.legacyText || t('Legacy target');
  }
}


const STEP_TYPE_LABELS: Record<string, string> = {
  warmup: tk('Warm-up'),
  run: tk('Run'),
  recover: tk('Recover'),
  rest: tk('Rest'),
  cooldown: tk('Cool-down'),
  repeat: tk('Repeat block'),
};

const ADVANCEMENT_LABELS: Record<string, string> = {
  automatic: tk('Automatic'),
  lap_button_press: tk('Lap button press'),
};

const DURATION_KIND_LABELS: Record<string, string> = {
  time: GLOSSARY.duration,
  distance: tk('Distance'),
};

const DURATION_UNIT_LABELS: Record<string, string> = {
  seconds: tk('Seconds'),
  minutes: tk('Minutes'),
  meters: tk('Meters'),
  km: tk('km'),
};

const FIELD_CONTROL_CLASS = 'g-input h-11 text-base md:text-[13.5px]';

function optionLabel(labels: Record<string, string>, value: string) {
  return labels[value] ? t(labels[value]) : value;
}

function quickFieldAriaLabel(role: 'Run' | 'Recovery', field: RepeatQuickField, label: string) {
  const isDistance = field.unitLabel === t('m') || field.unitLabel === t('km');
  if (role === 'Run') {
    return isDistance
      ? t('Run distance ({unit}), {label}', { unit: field.unitLabel, label })
      : t('Run time ({unit}), {label}', { unit: field.unitLabel, label });
  }
  return isDistance
    ? t('Recovery distance ({unit}), {label}', { unit: field.unitLabel, label })
    : t('Recovery time ({unit}), {label}', { unit: field.unitLabel, label });
}

function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn('g-field', className)}>
      <span className="g-field-label">{label}</span>
      {children}
    </label>
  );
}

type BasicWorkoutStepEditorProps = {
  steps: WorkoutStep[];
  onChange: (steps: WorkoutStep[]) => void;
};

type TargetEditorProps = {
  value: string;
  onChange: (nextValue: string) => void;
};

type EditableNumberInputProps = {
  value: number | null;
  onChange: (nextValue: number | null) => void;
  onBlurValue?: (nextValue: number | null) => number | null;
  min?: string;
  max?: string;
  step?: string;
  placeholder?: string;
  className?: string;
  /** For inputs without a visible <label>, e.g. the inline repeat fields. */
  ariaLabel?: string;
};

function EditableNumberInput({
  value,
  onChange,
  onBlurValue,
  min,
  max,
  step,
  placeholder,
  className,
  ariaLabel,
}: EditableNumberInputProps) {
  const [draftValue, setDraftValue] = useState(value == null ? '' : String(value));

  useEffect(() => {
    const nextValue = value == null ? '' : String(value);
    setDraftValue((current) => (current === nextValue ? current : nextValue));
  }, [value]);

  const commit = (rawValue: string) => {
    const next = commitDraftNumber(rawValue, onBlurValue);
    setDraftValue(next.draft);
    onChange(next.value);
  };

  return (
    <input
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      value={draftValue}
      onChange={(e) => {
        const nextChange = parseDraftNumberChange(e.target.value);
        setDraftValue(nextChange.draft);
        if (nextChange.kind === 'empty') {
          onChange(null);
          return;
        }

        if (nextChange.kind === 'valid') {
          onChange(nextChange.value);
        }
      }}
      onBlur={(e) => commit(e.target.value)}
      className={cn(FIELD_CONTROL_CLASS, 'g-num', className)}
      placeholder={placeholder}
      aria-label={ariaLabel}
    />
  );
}

type RepeatQuickEditorProps = {
  step: WorkoutStep;
  label: string;
  onChange: (next: WorkoutStep) => void;
};

/** Inline "6 × (800 m run + 400 m recovery)": count, work and recovery edited right on the block. */
function RepeatQuickEditor({ step, label, onChange }: RepeatQuickEditorProps) {
  const fields = readRepeatQuickFields(step);
  const renderChild = (field: RepeatQuickField | null, role: 'Run' | 'Recovery') => {
    if (!field) return null;
    if (!field.editable) {
      return <span className="g-small g-sub">{t('{type} to lap press', { type: field.typeWord })}</span>;
    }
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <EditableNumberInput
          min="0"
          step="any"
          value={field.value}
          onChange={(nextValue) => onChange(setRepeatChildDuration(step, field.childIndex, nextValue))}
          className="w-[5.5rem]"
          ariaLabel={quickFieldAriaLabel(role, field, label)}
        />
        <span className="g-small g-sub whitespace-nowrap">{field.unitLabel} {field.typeWord}</span>
      </span>
    );
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div
        className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2 text-sm text-g-text"
        role="group"
        aria-label={t('{label}: repeats, run and recovery', { label })}
        data-testid="repeat-quick-editor"
      >
        <EditableNumberInput
          min={String(MIN_REPEAT_COUNT)}
          step="1"
          value={fields.count}
          onChange={(nextValue) => onChange(setRepeatCount(step, nextValue))}
          onBlurValue={normalizeRepeatCount}
          className="w-[4.5rem]"
          ariaLabel={t('Repeats, {label}', { label })}
        />
        <span className="g-sub" aria-hidden="true">× (</span>
        {renderChild(fields.work, 'Run')}
        {fields.recovery ? <span className="g-sub" aria-hidden="true">+</span> : null}
        {renderChild(fields.recovery, 'Recovery')}
        {fields.extraChildren > 0 ? <span className="g-small g-sub">+ {t('{count} more', { count: fields.extraChildren })}</span> : null}
        <span className="g-sub" aria-hidden="true">)</span>
      </div>
      <p className="g-small g-muted m-0">{t('Open a step below to add a pace or change its type.')}</p>
    </div>
  );
}

type BufferedNumberInputProps = {
  value: number;
  onChange: (nextValue: number) => void;
  onBlurValue?: (nextValue: number | null, currentValue: number) => number;
  min?: string;
  max?: string;
  step?: string;
  className?: string;
};

function BufferedNumberInput({
  value,
  onChange,
  onBlurValue,
  min,
  max,
  step,
  className,
}: BufferedNumberInputProps) {
  const [draftValue, setDraftValue] = useState(String(value));

  useEffect(() => {
    const nextValue = String(value);
    setDraftValue((current) => (current === nextValue ? current : nextValue));
  }, [value]);

  const commit = (rawValue: string) => {
    const next = commitDraftNumber(rawValue, (nextValue) => {
      if (onBlurValue) {
        return onBlurValue(nextValue, value);
      }

      return nextValue ?? value;
    });

    const committedValue = next.value ?? value;
    setDraftValue(String(committedValue));
    onChange(committedValue);
  };

  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      step={step}
      value={draftValue}
      onChange={(e) => {
        const nextChange = parseDraftNumberChange(e.target.value);
        setDraftValue(nextChange.draft);
        if (nextChange.kind === 'valid') {
          onChange(nextChange.value);
        }
      }}
      onBlur={(e) => commit(e.target.value)}
      className={cn(FIELD_CONTROL_CLASS, 'g-num', className)}
    />
  );
}

function TargetEditor({ value, onChange }: TargetEditorProps) {
  const target = parseTarget(value);

  const selectableMode = target.mode === 'legacy_text'
    ? 'none'
    : target.mode === 'vdot'
      ? `vdot:${target.vdotTarget}`
      : target.mode;

  const updateMode = (rawMode: string) => {
    if (rawMode.startsWith('vdot:')) {
      const vdotTarget = rawMode.slice('vdot:'.length);
      if (isVdotTarget(vdotTarget)) {
        onChange(vdotTarget);
      }
      return;
    }
    const mode = rawMode as TargetMode;
    onChange(formatTarget({ ...defaultTargetState(mode), mode }));
  };

  const vdotZone = target.mode === 'vdot' ? formatVdotZoneChip(target.vdotTarget) : null;

  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-g-md border border-g-hair-soft bg-black/20 p-3">
      <Field label={t('Target')}>
        <select
          value={selectableMode}
          onChange={(e) => updateMode(e.target.value)}
          className={FIELD_CONTROL_CLASS}
        >
          <option value="none">{t('No target')}</option>
          <option value="custom_pace">{t('Custom pace')}</option>
          <option value="pace_offset">{t('Pace offset')}</option>
          {target.mode === 'pace_intensity_percent' ? (
            <option value="pace_intensity_percent">{t('Pace intensity % (legacy)')}</option>
          ) : null}
          <option value="hr_intensity_percent">{t('HR intensity %')}</option>
          <option value="heart_rate_bpm">{t('Heart rate BPM')}</option>
          <option value="effort">{t('Effort')}</option>
          <optgroup label={t('VDOT training pace')}>
            {VDOT_TARGET_OPTIONS.map((option) => (
              <option key={option.value} value={`vdot:${option.value}`}>
                {t(option.label)}
              </option>
            ))}
          </optgroup>
        </select>
      </Field>

      {target.mode === 'vdot' ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="g-badge g-badge-planned">VDOT{vdotZone ? ` · ${vdotZone}` : ''}</span>
          <span className="g-small g-muted">{t("Resolved to the athlete's current training pace when assigned.")}</span>
        </div>
      ) : null}

      {target.mode === 'custom_pace' ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Minutes')}>
            <BufferedNumberInput
              min="0"
              step="1"
              value={target.customPaceMinutes}
              onChange={(nextValue) =>
                onChange(
                  formatTarget({
                    ...target,
                    customPaceMinutes: nextValue,
                  }),
                )
              }
              onBlurValue={(nextValue) => Math.max(0, Math.floor(nextValue ?? 0))}
            />
          </Field>
          <Field label={t('Seconds')}>
            <BufferedNumberInput
              min="0"
              max="59"
              step="1"
              value={target.customPaceSeconds}
              onChange={(nextValue) =>
                onChange(
                  formatTarget({
                    ...target,
                    customPaceSeconds: nextValue,
                  }),
                )
              }
              onBlurValue={(nextValue) => Math.max(0, Math.min(59, Math.floor(nextValue ?? 0)))}
            />
          </Field>
        </div>
      ) : null}

      {target.mode === 'pace_offset' ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Direction')}>
            <select
              value={target.paceDirection}
              onChange={(e) =>
                onChange(
                  formatTarget({
                    ...target,
                    paceDirection: e.target.value as 'faster' | 'slower',
                  }),
                )
              }
              className={FIELD_CONTROL_CLASS}
            >
              <option value="faster">{t('Faster')}</option>
              <option value="slower">{t('Slower')}</option>
            </select>
          </Field>
          <Field label={t('Seconds')}>
            <BufferedNumberInput
              min="0"
              step="1"
              value={target.paceOffsetSeconds}
              onChange={(nextValue) =>
                onChange(
                  formatTarget({
                    ...target,
                    paceOffsetSeconds: nextValue,
                  }),
                )
              }
              onBlurValue={(nextValue) => Math.max(0, Math.floor(nextValue ?? 0))}
            />
          </Field>
        </div>
      ) : null}

      {target.mode === 'pace_intensity_percent' ? (
        <div className="flex flex-col gap-1.5">
          <Field label={t('Pace intensity %')}>
            <BufferedNumberInput
              min="0"
              step="1"
              value={target.paceIntensityPercent}
              onChange={(nextValue) =>
                onChange(
                  formatTarget({
                    ...target,
                    paceIntensityPercent: nextValue,
                  }),
                )
              }
              onBlurValue={(nextValue) => Math.max(0, Math.floor(nextValue ?? 0))}
            />
          </Field>
          <p className="g-small g-muted m-0">{t('Saved relative to the athlete’s threshold pace: 90% means 10% easier, 110% means 10% faster.')}</p>
        </div>
      ) : null}

      {target.mode === 'hr_intensity_percent' ? (
        <Field label={t('HR intensity %')}>
          <BufferedNumberInput
            min="0"
            step="1"
            value={target.hrIntensityPercent}
            onChange={(nextValue) =>
              onChange(
                formatTarget({
                  ...target,
                  hrIntensityPercent: nextValue,
                }),
              )
            }
            onBlurValue={(nextValue) => Math.max(0, Math.floor(nextValue ?? 0))}
          />
        </Field>
      ) : null}

      {target.mode === 'heart_rate_bpm' ? (
        <div className="flex flex-col gap-3">
          <Field label={t('Target style')}>
            <select
              value={target.useHeartRateRange ? 'range' : 'single'}
              onChange={(e) =>
                onChange(
                  formatTarget({
                    ...target,
                    useHeartRateRange: e.target.value === 'range',
                  }),
                )
              }
              className={FIELD_CONTROL_CLASS}
            >
              <option value="single">{t('Single BPM')}</option>
              <option value="range">{t('BPM range')}</option>
            </select>
          </Field>

          {target.useHeartRateRange ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('Min BPM')}>
                <BufferedNumberInput
                  min="1"
                  step="1"
                  value={target.heartRateMin}
                  onChange={(nextValue) =>
                    onChange(
                      formatTarget({
                        ...target,
                        heartRateMin: nextValue,
                      }),
                    )
                  }
                  onBlurValue={(nextValue) => Math.max(1, Math.floor(nextValue ?? 1))}
                />
              </Field>
              <Field label={t('Max BPM')}>
                <BufferedNumberInput
                  min="1"
                  step="1"
                  value={target.heartRateMax}
                  onChange={(nextValue) =>
                    onChange(
                      formatTarget({
                        ...target,
                        heartRateMax: nextValue,
                      }),
                    )
                  }
                  onBlurValue={(nextValue) => Math.max(1, Math.floor(nextValue ?? 1))}
                />
              </Field>
            </div>
          ) : (
            <Field label={t('BPM')}>
              <BufferedNumberInput
                min="1"
                step="1"
                value={target.heartRateBpm}
                onChange={(nextValue) =>
                  onChange(
                    formatTarget({
                      ...target,
                      heartRateBpm: nextValue,
                    }),
                  )
                }
                onBlurValue={(nextValue) => Math.max(1, Math.floor(nextValue ?? 1))}
              />
            </Field>
          )}
        </div>
      ) : null}

      {target.mode === 'effort' ? (
        <Field label={t('Effort level')}>
          <select
            value={target.effortLevel}
            onChange={(e) =>
              onChange(
                formatTarget({
                  ...target,
                  effortLevel: e.target.value as CoachEffortLevel,
                }),
              )
            }
            className={FIELD_CONTROL_CLASS}
          >
            {COACH_EFFORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.label)}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      {target.mode === 'legacy_text' ? (
        <div className="rounded-g-sm border border-partial/35 bg-partial/10 px-3 py-2 text-xs text-g-text">
          {t('Existing target text: {text}', { text: target.legacyText })}
        </div>
      ) : null}
    </div>
  );
}

function formatStepType(stepType: string) {
  return formatStepTypeTitle(stepType);
}

function summarizeStep(step: WorkoutStep) {
  if (step.stepType === 'repeat') {
    return describeRepeatBlock(step);
  }

  if (step.advancementType === 'lap_button_press') {
    return t('{type} - Lap button press', { type: formatStepType(step.stepType) });
  }

  return t('{type} - {duration} - {target}', { type: formatStepType(step.stepType), duration: summarizeDuration(step), target: summarizeTarget(step.plannedNotes) });
}

function toLapButtonPressStep(step: WorkoutStep): WorkoutStep {
  return {
    ...step,
    advancementType: 'lap_button_press',
    durationKind: 'time',
    durationValue: null,
    durationUnit: '',
    plannedNotes: '',
  };
}

const INTENSITY_DOT: Record<StepIntensity, string> = {
  recovery: 'rgba(147, 164, 255, 0.55)',
  easy: 'var(--g-z2)',
  hard: 'var(--g-partial)',
};

type StepActionsProps = {
  label: string;
  isFirst: boolean;
  isLast: boolean;
  isCollapsed: boolean;
  compact?: boolean;
  onMove: (direction: 'up' | 'down') => void;
  onToggle: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
};

/** Reorder / collapse / duplicate / delete buttons. Up and down are the keyboard-accessible reorder controls. */
function StepActions({ label, isFirst, isLast, isCollapsed, compact = false, onMove, onToggle, onDuplicate, onDelete }: StepActionsProps) {
  const buttonClass = cn('g-icon-btn', compact ? '[&_svg]:h-4 [&_svg]:w-4' : '[&_svg]:h-[18px] [&_svg]:w-[18px]');
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1" role="group" aria-label={t('{label} actions', { label })}>
      <button
        type="button"
        className={buttonClass}
        title={t('Move up')}
        aria-label={t('Move {label} up', { label })}
        onClick={() => onMove('up')}
        disabled={isFirst}
      >
        <ArrowUp aria-hidden="true" />
      </button>
      <button
        type="button"
        className={buttonClass}
        title={t('Move down')}
        aria-label={t('Move {label} down', { label })}
        onClick={() => onMove('down')}
        disabled={isLast}
      >
        <ArrowDown aria-hidden="true" />
      </button>
      <button
        type="button"
        className={buttonClass}
        title={isCollapsed ? t('Expand') : t('Collapse')}
        aria-label={isCollapsed ? t('Expand {label}', { label }) : t('Collapse {label}', { label })}
        aria-expanded={!isCollapsed}
        onClick={onToggle}
      >
        {isCollapsed ? <ChevronDown aria-hidden="true" /> : <ChevronUp aria-hidden="true" />}
      </button>
      <button
        type="button"
        className={buttonClass}
        title={t('Duplicate')}
        aria-label={t('Duplicate {label}', { label })}
        onClick={onDuplicate}
      >
        <Copy aria-hidden="true" />
      </button>
      <button
        type="button"
        className={cn(buttonClass, 'hover:text-missed')}
        title={t('Delete')}
        aria-label={t('Delete {label}', { label })}
        onClick={onDelete}
      >
        <Trash2 aria-hidden="true" />
      </button>
    </div>
  );
}

function StepHeader({ number, step, summary, actions }: { number: string; step: WorkoutStep; summary: string; actions: ReactNode }) {
  const isRepeat = step.stepType === 'repeat';
  const vdotZone = !isRepeat && step.advancementType !== 'lap_button_press' ? formatVdotZoneChip(step.plannedNotes) : null;
  return (
    <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span
          className="g-num mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border border-g-hair text-xs font-semibold text-g-text-2"
          aria-hidden="true"
        >
          {number}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {isRepeat ? (
              <span className="g-badge g-badge-partial">{t('Repeat block')}</span>
            ) : (
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-g-text">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: INTENSITY_DOT[classifyStepIntensity(step)] }}
                  aria-hidden="true"
                />
                {optionLabel(STEP_TYPE_LABELS, step.stepType)}
              </span>
            )}
            {vdotZone ? <span className="g-badge g-badge-planned g-badge-plain">{vdotZone}</span> : null}
          </div>
          <p className="g-small g-sub m-0 break-words">{summary}</p>
        </div>
      </div>
      <div className="min-w-0 sm:shrink-0">{actions}</div>
    </div>
  );
}

export function BasicWorkoutStepEditor({ steps, onChange }: BasicWorkoutStepEditorProps) {
  const safeSteps = useMemo(() => (Array.isArray(steps) ? steps.map(normalizeForEditor) : []), [steps]);
  const [collapsedStepKeys, setCollapsedStepKeys] = useState<Record<string, boolean>>({});

  const setStepCollapsed = (stepKey: string, collapsed: boolean) => {
    setCollapsedStepKeys((current) => ({ ...current, [stepKey]: collapsed }));
  };

  const updateStep = (index: number, updater: (step: WorkoutStep) => WorkoutStep) => {
    onChange(safeSteps.map((step, currentIndex) => (currentIndex === index ? updater(step) : step)));
  };

  const removeStep = (index: number) => {
    const next = safeSteps.filter((_, currentIndex) => currentIndex !== index);
    onChange(next.length > 0 ? next : [createStep()]);
  };

  const duplicateStep = (index: number) => {
    const next = [...safeSteps];
    const duplicated = cloneStepWithNewKeys(safeSteps[index]);
    next.splice(index + 1, 0, duplicated);
    onChange(next);
    setStepCollapsed(duplicated.stepKey, false);
  };

  const moveStep = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= safeSteps.length) {
      return;
    }

    const next = [...safeSteps];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    onChange(next);
  };

  const addStep = () => {
    const created = createStep();
    onChange([...safeSteps, created]);
    setStepCollapsed(created.stepKey, false);
  };

  // A new block is already a session, 6 × (800 m run + 400 m recovery): the count, distance and
  // recovery are edited inline, so its two steps start folded.
  const addRepeatBlock = () => {
    const created = createDefaultRepeatBlock();
    onChange([...safeSteps, created]);
    setCollapsedStepKeys((current) => ({
      ...current,
      [created.stepKey]: false,
      ...Object.fromEntries(created.children.map((child) => [child.stepKey, true])),
    }));
  };

  const addChildStep = (index: number) => {
    const created = createStep({ stepType: 'run' });
    updateStep(index, (step) => ({
      ...step,
      children: [...(step.children ?? []), created],
    }));
    setStepCollapsed(created.stepKey, false);
  };

  const updateChildStep = (stepIndex: number, childIndex: number, updater: (step: WorkoutStep) => WorkoutStep) => {
    updateStep(stepIndex, (step) => ({
      ...step,
      children: (step.children ?? []).map((child, currentIndex) => (currentIndex === childIndex ? updater(child) : child)),
    }));
  };

  const removeChildStep = (stepIndex: number, childIndex: number) => {
    updateStep(stepIndex, (step) => ({
      ...step,
      children: (step.children ?? []).filter((_, currentIndex) => currentIndex !== childIndex),
    }));
  };

  const duplicateChildStep = (stepIndex: number, childIndex: number) => {
    const duplicated = cloneStepWithNewKeys(safeSteps[stepIndex].children?.[childIndex] ?? createStep({ stepType: 'run' }));
    updateStep(stepIndex, (step) => {
      const children = [...(step.children ?? [])];
      children.splice(childIndex + 1, 0, duplicated);
      return {
        ...step,
        children,
      };
    });
    setStepCollapsed(duplicated.stepKey, false);
  };

  const moveChildStep = (stepIndex: number, childIndex: number, direction: 'up' | 'down') => {
    updateStep(stepIndex, (step) => {
      const children = [...(step.children ?? [])];
      const targetIndex = direction === 'up' ? childIndex - 1 : childIndex + 1;
      if (targetIndex < 0 || targetIndex >= children.length) {
        return step;
      }
      const [moved] = children.splice(childIndex, 1);
      children.splice(targetIndex, 0, moved);
      return { ...step, children };
    });
  };

  return (
    <div className="flex w-full min-w-0 max-w-full flex-col gap-3">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <span className="g-label">{t('Steps')}</span>
        <span className="g-small g-muted">{t('Reorder with the arrow buttons')}</span>
      </div>

      {safeSteps.length === 0 ? (
        <div className="g-hint text-sm">{t('No steps yet. Add a step to begin.')}</div>
      ) : (
        <ol className="m-0 flex min-w-0 list-none flex-col gap-3 p-0">
          {safeSteps.map((step, index) => {
            const isRepeat = step.stepType === 'repeat';
            const isLapButtonPress = !isRepeat && step.advancementType === 'lap_button_press';
            const stepDurationUnits = durationUnitOptions(step.durationKind);
            const isCollapsed = collapsedStepKeys[step.stepKey] ?? false;
            const summary = summarizeStep(step);
            const stepLabel = t('step {number}', { number: index + 1 });

            return (
              <li
                key={`${step.stepKey}-${index}`}
                className={cn(
                  'g-tile flex min-w-0 max-w-full flex-col gap-3 overflow-hidden',
                  isRepeat && 'border-partial/45',
                )}
                aria-label={t('Step {number}', { number: index + 1 })}
              >
                <StepHeader
                  number={String(index + 1)}
                  step={step}
                  summary={summary}
                  actions={(
                    <StepActions
                      label={stepLabel}
                      isFirst={index === 0}
                      isLast={index === safeSteps.length - 1}
                      isCollapsed={isCollapsed}
                      onMove={(direction) => moveStep(index, direction)}
                      onToggle={() => setStepCollapsed(step.stepKey, !isCollapsed)}
                      onDuplicate={() => duplicateStep(index)}
                      onDelete={() => removeStep(index)}
                    />
                  )}
                />

                {isCollapsed ? null : (
                  <>
                    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field label={t('Step type')}>
                        <select
                          value={step.stepType}
                          onChange={(e) =>
                            updateStep(index, (current) => {
                              if (e.target.value === 'repeat' && (current.children ?? []).length === 0) {
                                // Same starting block as "Add repeat block".
                                const block = createDefaultRepeatBlock();
                                return { ...current, stepType: 'repeat', repeatCount: block.repeatCount, children: block.children };
                              }
                              return {
                                ...current,
                                stepType: e.target.value,
                                repeatCount: e.target.value === 'repeat' ? current.repeatCount ?? MIN_REPEAT_COUNT : null,
                                children: e.target.value === 'repeat' ? current.children : [],
                              };
                            })
                          }
                          className={FIELD_CONTROL_CLASS}
                        >
                          {STEP_TYPES.map((value) => (
                            <option key={value} value={value}>
                              {optionLabel(STEP_TYPE_LABELS, value)}
                            </option>
                          ))}
                        </select>
                      </Field>

                      {!isRepeat ? (
                        <>
                          <Field label={t('Advancement')}>
                            <select
                              value={step.advancementType}
                              onChange={(e) =>
                                updateStep(index, (current) =>
                                  e.target.value === 'lap_button_press'
                                    ? toLapButtonPressStep(current)
                                    : { ...current, advancementType: e.target.value },
                                )
                              }
                              className={FIELD_CONTROL_CLASS}
                            >
                              {ADVANCEMENT_TYPES.map((value) => (
                                <option key={value} value={value}>
                                  {optionLabel(ADVANCEMENT_LABELS, value)}
                                </option>
                              ))}
                            </select>
                          </Field>
                          {isLapButtonPress ? null : (
                            <>
                              <Field label={t('Duration kind')}>
                                <select
                                  value={step.durationKind}
                                  onChange={(e) =>
                                    updateStep(index, (current) => ({
                                      ...current,
                                      durationKind: e.target.value,
                                      durationUnit: normalizeDurationUnit(e.target.value, current.durationUnit),
                                    }))
                                  }
                                  className={FIELD_CONTROL_CLASS}
                                >
                                  {DURATION_KINDS.map((value) => (
                                    <option key={value} value={value}>
                                      {optionLabel(DURATION_KIND_LABELS, value)}
                                    </option>
                                  ))}
                                </select>
                              </Field>
                              <div className="grid min-w-0 grid-cols-2 gap-3">
                                <Field label={t('Duration value')}>
                                  <EditableNumberInput
                                    min="0"
                                    step="any"
                                    value={step.durationValue ?? null}
                                    onChange={(nextValue) =>
                                      updateStep(index, (current) => ({
                                        ...current,
                                        durationValue: nextValue,
                                      }))
                                    }
                                  />
                                </Field>
                                <Field label={t('Duration unit')}>
                                  {stepDurationUnits.length > 0 ? (
                                    <select
                                      value={normalizeDurationUnit(step.durationKind, step.durationUnit)}
                                      onChange={(e) => updateStep(index, (current) => ({ ...current, durationUnit: e.target.value }))}
                                      className={FIELD_CONTROL_CLASS}
                                    >
                                      {stepDurationUnits.map((value) => (
                                        <option key={value} value={value}>
                                          {optionLabel(DURATION_UNIT_LABELS, value)}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      value={step.durationUnit}
                                      onChange={(e) => updateStep(index, (current) => ({ ...current, durationUnit: e.target.value }))}
                                      className={FIELD_CONTROL_CLASS}
                                    />
                                  )}
                                </Field>
                              </div>
                            </>
                          )}
                        </>
                      ) : null}
                    </div>

                    {isRepeat ? (
                      <RepeatQuickEditor
                        step={step}
                        label={stepLabel}
                        onChange={(next) => updateStep(index, () => next)}
                      />
                    ) : null}

                    {!isRepeat && !isLapButtonPress ? (
                      <TargetEditor
                        value={step.plannedNotes}
                        onChange={(value) => updateStep(index, (current) => ({ ...current, plannedNotes: value }))}
                      />
                    ) : null}

                    {isRepeat ? (
                      <div className="flex min-w-0 max-w-full flex-col gap-3 overflow-x-hidden">
                        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                          <span className="g-label">{t('Repeated steps')}</span>
                          <button
                            type="button"
                            className="g-btn"
                            onClick={() => addChildStep(index)}
                          >
                            <Plus aria-hidden="true" />
                            {t('Add child')}
                          </button>
                        </div>

                        {(step.children ?? []).length === 0 ? (
                          <p className="g-small g-muted m-0">{t('Add at least one child step.')}</p>
                        ) : (
                          <ol className="m-0 flex min-w-0 max-w-full list-none flex-col gap-2 p-0">
                            {step.children.map((child, childIndex) => {
                              const childDurationUnits = durationUnitOptions(child.durationKind);
                              const isChildCollapsed = collapsedStepKeys[child.stepKey] ?? false;
                              const isChildLapButtonPress = child.advancementType === 'lap_button_press';
                              const childLabel = t('step {number}', { number: `${index + 1}.${childIndex + 1}` });

                              return (
                                <li
                                  key={`${child.stepKey}-${childIndex}`}
                                  className="flex min-w-0 max-w-full flex-col gap-3 overflow-hidden rounded-g-md border border-g-hair-soft bg-black/20 p-3"
                                  aria-label={t('Step {number}', { number: `${index + 1}.${childIndex + 1}` })}
                                >
                                  <StepHeader
                                    number={`${index + 1}.${childIndex + 1}`}
                                    step={child}
                                    summary={summarizeStep(child)}
                                    actions={(
                                      <StepActions
                                        compact
                                        label={childLabel}
                                        isFirst={childIndex === 0}
                                        isLast={childIndex === (step.children?.length ?? 0) - 1}
                                        isCollapsed={isChildCollapsed}
                                        onMove={(direction) => moveChildStep(index, childIndex, direction)}
                                        onToggle={() => setStepCollapsed(child.stepKey, !isChildCollapsed)}
                                        onDuplicate={() => duplicateChildStep(index, childIndex)}
                                        onDelete={() => removeChildStep(index, childIndex)}
                                      />
                                    )}
                                  />
                                  {isChildCollapsed ? null : (
                                    <>
                                      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                                        <Field label={t('Step type')}>
                                          <select
                                            value={child.stepType}
                                            onChange={(e) =>
                                              updateChildStep(index, childIndex, (current) => ({
                                                ...current,
                                                stepType: e.target.value,
                                              }))
                                            }
                                            className={FIELD_CONTROL_CLASS}
                                          >
                                            {CHILD_STEP_TYPES.map((value) => (
                                              <option key={value} value={value}>
                                                {optionLabel(STEP_TYPE_LABELS, value)}
                                              </option>
                                            ))}
                                          </select>
                                        </Field>
                                        <Field label={t('Advancement')}>
                                          <select
                                            value={child.advancementType}
                                            onChange={(e) =>
                                              updateChildStep(index, childIndex, (current) => ({
                                                ...(e.target.value === 'lap_button_press'
                                                  ? toLapButtonPressStep(current)
                                                  : { ...current, advancementType: e.target.value }),
                                              }))
                                            }
                                            className={FIELD_CONTROL_CLASS}
                                          >
                                            {ADVANCEMENT_TYPES.map((value) => (
                                              <option key={value} value={value}>
                                                {optionLabel(ADVANCEMENT_LABELS, value)}
                                              </option>
                                            ))}
                                          </select>
                                        </Field>
                                        {isChildLapButtonPress ? null : (
                                          <>
                                            <Field label={t('Duration kind')}>
                                              <select
                                                value={child.durationKind}
                                                onChange={(e) =>
                                                  updateChildStep(index, childIndex, (current) => ({
                                                    ...current,
                                                    durationKind: e.target.value,
                                                    durationUnit: normalizeDurationUnit(e.target.value, current.durationUnit),
                                                  }))
                                                }
                                                className={FIELD_CONTROL_CLASS}
                                              >
                                                {DURATION_KINDS.map((value) => (
                                                  <option key={value} value={value}>
                                                    {optionLabel(DURATION_KIND_LABELS, value)}
                                                  </option>
                                                ))}
                                              </select>
                                            </Field>
                                            <div className="grid min-w-0 grid-cols-2 gap-3">
                                              <Field label={t('Duration value')}>
                                                <EditableNumberInput
                                                  min="0"
                                                  step="any"
                                                  value={child.durationValue ?? null}
                                                  onChange={(nextValue) =>
                                                    updateChildStep(index, childIndex, (current) => ({
                                                      ...current,
                                                      durationValue: nextValue,
                                                    }))
                                                  }
                                                  placeholder={t('Duration value')}
                                                />
                                              </Field>
                                              <Field label={t('Duration unit')}>
                                                {childDurationUnits.length > 0 ? (
                                                  <select
                                                    value={normalizeDurationUnit(child.durationKind, child.durationUnit)}
                                                    onChange={(e) =>
                                                      updateChildStep(index, childIndex, (current) => ({ ...current, durationUnit: e.target.value }))
                                                    }
                                                    className={FIELD_CONTROL_CLASS}
                                                  >
                                                    {childDurationUnits.map((value) => (
                                                      <option key={value} value={value}>
                                                        {optionLabel(DURATION_UNIT_LABELS, value)}
                                                      </option>
                                                    ))}
                                                  </select>
                                                ) : (
                                                  <input
                                                    value={child.durationUnit}
                                                    onChange={(e) =>
                                                      updateChildStep(index, childIndex, (current) => ({ ...current, durationUnit: e.target.value }))
                                                    }
                                                    className={FIELD_CONTROL_CLASS}
                                                  />
                                                )}
                                              </Field>
                                            </div>
                                          </>
                                        )}
                                      </div>
                                      {!isChildLapButtonPress ? (
                                        <TargetEditor
                                          value={child.plannedNotes}
                                          onChange={(value) =>
                                            updateChildStep(index, childIndex, (current) => ({ ...current, plannedNotes: value }))
                                          }
                                        />
                                      ) : null}
                                    </>
                                  )}
                                </li>
                              );
                            })}
                          </ol>
                        )}
                      </div>
                    ) : null}
                  </>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <div className="flex min-w-0 flex-wrap gap-2">
        <button type="button" className="g-btn" onClick={addStep}>
          <Plus aria-hidden="true" />
          {t('Add step')}
        </button>
        <button type="button" className="g-btn" onClick={addRepeatBlock}>
          <Plus aria-hidden="true" />
          {t('Add repeat block')}
        </button>
      </div>
    </div>
  );
}
