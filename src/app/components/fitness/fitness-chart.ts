// Pure chart and wording logic for the "Fitness & form" card (B16). No React, so it is unit-tested directly.
//
// One y-axis in TRIMP points for all three series (they share the unit): fitness and fatigue as lines,
// form (fitness − fatigue) as bars around zero. Geometry is in a 1000 × CHART_HEIGHT viewBox; labels are
// placed by percent outside the SVG so they never stretch.

import { getLang, getLocale, t, tk } from '../../i18n/i18n.ts';
import type { FitnessDayDto, FitnessResponseDto } from '../../api/contracts';

export const CHART_WIDTH = 1000;
export const CHART_HEIGHT = 200;

/** Validated pair (dark surface, CVD-safe): fitness blue (solid), fatigue burnt orange (dashed). */
export const FITNESS_COLOR = '#3a9fd0';
export const FATIGUE_COLOR = '#cc7a46';

export type FormLabelKey = 'fresh' | 'neutral' | 'tired' | 'overreaching';

export type FormLabelInfo = {
  key: FormLabelKey;
  word: string;
  /** Plain one-line meaning. */
  meaning: string;
  /** Status colour: green good, grey neutral, amber partial, red bad. Always shown with the word. */
  color: string;
};

const FORM_LABELS: Record<FormLabelKey, FormLabelInfo> = {
  fresh: { key: 'fresh', word: tk('Fresh'), meaning: tk('Rested and ready for a hard session or a race.'), color: '#4cc38a' },
  neutral: { key: 'neutral', word: tk('Neutral'), meaning: tk('Normal training balance.'), color: '#cbc4d8' },
  tired: { key: 'tired', word: tk('Tired'), meaning: tk('Carrying fatigue from recent training. Fine in a build, watch recovery.'), color: 'var(--g-partial)' },
  overreaching: { key: 'overreaching', word: tk('Overreaching'), meaning: tk('Much more fatigue than fitness. Plan easy days soon.'), color: 'var(--g-missed)' },
};

/** Thresholds match the backend (FitnessCalculator): fresh > 5, neutral −10..5, tired −30..−10, below −30 overreaching. */
export function formLabelFromValue(form: number): FormLabelKey {
  if (form > 5) return 'fresh';
  if (form >= -10) return 'neutral';
  if (form >= -30) return 'tired';
  return 'overreaching';
}

export function formLabelInfo(label: string | null | undefined, form?: number): FormLabelInfo {
  const key = (label || '').trim().toLowerCase();
  const info = key in FORM_LABELS
    ? FORM_LABELS[key as FormLabelKey]
    : FORM_LABELS[formLabelFromValue(typeof form === 'number' && Number.isFinite(form) ? form : 0)];
  return { ...info, word: t(info.word), meaning: t(info.meaning) };
}

export const FITNESS_EXPLANATION = tk(
  'Fitness is your training load averaged over 6 weeks, fatigue over the last week. Form is fitness minus fatigue: above zero you are fresh, well below zero you are tired.',
);

function finite(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export function readFitnessDays(response: FitnessResponseDto | null | undefined): FitnessDayDto[] {
  return (response?.days ?? [])
    .filter((day) => day && typeof day.date === 'string')
    .map((day) => ({
      date: day.date,
      load: finite(day.load),
      fitness: finite(day.fitness),
      fatigue: finite(day.fatigue),
      form: finite(day.form),
    }));
}

export function hasFitnessData(days: FitnessDayDto[]): boolean {
  return days.some((day) => day.load > 0 || day.fitness > 0 || day.fatigue > 0);
}

/** A "nice" step (1, 2, 2.5, 5 × 10^n) so that `span` fits in about `targetTicks` steps. */
export function niceStep(span: number, targetTicks = 4): number {
  if (!(span > 0)) return 1;
  const raw = span / targetTicks;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate * magnitude >= raw) ?? 10;
  return step * magnitude;
}

export type YScale = { min: number; max: number; ticks: number[] };

/** Y domain covering every value and zero, rounded out to nice ticks. */
export function buildYScale(days: FitnessDayDto[]): YScale {
  let low = 0;
  let high = 0;
  for (const day of days) {
    low = Math.min(low, day.form, day.fitness, day.fatigue);
    high = Math.max(high, day.form, day.fitness, day.fatigue);
  }
  if (high - low <= 0) high = 10;
  const step = niceStep(high - low);
  const min = Math.floor(low / step) * step;
  const max = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  for (let value = min; value <= max + step / 1000; value += step) ticks.push(Math.round(value * 1000) / 1000);
  return { min: min + 0, max, ticks };
}

/** "14 Oct" from "2026-10-14"; the input unchanged when it is not an ISO day. */
export function formatChartDay(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex > 11) return iso;
  const month = new Date(2000, monthIndex, 1).toLocaleDateString(getLocale(), { month: 'short' });
  return `${Number(match[3])} ${month}`;
}

export type FitnessChartPoint = FitnessDayDto & { x: number; fitnessY: number; fatigueY: number; label: string };

