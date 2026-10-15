// The two paces the app shows for a recorded run, each with one label and one formatter. Use these
// wherever a run's pace is shown so the same field always carries the same name.
//
// Avg pace — `avgPace` on workout summaries (list, Home, comparison) and on workout details. The whole
// activity: total timer time ÷ total distance, so warm-up, recoveries, rests and cool-down count, and time
// with the watch paused does not.
//
// Run pace — `actualRunAvgPaceSecondsPerKm` on workout summaries. Only the laps mapped to the plan's run
// steps: no warm-up, recovery, rest or cool-down. The backend sets it only for runs linked to a planned
// workout; it is null for everything else, so it never replaces Avg pace.
import { formatPace, formatPaceText } from './formatters.ts';
import { tk } from '../i18n/i18n.ts';

// English source labels: render them with t(AVG_PACE_LABEL).
export const AVG_PACE_LABEL = tk('Avg pace');
export const RUN_PACE_LABEL = tk('Run pace');

/** Avg pace from the API text ("05:02"), as "5:02 /km"; an em dash when missing. */
export function formatAvgPace(avgPace: string | null | undefined) {
  return formatPaceText(avgPace);
}

/** Run pace in seconds per km, or null when the run has none (not linked to a plan, or no valid laps). */
export function getRunPaceSeconds(actualRunAvgPaceSecondsPerKm: number | null | undefined) {
  return typeof actualRunAvgPaceSecondsPerKm === 'number'
    && Number.isFinite(actualRunAvgPaceSecondsPerKm)
    && actualRunAvgPaceSecondsPerKm > 0
    ? actualRunAvgPaceSecondsPerKm
    : null;
}

/** Run pace as "5:02 /km"; an em dash when the run has none. */
export function formatRunPace(actualRunAvgPaceSecondsPerKm: number | null | undefined) {
  return formatPace(getRunPaceSeconds(actualRunAvgPaceSecondsPerKm));
}
