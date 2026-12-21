// Daniels & Gilbert, as the backend RaceForecastCalculator: the VDOT a race result is worth.
// Pure, so the race forecast and the personal-best tiles share one formula.

function oxygenCost(metersPerMinute: number) {
  return -4.6 + 0.182258 * metersPerMinute + 0.000104 * metersPerMinute * metersPerMinute;
}

function sustainableFraction(minutes: number) {
  return 0.8 + 0.1894393 * Math.exp(-0.012778 * minutes) + 0.2989558 * Math.exp(-0.1932605 * minutes);
}

/** The VDOT of running `km` in `seconds` (unrounded). */
export function raceVdot(km: number, seconds: number): number {
  const minutes = seconds / 60;
  return oxygenCost((km * 1000) / minutes) / sustainableFraction(minutes);
}
