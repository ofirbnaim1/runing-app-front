// Pure scale and tick logic for the hand-drawn Glass charts (weekly bars, home mileage, compare lines).
// No React, so it runs under `node --test`. Positions are percentages so the charts stay fluid at 360px.

export type LinearTicks = {
  /** Bottom of the axis (0 for bar charts). */
  min: number;
  /** Top of the axis, a "nice" number at or above the data max. */
  max: number;
  step: number;
  /** Tick values from min to max, inclusive. */
  ticks: number[];
};

const NICE_STEPS = [1, 2, 2.5, 5, 10];

function finite(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Smallest "nice" step (1, 2, 2.5, 5 × 10^k) that is at least `raw`. */
export function niceStep(raw: number): number {
  if (!finite(raw) || raw <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / magnitude;
  const nice = NICE_STEPS.find((candidate) => candidate >= fraction - 1e-9) ?? 10;
  return round(nice * magnitude);
}

function round(value: number) {
  return Math.round(value * 1e6) / 1e6;
}

/**
 * Ticks for a bar chart that starts at zero: about `targetCount` intervals with a nice step, and a top
 * tick at or above the largest value. All-zero or empty data still gives a usable 0..1 axis.
 */
export function zeroBasedTicks(values: ReadonlyArray<number | null | undefined>, targetCount = 4): LinearTicks {
  const max = Math.max(0, ...values.filter(finite));
  if (max <= 0) return { min: 0, max: 1, step: 0.5, ticks: [0, 0.5, 1] };
  const step = niceStep(max / Math.max(1, targetCount));
  const top = round(Math.ceil(max / step - 1e-9) * step);
  const ticks: number[] = [];
  for (let value = 0; value <= top + step / 1000; value += step) ticks.push(round(value));
  return { min: 0, max: top, step, ticks };
}

/**
 * Ticks for a line chart around the data (pace, heart rate): the range is padded to whole steps and
 * never collapses when every value is the same. `minStep` keeps pace ticks at 5 s or more.
 */
export function rangeTicks(values: ReadonlyArray<number | null | undefined>, targetCount = 3, minStep = 1): LinearTicks {
  const data = values.filter(finite);
  if (data.length === 0) return { min: 0, max: 1, step: 1, ticks: [0, 1] };
  let low = Math.min(...data);
  let high = Math.max(...data);
  if (high - low < minStep) {
    low -= minStep;
    high += minStep;
  }
  const step = Math.max(minStep, niceStep((high - low) / Math.max(1, targetCount)));
  const min = round(Math.floor(low / step + 1e-9) * step);
  let max = round(Math.ceil(high / step - 1e-9) * step);
  if (max <= min) max = round(min + step);
  const ticks: number[] = [];
  for (let value = min; value <= max + step / 1000; value += step) ticks.push(round(value));
  return { min, max, step, ticks };
}

/** Pace steps are whole seconds that read well on a clock: 5, 10, 15, 20, 30 s, 1 min, 2 min... */
const PACE_STEPS = [5, 10, 15, 20, 30, 60, 120, 300];

/** Ticks for pace in seconds per km. */
export function paceTicks(values: ReadonlyArray<number | null | undefined>, targetCount = 3): LinearTicks {
  const data = values.filter(finite);
  if (data.length === 0) return { min: 0, max: 60, step: 30, ticks: [0, 30, 60] };
  let low = Math.min(...data);
  let high = Math.max(...data);
  if (high - low < 10) {
    low -= 5;
    high += 5;
  }
  const raw = (high - low) / Math.max(1, targetCount);
  const step = PACE_STEPS.find((candidate) => candidate >= raw) ?? 600;
  const min = Math.max(0, Math.floor(low / step) * step);
  let max = Math.ceil(high / step) * step;
  if (max <= min) max = min + step;
  const ticks: number[] = [];
  for (let value = min; value <= max; value += step) ticks.push(value);
  return { min, max, step, ticks };
}

/**
 * Value -> position in percent from the BOTTOM of the plot (0 = axis min, 100 = axis max), clamped.
 * `inverted` puts the min at the top, e.g. pace where a lower (faster) value is drawn higher.
 */
export function toPlotPercent(value: number, axis: Pick<LinearTicks, 'min' | 'max'>, inverted = false): number {
  const span = axis.max - axis.min;
  if (!finite(value) || span <= 0) return 0;
  const share = Math.min(1, Math.max(0, (value - axis.min) / span));
  return round((inverted ? 1 - share : share) * 100);
}

/** Bar height in percent; a value above zero always shows at least `minPercent` so it is visible. */
export function toBarPercent(value: number | null | undefined, axis: Pick<LinearTicks, 'min' | 'max'>, minPercent = 1.5): number {
  if (!finite(value) || value <= 0) return 0;
  return Math.max(minPercent, toPlotPercent(value, axis));
}

/**
 * Which x labels to print when there is not room for all of them: the first, the last and evenly
 * spaced ones between, at most `maxLabels`. Returns the indexes to label.
 */
export function pickLabelIndexes(count: number, maxLabels: number): number[] {
  if (count <= 0) return [];
  const limit = Math.max(1, Math.floor(maxLabels));
  if (count <= limit) return Array.from({ length: count }, (_, index) => index);
  if (limit === 1) return [count - 1];
  const indexes = new Set<number>();
  for (let slot = 0; slot < limit; slot += 1) {
    indexes.add(Math.round((slot * (count - 1)) / (limit - 1)));
  }
  return [...indexes].sort((a, b) => a - b);
}

/** Tick text for km / hours / load: whole numbers stay whole, otherwise one decimal (2.5, 0.5). */
export function formatTickNumber(value: number): string {
  if (!finite(value)) return '';
  if (Math.abs(value - Math.round(value)) < 1e-6) return String(Math.round(value));
  return (Math.round(value * 10) / 10).toFixed(1);
}

/** Pace tick text from seconds per km: "4:30". */
export function formatPaceTick(seconds: number): string {
  if (!finite(seconds) || seconds < 0) return '';
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Axis for a chart that has a zero baseline with bars both above and below it (differences from a
 * reference). The axis always contains zero; ticks are multiples of a nice step, from below the lowest
 * bar to above the highest.
 */
export function divergingTicks(values: ReadonlyArray<number | null | undefined>, targetCount = 4): LinearTicks {
  const data = values.filter(finite);
  const low = Math.min(0, ...data);
  const high = Math.max(0, ...data);
  if (high === 0 && low === 0) return { min: -1, max: 1, step: 1, ticks: [-1, 0, 1] };
  const step = niceStep((high - low) / Math.max(1, targetCount));
  const min = round(Math.floor(low / step + 1e-9) * step);
  const max = round(Math.ceil(high / step - 1e-9) * step);
  const ticks: number[] = [];
  for (let value = min; value <= max + step / 1000; value += step) ticks.push(round(value));
  return { min, max, step, ticks };
}
