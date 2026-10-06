import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Copy, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { WorkoutStep } from '../../api/planning-contracts';
import { cloneStepWithNewKeys, generateStepKey } from './workout-step-utils';
import { commitDraftNumber, parseDraftNumberChange, resolveStepDurationValue } from './editable-number';
import {
  COACH_EFFORT_OPTIONS,
  normalizeCoachEffortLevel,
  type CoachEffortLevel,
} from './effort-options';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { formatVdotTargetLabel, isVdotTarget, VDOT_TARGET_OPTIONS, type VdotTarget } from './vdot-targets';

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
    return `Repeat x${step.repeatCount ?? 2}`;
  }
  if (step.advancementType === 'lap_button_press') {
    return 'Lap Button Press';
  }
  if (step.durationValue == null || Number.isNaN(step.durationValue)) {
    return 'No duration';
  }
  return `${step.durationValue} ${step.durationUnit}`;
}

function summarizeTarget(plannedNotes: string) {
  const target = parseTarget(plannedNotes);
  switch (target.mode) {
    case 'none':
      return 'No target';
    case 'custom_pace':
      return `${target.customPaceMinutes.toString().padStart(2, '0')}:${target.customPaceSeconds
        .toString()
        .padStart(2, '0')}/km`;
    case 'pace_offset':
      return `pace ${target.paceDirection === 'faster' ? '-' : '+'}${target.paceOffsetSeconds}s`;
    case 'pace_intensity_percent':
      return `Pace intensity ${target.paceIntensityPercent}%`;
    case 'hr_intensity_percent':
      return `HR intensity ${target.hrIntensityPercent}%`;
    case 'heart_rate_bpm':
      return target.useHeartRateRange
        ? `HR ${target.heartRateMin}-${target.heartRateMax} bpm`
        : `HR ${target.heartRateBpm} bpm`;
    case 'vdot':
      return `VDOT ${formatVdotTargetLabel(target.vdotTarget)}`;
    case 'effort':
      return target.effortLevel === 'medium'
        ? 'Medium'
        : target.effortLevel[0].toUpperCase() + target.effortLevel.slice(1);
    default:
      return target.legacyText || 'Legacy target';
  }
}

