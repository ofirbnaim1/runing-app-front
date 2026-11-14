import { apiClient, cachedGet } from './client';
import type { RaceGoalSource, RaceGoalStatus } from './range-events-contracts';

// ---- Race-time forecasts (coach only; athletes see only the approved goal) -------------------------

export type RaceForecastSignalKey = 'pr' | 'key' | 'all';
export type RaceForecastConfidence = 'high' | 'medium' | 'low';

export interface RaceForecastSignal {
  key: RaceForecastSignalKey;
  vdot: number;
  /** 0..1: how much data backs the signal. */
  coverage: number;
  /** Share in the blend (sums to 1). */
  weight: number;
  count: number;
  /** The race time this signal alone predicts. */
  timeSeconds: number;
}

export interface RaceForecastReadiness {
  /** 0..1 */
  ratio: number;
  weeklyKm: number;
  needWeeklyKm: number;
  longestKm: number;
  needLongKm: number;
  missedWeeks: number;
  /** Model 4: share of the readiness penalty that applies (0 when the evidence is at the race distance). */
  distanceShare?: number | null;
}

export interface RaceForecastEffort {
  /** race = a calendar race with its result (model 4). */
  kind: 'pr' | 'race' | 'race_like';
  eventId?: string | null;
  title?: string | null;
  /** Climb of the run and its time on a flat course; null without climb data (model 4). */
  ascentM?: number | null;
  flatSeconds?: number | null;
  /** The race time at the forecast distance this effort alone is worth (model 4). */
  equivalentSeconds?: number | null;
  date?: string | null;
  km: number;
  seconds: number;
  avgHr?: number | null;
  vdot: number;
  ageMonths: number;
  weight: number;
  activityId?: string | null;
}

export interface RaceForecastBlock {
  date: string;
  activityId: string;
  km: number;
  seconds: number;
  avgHr: number;
  vdot: number;
}

/** blend + shift + floor + readiness + continuity = the model time (before calibration.seconds). */
export interface RaceForecastLadder {
  blendSeconds: number;
  /** ≥ 0: the sources disagree, so the forecast leans to the careful side. */
  shiftSeconds: number;
  /** ≤ 0: a recent race-like effort the forecast may not be slower than. */
  floorSeconds: number;
  floorApplied: boolean;
  /** ≥ 0: weekly km / long run under what the distance needs. */
  readinessSeconds: number;
  /** ≥ 0: missed weeks. */
  continuitySeconds: number;
  /** ≥ 0: the climb of the race course (model 4). */
  courseSeconds?: number;
}

export interface RaceForecastSteadyRun {
  date: string;
  activityId: string;
  km: number;
  seconds: number;
  avgHr: number;
  vdot: number;
  ascentM?: number | null;
  flatSeconds?: number | null;
}

/** How heart rate is read for this athlete (model 4). */
export interface RaceForecastHrModel {
  maxHr: number;
  profileMaxHr?: number | null;
  /** Second highest run max of 6 months. */
  observedMaxHr?: number | null;
  restingHr?: number | null;
  /** Effort is multiplied by this; above 1 = harder than the heart rate shows. */
  ratio: number;
  /** Own race results behind the ratio. */
  races: number;
  priorRatio: number;
}

/** A run or session that was looked at and did not count (model 4). */
export interface RaceForecastSkipped {
  source: 'key' | 'all';
  date: string;
  activityId?: string | null;
  name?: string | null;
  reason: 'steps_differ' | 'slower_than_plan' | 'no_hr' | 'hr_low' | 'hr_high' | string;
}

/** One planned run step of a key session: all its reps, without the rests. */
export interface RaceForecastMainPart {
  /** Daniels anchor of the step: threshold, interval, 5k, 10k, half, marathon. */
  kind: string;
  reps: number;
  km: number;
  /** Seconds per km slower than the anchor (progressions: M+15s); 0 when on the anchor. */
  offsetSeconds: number;
  actualPaceSeconds: number;
  /** The pace on a flat course; null without climb data (model 4). */
  flatPaceSeconds?: number | null;
  targetPaceSeconds: number;
  vdot: number;
}

/** A key session of the last 6 weeks and the VDOT its main parts show. */
export interface RaceForecastMainSession {
  date: string;
  activityId?: string | null;
  name: string;
  vdot: number;
  parts: RaceForecastMainPart[];
}

export interface RaceForecast {
  modelVersion: number;
  asOf: string;
  distanceKm: number;
  vdot: number;
  forecastSeconds: number;
  conservativeSeconds: number;
  ambitiousSeconds: number;
  spread: number;
  confidence: RaceForecastConfidence;
  signalSpreadVdot: number;
  conservativeShiftVdot: number;
  floorVdot?: number | null;
  signals: RaceForecastSignal[];
  readiness: RaceForecastReadiness;
  easyPaceSeconds?: number | null;
  maxHr?: number | null;
  steadyRuns: number;
  efforts: RaceForecastEffort[];
  blocks: RaceForecastBlock[];
  /** Key sessions behind the "key" signal; when present they replace the heart-rate blocks. */
  mainParts?: RaceForecastMainSession[] | null;
  /** The steady runs behind the "all" signal, newest first (model 3 on). */
  steadyList?: RaceForecastSteadyRun[] | null;
  /** Whole-second steps from the signal blend to the model time; they sum to uncalibratedSeconds (model 3 on). */
  ladder?: RaceForecastLadder | null;
  /** The model time before the personal calibration (null on forecasts from before it). */
  uncalibratedSeconds?: number | null;
  /** Personal calibration from the athlete's own race results; null until the first result. */
  calibration?: RaceForecastCalibration | null;
  hrModel?: RaceForecastHrModel | null;
  /** The model time on a flat course, before the race course's climb (model 4). */
  flatSeconds?: number | null;
  courseAscentM?: number | null;
  skipped?: RaceForecastSkipped[] | null;
  /** model | history: the range comes from the gaps of this model's earlier forecasts. */
  rangeSource?: 'model' | 'history' | string | null;
  rangeRaces?: number | null;
}

