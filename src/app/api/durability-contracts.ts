// Coach only: durability of long runs (heart rate against pace). Mirrors Models/Api/Responses/DurabilityResponses.cs.

export type DurabilityStatus = 'ok' | 'no_stream' | 'no_heart_rate' | 'too_short' | 'too_slow' | 'no_baseline';

/** HR = interceptBpm + slopeBpmPerMps × speed (m/s): what each pace costs the athlete while fresh. */
export type DurabilityFreshLineDto = {
  interceptBpm: number;
  slopeBpmPerMps: number;
  windowCount: number;
  sdBpm: number;
};

export type DurabilityPaceHrDto = {
  paceSecondsPerKm: number;
  hr: number;
  expectedHr: number;
};

export type DurabilityWindowDto = {
  /** Middle of the 5-minute window, moving minutes. */
  minute: number;
  paceSecondsPerKm: number;
  hr: number;
  expectedHr: number;
  efficiencyPct: number;
  excluded: 'warmup' | 'cooldown' | null;
};

export type DurabilityRunDto = {
  activityId: string;
  date: string;
  workoutName: string;
  planned: boolean;
  status: DurabilityStatus;
  movingMinutes: number;
  distanceKm: number | null;
  /** Moving minute where the heart started to work harder and did not come back; null = held to the end. */
  heldMinutes: number | null;
  breakKm: number | null;
  workEndMinutes: number;
  decouplingPct: number | null;
  endExcessBpm: number | null;
  lowestEfficiencyPct: number | null;
  half1: DurabilityPaceHrDto | null;
  half2: DurabilityPaceHrDto | null;
  tail: DurabilityPaceHrDto | null;
  windows: DurabilityWindowDto[];
};

export type DurabilityRulesDto = {
  minMovingMinutes: number;
  breakBelowPct: number;
  recoverAbovePct: number;
};

export type DurabilityRunResponse = {
  run: DurabilityRunDto;
  freshLine: DurabilityFreshLineDto | null;
  rules: DurabilityRulesDto;
};

export type DurabilityTrendResponse = {
  runs: DurabilityRunDto[];
  skipped: DurabilityRunDto[];
  freshLine: DurabilityFreshLineDto | null;
  rules: DurabilityRulesDto;
  days: number;
};