function summarizeRepeatChildren(step: WorkoutStep) {
  const children = step.children ?? [];
  if (children.length === 0) return 'No child steps';

  const firstTwo = children.slice(0, 2).map((child) => {
    const target = summarizeTarget(child.plannedNotes);
    const duration = child.durationValue == null || Number.isNaN(child.durationValue)
      ? 'No duration'
      : `${child.durationValue} ${child.durationUnit}`;
    return `${formatStepType(child.stepType)} ${duration}${target === 'No target' ? '' : ` @ ${target}`}`;
  });

  const suffix = children.length > 2 ? ` +${children.length - 2} more` : '';
  return firstTwo.join(' | ') + suffix;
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
    <Input
      type="number"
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
      className={className}
      placeholder={placeholder}
    />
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
    <Input
      type="number"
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
      className={className}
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

  return (
    <div className="space-y-2 rounded-md border border-zinc-800 bg-zinc-900/60 p-3">
      <div className="space-y-1.5">
        <Label>Target</Label>
        <select
          value={selectableMode}
          onChange={(e) => updateMode(e.target.value)}
          className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
        >
          <option value="none">No target</option>
          <option value="custom_pace">Custom pace</option>
          <option value="pace_offset">Pace offset</option>
          {target.mode === 'pace_intensity_percent' ? (
            <option value="pace_intensity_percent">Pace intensity % (legacy)</option>
          ) : null}
          <option value="hr_intensity_percent">HR intensity %</option>
          <option value="heart_rate_bpm">Heart rate BPM</option>
          <option value="effort">Effort</option>
          <optgroup label="VDOT training pace">
            {VDOT_TARGET_OPTIONS.map((option) => (
              <option key={option.value} value={`vdot:${option.value}`}>
                {option.label}
              </option>
            ))}
          </optgroup>
        </select>
      </div>

      {target.mode === 'vdot' ? (
        <div className="flex items-center gap-2 rounded-md border border-sky-500/20 bg-sky-500/5 px-2.5 py-2">
          <span className="rounded-full border border-sky-400/30 bg-sky-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-300">
            VDOT
          </span>
          <span className="text-xs text-zinc-400">Resolved to the athlete&apos;s current training pace when assigned.</span>
        </div>
      ) : null}

      {target.mode === 'custom_pace' ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Minutes</Label>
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
              className="border-zinc-700 bg-zinc-900"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Seconds</Label>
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
              className="border-zinc-700 bg-zinc-900"
            />
          </div>
        </div>
      ) : null}

      {target.mode === 'pace_offset' ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Direction</Label>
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
              className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
            >
              <option value="faster">Faster</option>
              <option value="slower">Slower</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Seconds</Label>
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
              className="border-zinc-700 bg-zinc-900"
            />
          </div>
        </div>
      ) : null}

      {target.mode === 'pace_intensity_percent' ? (
        <div className="space-y-1.5">
          <Label>Pace intensity %</Label>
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
            className="border-zinc-700 bg-zinc-900"
          />
          <p className="text-xs text-zinc-500">Stored as a relative pace instruction for backend compatibility.</p>
        </div>
      ) : null}

      {target.mode === 'hr_intensity_percent' ? (
        <div className="space-y-1.5">
          <Label>HR intensity %</Label>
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
            className="border-zinc-700 bg-zinc-900"
          />
        </div>
      ) : null}

      {target.mode === 'heart_rate_bpm' ? (
        <div className="space-y-2">
          <div className="space-y-1.5">
            <Label>Target style</Label>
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
              className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
            >
              <option value="single">Single BPM</option>
              <option value="range">BPM range</option>
            </select>
          </div>

          {target.useHeartRateRange ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Min BPM</Label>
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
                  className="border-zinc-700 bg-zinc-900"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Max BPM</Label>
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
                  className="border-zinc-700 bg-zinc-900"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label>BPM</Label>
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
                className="border-zinc-700 bg-zinc-900"
              />
            </div>
          )}
        </div>
      ) : null}

      {target.mode === 'effort' ? (
        <div className="space-y-1.5">
          <Label>Effort level</Label>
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
            className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
          >
            {COACH_EFFORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {target.mode === 'legacy_text' ? (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-200">
          Existing target text: {target.legacyText}
        </div>
      ) : null}
    </div>
  );
}

function formatStepType(stepType: string) {
  return stepType[0].toUpperCase() + stepType.slice(1);
}

function summarizeStep(step: WorkoutStep) {
  if (step.stepType === 'repeat') {
    return `${summarizeDuration(step)} - ${(step.children ?? []).length} steps - ${summarizeRepeatChildren(step)}`;
  }

  if (step.advancementType === 'lap_button_press') {
    return `${formatStepType(step.stepType)} - Lap Button Press`;
  }

  return `${formatStepType(step.stepType)} - ${summarizeDuration(step)} - ${summarizeTarget(step.plannedNotes)}`;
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
    <div className="w-full min-w-0 max-w-full space-y-3">
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 flex-1 text-sm font-medium text-zinc-200">Steps</p>
        <Button type="button" size="sm" className="w-full min-w-0 sm:w-auto sm:shrink-0 sm:whitespace-nowrap" onClick={addStep}>
          <Plus className="mr-1 h-3.5 w-3.5" />
          Add step
        </Button>
      </div>

      {safeSteps.length === 0 ? (
        <Card className="border-zinc-800 bg-zinc-900/50 p-3 text-xs text-zinc-400">
          No steps yet. Add a step to begin.
        </Card>
      ) : (
        safeSteps.map((step, index) => {
          const isRepeat = step.stepType === 'repeat';
          const isLapButtonPress = !isRepeat && step.advancementType === 'lap_button_press';
          const stepDurationUnits = durationUnitOptions(step.durationKind);
          const isCollapsed = collapsedStepKeys[step.stepKey] ?? false;
          const summary = summarizeStep(step);

          return (
            <Card key={`${step.stepKey}-${index}`} className="min-w-0 max-w-full space-y-3 overflow-hidden border-zinc-800 bg-zinc-900/50 p-3">
              <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Step {index + 1}</p>
                  <p className="break-words text-sm leading-5 text-zinc-300">{summary}</p>
                </div>
                <div className="flex w-full min-w-0 flex-wrap items-center justify-start gap-1 sm:w-auto sm:shrink-0 sm:justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
                    title="Move up"
                    aria-label="Move up"
                    onClick={() => moveStep(index, 'up')}
                    disabled={index === 0}
                  >
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
                    title="Move down"
                    aria-label="Move down"
                    onClick={() => moveStep(index, 'down')}
                    disabled={index === safeSteps.length - 1}
                  >
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-zinc-400 hover:text-zinc-200"
                    title={isCollapsed ? 'Expand' : 'Collapse'}
                    aria-label={isCollapsed ? 'Expand' : 'Collapse'}
                    onClick={() => setStepCollapsed(step.stepKey, !isCollapsed)}
                  >
                    {isCollapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-zinc-400 hover:text-zinc-200"
                    title="Duplicate"
                    aria-label="Duplicate"
                    onClick={() => duplicateStep(index)}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-zinc-400 hover:text-red-300"
                    title="Delete"
                    aria-label="Delete"
                    onClick={() => removeStep(index)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {isCollapsed ? null : (
                <>
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label>Step type</Label>
                      <select
                        value={step.stepType}
                        onChange={(e) =>
                          updateStep(index, (current) => ({
                            ...current,
                            stepType: e.target.value,
                            repeatCount: e.target.value === 'repeat' ? current.repeatCount ?? 2 : null,
                            children: e.target.value === 'repeat' ? current.children : [],
                          }))
                        }
                        className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
                      >
                        {STEP_TYPES.map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </div>

                    {!isRepeat ? (
                      <>
                        <div className="space-y-1.5">
                          <Label>Advancement</Label>
                          <select
                            value={step.advancementType}
                            onChange={(e) =>
                              updateStep(index, (current) =>
                                e.target.value === 'lap_button_press'
                                  ? toLapButtonPressStep(current)
                                  : { ...current, advancementType: e.target.value },
                              )
                            }
                            className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
                          >
                            {ADVANCEMENT_TYPES.map((value) => (
                              <option key={value} value={value}>
                                {value}
                              </option>
                            ))}
                          </select>
                        </div>
                        {isLapButtonPress ? null : (
                          <>
                            <div className="space-y-1.5">
                              <Label>Duration kind</Label>
                              <select
                                value={step.durationKind}
                                onChange={(e) =>
                                  updateStep(index, (current) => ({
                                    ...current,
                                    durationKind: e.target.value,
                                    durationUnit: normalizeDurationUnit(e.target.value, current.durationUnit),
                                  }))
                                }
                                className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
                              >
                                {DURATION_KINDS.map((value) => (
                                  <option key={value} value={value}>
                                    {value}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-1.5">
                              <Label>Duration value</Label>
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
                                className="border-zinc-700 bg-zinc-900"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label>Duration unit</Label>
                              {stepDurationUnits.length > 0 ? (
                                <select
                                  value={normalizeDurationUnit(step.durationKind, step.durationUnit)}
                                  onChange={(e) => updateStep(index, (current) => ({ ...current, durationUnit: e.target.value }))}
                                  className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
                                >
                                  {stepDurationUnits.map((value) => (
                                    <option key={value} value={value}>
                                      {value}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <Input
                                  value={step.durationUnit}
                                  onChange={(e) => updateStep(index, (current) => ({ ...current, durationUnit: e.target.value }))}
                                  className="border-zinc-700 bg-zinc-900"
                                />
                              )}
                            </div>
                          </>
                        )}
                      </>
                    ) : (
                      <div className="space-y-1.5">
                        <Label>Repeat count</Label>
                        <EditableNumberInput
                          min="2"
                          step="1"
                          value={step.repeatCount}
                          onChange={(nextValue) =>
                            updateStep(index, (current) => ({
                              ...current,
                              repeatCount: nextValue,
                            }))
                          }
                          onBlurValue={(nextValue) => {
                            if (nextValue == null || nextValue < 2) {
                              return 2;
                            }
                            return Math.floor(nextValue);
                          }}
                          className="border-zinc-700 bg-zinc-900"
                        />
                      </div>
                    )}
                  </div>

                  {!isRepeat && !isLapButtonPress ? (
                    <TargetEditor
                      value={step.plannedNotes}
                      onChange={(value) => updateStep(index, (current) => ({ ...current, plannedNotes: value }))}
                    />
                  ) : null}

                  {isRepeat ? (
                    <Card className="min-w-0 max-w-full space-y-2 overflow-x-hidden border-zinc-700 bg-zinc-950/60 p-3">
                      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <p className="min-w-0 flex-1 text-xs font-medium text-zinc-300">Repeat children</p>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="w-full min-w-0 border-zinc-700 sm:w-auto sm:shrink-0 sm:whitespace-nowrap"
                          onClick={() => addChildStep(index)}
                        >
                          <Plus className="mr-1 h-3.5 w-3.5" />
                          Add child
                        </Button>
                      </div>

                      {(step.children ?? []).length === 0 ? (
                        <p className="text-xs text-zinc-500">Add at least one child step.</p>
                      ) : (
                        <div className="min-w-0 max-w-full space-y-2">
                          {step.children.map((child, childIndex) => {
                            const childDurationUnits = durationUnitOptions(child.durationKind);
                            const isChildCollapsed = collapsedStepKeys[child.stepKey] ?? false;
                            const isChildLapButtonPress = child.advancementType === 'lap_button_press';

                            return (
                              <Card
                                key={`${child.stepKey}-${childIndex}`}
                                className="min-w-0 max-w-full space-y-2 overflow-hidden border-zinc-700 bg-zinc-900/60 p-2"
                              >
                                <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs text-zinc-400">Child {childIndex + 1}</p>
                                    <p className="break-words text-sm leading-5 text-zinc-300">{summarizeStep(child)}</p>
                                  </div>
                                  <div className="flex w-full min-w-0 flex-wrap items-center justify-start gap-1 sm:w-auto sm:shrink-0 sm:justify-end">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-6 w-6 text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
                                      title="Move up"
                                      aria-label="Move up"
                                      onClick={() => moveChildStep(index, childIndex, 'up')}
                                      disabled={childIndex === 0}
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-6 w-6 text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
                                      title="Move down"
                                      aria-label="Move down"
                                      onClick={() => moveChildStep(index, childIndex, 'down')}
                                      disabled={childIndex === (step.children?.length ?? 0) - 1}
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-6 w-6 text-zinc-400 hover:text-zinc-200"
                                      title={isChildCollapsed ? 'Expand child' : 'Collapse child'}
                                      aria-label={isChildCollapsed ? 'Expand child' : 'Collapse child'}
                                      onClick={() => setStepCollapsed(child.stepKey, !isChildCollapsed)}
                                    >
                                      {isChildCollapsed ? (
                                        <ChevronDown className="h-3.5 w-3.5" />
                                      ) : (
                                        <ChevronUp className="h-3.5 w-3.5" />
                                      )}
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-6 w-6 text-zinc-400 hover:text-zinc-200"
                                      title="Duplicate"
                                      aria-label="Duplicate"
                                      onClick={() => duplicateChildStep(index, childIndex)}
                                    >
                                      <Copy className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-6 w-6 text-zinc-400 hover:text-red-300"
                                      title="Delete"
                                      aria-label="Delete"
                                      onClick={() => removeChildStep(index, childIndex)}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </div>
                                </div>
                                {isChildCollapsed ? null : (
                                  <>
                                    <div className="space-y-2">
                                      <select
                                        value={child.stepType}
                                        onChange={(e) =>
                                          updateChildStep(index, childIndex, (current) => ({
                                            ...current,
                                            stepType: e.target.value,
                                          }))
                                        }
                                        className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
                                      >
                                        {CHILD_STEP_TYPES.map((value) => (
                                          <option key={value} value={value}>
                                            {value}
                                          </option>
                                        ))}
                                      </select>
                                      <select
                                        value={child.advancementType}
                                        onChange={(e) =>
                                          updateChildStep(index, childIndex, (current) => ({
                                            ...(e.target.value === 'lap_button_press'
                                              ? toLapButtonPressStep(current)
                                              : { ...current, advancementType: e.target.value }),
                                          }))
                                        }
                                        className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
                                      >
                                        {ADVANCEMENT_TYPES.map((value) => (
                                          <option key={value} value={value}>
                                            {value}
                                          </option>
                                        ))}
                                      </select>
                                      {isChildLapButtonPress ? null : (
                                        <>
                                          <select
                                            value={child.durationKind}
                                            onChange={(e) =>
                                              updateChildStep(index, childIndex, (current) => ({
                                                ...current,
                                                durationKind: e.target.value,
                                                durationUnit: normalizeDurationUnit(e.target.value, current.durationUnit),
                                              }))
                                            }
                                            className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
                                          >
                                            {DURATION_KINDS.map((value) => (
                                              <option key={value} value={value}>
                                                {value}
                                              </option>
                                            ))}
                                          </select>
                                          {childDurationUnits.length > 0 ? (
                                            <select
                                              value={normalizeDurationUnit(child.durationKind, child.durationUnit)}
                                              onChange={(e) =>
                                                updateChildStep(index, childIndex, (current) => ({ ...current, durationUnit: e.target.value }))
                                              }
                                              className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
                                            >
                                              {childDurationUnits.map((value) => (
                                                <option key={value} value={value}>
                                                  {value}
                                                </option>
                                              ))}
                                            </select>
                                          ) : (
                                            <Input
                                              value={child.durationUnit}
                                              onChange={(e) =>
                                                updateChildStep(index, childIndex, (current) => ({ ...current, durationUnit: e.target.value }))
                                              }
                                              className="border-zinc-700 bg-zinc-900"
                                            />
                                          )}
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
                                            className="border-zinc-700 bg-zinc-900"
                                            placeholder="Duration value"
                                          />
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
                              </Card>
                            );
                          })}
                        </div>
                      )}
                    </Card>
                  ) : null}
                </>
              )}
            </Card>
          );
        })
      )}
    </div>
  );
}