/** How much the athlete's past races moved the forecast (positive = slower). */
export interface RaceForecastCalibration {
  percent: number;
  /** Seconds added to this forecast (negative = faster). */
  seconds: number;
  /** The races that count (last 12 months, not excluded), newest first. */
  races: RaceForecastCalibrationRace[];
}

export interface RaceForecastCalibrationRace {
  eventId: string;
  title: string;
  date: string;
  /** The uncalibrated forecast and the result. */
  forecastSeconds: number;
  actualSeconds: number;
  /** After the ±4% cap; positive = slower than the forecast. */
  gapPercent: number;
  /** 1 on the forecast day, halving every 6 months. */
  weight: number;
}

export interface RaceForecastItem {
  eventId: string;
  athleteId: string;
  athleteName: string;
  title: string;
  date: string;
  daysUntil: number;
  distanceKm: number;
  racePriority?: string | null;
  status: string;
  athleteGoalTime?: string | null;
  athleteGoalSeconds?: number | null;
  approvedGoalTime?: string | null;
  approvedGoalSeconds?: number | null;
  approvedGoalSource?: RaceGoalSource | null;
  approvedAt?: string | null;
  goalStatus: RaceGoalStatus;
  forecast?: RaceForecast | null;
  notEnoughData: boolean;
  forecastComputedAt?: string | null;
  /** True from the race day on: the forecast no longer follows new runs. */
  forecastFrozen: boolean;
  actualSeconds?: number | null;
  actualDistanceKm?: number | null;
  actualActivityId?: string | null;
  /** A course the watch measured short: the result as its time over the race distance (same VDOT). The gaps use it. */
  actualAtRaceDistanceSeconds?: number | null;
  /** (forecast − result) / result in %; negative = forecast was faster than the result. */
  gapPercent?: number | null;
  approvedGapPercent?: number | null;
  withinRange?: boolean | null;
  /** The coach chose not to calibrate by this race. */
  calibrationExcluded?: boolean;
  /** While this race counts: the athlete's calibration today and its seconds at this race's distance. */
  calibrationAfter?: { percent: number; seconds: number } | null;
}

export interface RaceForecastDetail {
  race: RaceForecastItem;
  pastRaces: RaceForecastItem[];
}

export interface RaceForecastAccuracy {
  items: RaceForecastItem[];
  checkedCount: number;
  pendingCount: number;
  meanGapPercent?: number | null;
  withinRangePercent?: number | null;
  comparedCount: number;
  systemMeanGapPercent?: number | null;
  approvedMeanGapPercent?: number | null;
}

/** A what-if forecast for an athlete and a distance, without a race (nothing is saved). */
export interface AthleteRaceForecast {
  athleteId: string;
  athleteName: string;
  distanceKm: number;
  /** False: no Garmin connection, so no runs to forecast from. */
  garminConnected: boolean;
  forecast?: RaceForecast | null;
  /** Garmin is connected but the last 12 weeks hold too few runs. */
  notEnoughData: boolean;
  /** The athlete's next race at this distance (if any): the forecast can become its goal. */
  upcomingRace?: { eventId: string; title: string; date: string; approvedGoalSeconds?: number | null; athleteGoalSeconds?: number | null } | null;
}

export interface ApproveRaceGoalInput {
  source: RaceGoalSource;
  /** source 'coach' only: 60..86399. */
  goalSeconds?: number;
}

/** Athlete races in the next 14 days whose goal waits for the coach. */
export async function getRaceForecastSuggestions(clubId: string) {
  const response = await cachedGet<{ items: RaceForecastItem[] }>('/api/coach/race-forecasts/suggestions', { params: { clubId } });
  return response.data.items;
}

export async function getRaceForecastAccuracy(clubId: string) {
  const response = await cachedGet<RaceForecastAccuracy>('/api/coach/race-forecasts/accuracy', { params: { clubId } });
  return response.data;
}

export async function getRaceForecastDetail(clubId: string, eventId: string) {
  const response = await cachedGet<RaceForecastDetail>(`/api/coach/race-forecasts/${encodeURIComponent(eventId)}`, { params: { clubId } });
  return response.data;
}

export async function getAthleteRaceForecast(clubId: string, athleteId: string, distanceKm: number) {
  const response = await cachedGet<AthleteRaceForecast>(
    `/api/coach/race-forecasts/athletes/${encodeURIComponent(athleteId)}`, { params: { clubId, distanceKm } });
  return response.data;
}

/** "Do not calibrate by this race" (exclude = true) and back. */
export async function setRaceCalibrationExcluded(clubId: string, eventId: string, exclude: boolean) {
  const response = await apiClient.post<RaceForecastItem>(
    `/api/coach/race-forecasts/${encodeURIComponent(eventId)}/calibration`, { exclude }, { params: { clubId } });
  return response.data;
}

export async function approveRaceGoal(clubId: string, eventId: string, input: ApproveRaceGoalInput) {
  const response = await apiClient.post<RaceForecastItem>(
    `/api/coach/race-forecasts/${encodeURIComponent(eventId)}/approve`, input, { params: { clubId } });
  return response.data;
}