export type FitnessChartModel = {
  scale: YScale;
  /** Y of zero and of each tick, in viewBox units (0 = top). */
  zeroY: number;
  yTicks: Array<{ value: number; y: number; percent: number }>;
  xTicks: Array<{ label: string; x: number; percent: number }>;
  fitnessPath: string;
  fatiguePath: string;
  bars: Array<{ date: string; x: number; y: number; width: number; height: number; negative: boolean }>;
  points: FitnessChartPoint[];
};

function round(value: number) {
  return Math.round(value * 10) / 10;
}

export function buildFitnessChart(days: FitnessDayDto[], xTickCount = 4): FitnessChartModel {
  const scale = buildYScale(days);
  const span = scale.max - scale.min || 1;
  const toY = (value: number) => round(CHART_HEIGHT - ((value - scale.min) / span) * CHART_HEIGHT);
  const count = days.length;
  const slot = count > 0 ? CHART_WIDTH / count : CHART_WIDTH;
  const toX = (index: number) => round(slot * index + slot / 2);
  const zeroY = toY(0);

  const points: FitnessChartPoint[] = days.map((day, index) => ({
    ...day,
    x: toX(index),
    fitnessY: toY(day.fitness),
    fatigueY: toY(day.fatigue),
    label: formatChartDay(day.date),
  }));

  const path = (key: 'fitnessY' | 'fatigueY') =>
    points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x} ${point[key]}`).join(' ');

  // Thin bars with a gap between neighbours (at most 6 units wide, at least 1).
  const barWidth = round(Math.max(1, Math.min(6, slot * 0.6)));
  const bars = points.map((point) => {
    const y = toY(point.form);
    return {
      date: point.date,
      x: round(point.x - barWidth / 2),
      y: Math.min(y, zeroY),
      width: barWidth,
      height: round(Math.abs(zeroY - y)),
      negative: point.form < 0,
    };
  });

  const xTicks: FitnessChartModel['xTicks'] = [];
  if (count > 0) {
    const ticks = Math.max(2, Math.min(xTickCount, count));
    const seen = new Set<number>();
    for (let tick = 0; tick < ticks; tick += 1) {
      const index = Math.round((tick * (count - 1)) / (ticks - 1));
      if (seen.has(index)) continue;
      seen.add(index);
      const x = points[index].x;
      xTicks.push({ label: index === count - 1 ? t('Today') : points[index].label, x, percent: round((x / CHART_WIDTH) * 100) });
    }
  }

  return {
    scale,
    zeroY,
    yTicks: scale.ticks.map((value) => {
      const y = toY(value);
      return { value, y, percent: round((y / CHART_HEIGHT) * 100) };
    }),
    xTicks,
    fitnessPath: path('fitnessY'),
    fatiguePath: path('fatigueY'),
    bars,
    points,
  };
}

/** Index of the day nearest to a horizontal position (0..1 of the chart width). */
export function nearestDayIndex(fraction: number, count: number): number {
  if (count <= 0) return -1;
  const clamped = Math.min(1, Math.max(0, Number.isFinite(fraction) ? fraction : 1));
  return Math.min(count - 1, Math.floor(clamped * count));
}

function signed(value: number): string {
  const rounded = Math.round(value);
  const mark = getLang() === 'he' ? '‎' : '';
  if (rounded > 0) return `${mark}+${rounded}`;
  if (rounded < 0) return `${mark}−${Math.abs(rounded)}`;
  return '0';
}

export function describeDay(day: FitnessDayDto): string {
  return t('{date}: fitness {fitness}, fatigue {fatigue}, form {form}, load {load}', { date: formatChartDay(day.date), fitness: Math.round(day.fitness), fatigue: Math.round(day.fatigue), form: signed(day.form), load: Math.round(day.load) });
}

export type FitnessSummary = {
  fitness: number;
  fatigue: number;
  form: number;
  formText: string;
  label: FormLabelInfo;
  /** "Fitness +3 in the last 7 days", or null when there is no change to report. */
  rampText: string | null;
};

export function buildFitnessSummary(response: FitnessResponseDto | null | undefined, days: FitnessDayDto[]): FitnessSummary {
  const last = days[days.length - 1];
  const fitness = finite(response?.current?.fitness ?? last?.fitness);
  const fatigue = finite(response?.current?.fatigue ?? last?.fatigue);
  const form = finite(response?.current?.form ?? last?.form);
  const ramp = finite(response?.rampRate7d);
  const rampRounded = Math.round(ramp);
  return {
    fitness: Math.round(fitness),
    fatigue: Math.round(fatigue),
    form: Math.round(form),
    formText: signed(form),
    label: formLabelInfo(response?.current?.formLabel, form),
    rampText: rampRounded === 0 ? null : t('Fitness {change} in the last 7 days', { change: signed(ramp) }),
  };
}

/** Accessible description of the whole chart. */
export function describeFitnessChart(days: FitnessDayDto[], summary: FitnessSummary): string {
  if (days.length === 0) return t('No fitness data.');
  return t('Fitness, fatigue and form over the last {days} days, in TRIMP points. Today: fitness {fitness}, fatigue {fatigue}, form {form} ({word}).', { days: days.length, fitness: summary.fitness, fatigue: summary.fatigue, form: summary.formText, word: summary.label.word });
}
