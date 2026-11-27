// The intake questionnaire ("היכרות"): option lists, the per-screen checks and the answer helpers. Pure, so it
// runs under `node --test`. Choice answers are stable keys; the Hebrew lives in i18n/he/intake.ts.
import { tk } from '../i18n/i18n.ts';
import type { AuthMeDto, CompleteOnboardingRequestDto, IntakeAnswersDto, IntakeResultDto, OnboardingNoResultChoice } from '../api/contracts';
import { buildOnboardingRequest, EASY_PACE_RANGE } from './onboarding.ts';

export const INTAKE_PATH = '/intake';
export const INTAKE_SCREEN_COUNT = 6;

export const INTAKE_SCREENS: readonly { title: string; subtitle: string }[] = [
  { title: tk('About you'), subtitle: tk('A few basic details') },
  { title: tk('Time for training'), subtitle: tk('So I fit the weekly plan to you') },
  { title: tk('Sports background'), subtitle: tk('Every sport you did, even if years ago') },
  { title: tk('Running today'), subtitle: tk('How the last three months looked') },
  { title: tk('Body and health'), subtitle: tk('To keep you safe from injuries') },
  { title: tk('The goal'), subtitle: tk('Where you would like to get to') },
];

type Option<T extends string> = { value: T; label: string };

/** A number range kept left to right in Hebrew ("5–10", never "10–5"). */
const ltr = (range: string) => `⁦${range}⁩`;

export const SLEEP_OPTIONS: Option<NonNullable<IntakeAnswersDto['sleepHours']>>[] = [
  { value: 'lt6', label: tk('Less than 6') },
  { value: '6-7', label: ltr('6–7') },
  { value: '7-8', label: ltr('7–8') },
  { value: 'gt8', label: tk('More than 8') },
];

export const SPORT_HOURS_OPTIONS: Option<NonNullable<IntakeAnswersDto['weeklySportHours']>>[] = [
  { value: 'lt3', label: tk('Up to 3') },
  { value: '3-5', label: ltr('3–5') },
  { value: '5-7', label: ltr('5–7') },
  { value: '7-10', label: ltr('7–10') },
  { value: 'gt10', label: tk('More than 10') },
];

/** 0 = Sunday ... 6 = Saturday. */
export const REST_DAY_LABELS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'] as const;

export const SPORT_OPTIONS: Option<string>[] = [
  { value: 'running', label: tk('Running') },
  { value: 'football', label: tk('Football') },
  { value: 'basketball', label: tk('Basketball') },
  { value: 'swimming', label: tk('Swimming') },
  { value: 'cycling', label: tk('Cycling') },
  { value: 'gym', label: tk('Gym') },
  { value: 'crossfit', label: tk('CrossFit') },
  { value: 'yoga', label: tk('Yoga / Pilates') },
  { value: 'martial_arts', label: tk('Martial arts') },
  { value: 'other', label: tk('Other') },
];

export const SPORT_YEARS_OPTIONS: Option<NonNullable<IntakeAnswersDto['mainSportYears']>>[] = [
  { value: 'lt1', label: tk('Less than a year') },
  { value: '1-3', label: ltr('1–3') },
  { value: '3-5', label: ltr('3–5') },
  { value: '5-10', label: ltr('5–10') },
  { value: 'gt10', label: tk('More than 10') },
];

export const RUNS_PER_WEEK_OPTIONS: Option<NonNullable<IntakeAnswersDto['runsPerWeek']>>[] =
  (['1', '2', '3', '4', '5', '6+'] as const).map((value) => ({ value, label: value }));

export const STRENGTH_OPTIONS: Option<NonNullable<IntakeAnswersDto['strengthFrequency']>>[] = [
  { value: '1', label: tk('Once a week') },
  { value: '2', label: tk('Twice') },
  { value: '3+', label: tk('3 or more') },
];

export const SHOES_OPTIONS: Option<NonNullable<IntakeAnswersDto['shoesAge']>>[] = [
  { value: 'lt3m', label: tk('Less than 3 months') },
  { value: '3-6m', label: tk('3–6 months') },
  { value: '6-12m', label: tk('6–12 months') },
  { value: 'gt1y', label: tk('More than a year') },
  { value: 'none', label: tk('I have no running shoes') },
];

export const SEX_OPTIONS: Option<NonNullable<IntakeAnswersDto['sex']>>[] = [
  { value: 'male', label: tk('Male') },
  { value: 'female', label: tk('Female') },
  { value: 'other', label: tk('Other') },
];

export const LAST_RAN_OPTIONS: Option<NonNullable<IntakeAnswersDto['lastRan']>>[] = [
  { value: '3-6m', label: tk('3–6 months ago') },
  { value: '6-12m', label: tk('Half a year to a year ago') },
  { value: '1-3y', label: tk('1–3 years ago') },
  { value: 'gt3y', label: tk('More than 3 years ago') },
  { value: 'never', label: tk('Never') },
];

export const CONSECUTIVE_WEEKS_OPTIONS: Option<NonNullable<IntakeAnswersDto['consecutiveWeeks']>>[] = [
  { value: 'lt4', label: tk('Less than 4') },
  { value: '4-8', label: ltr('4–8') },
  { value: '8-12', label: ltr('8–12') },
  { value: 'gt12', label: tk('More than 12') },
];

export const ROUTE_OPTIONS: Option<NonNullable<IntakeResultDto['route']>>[] = [
  { value: 'flat', label: tk('Flat') },
  { value: 'hills', label: tk('With climbs') },
  { value: 'track', label: tk('Athletics track') },
  { value: 'other', label: tk('Other') },
];

export const PAIN_NOW_OPTIONS: Option<NonNullable<IntakeAnswersDto['painNow']>>[] = [
  { value: 'none', label: tk('No') },
  { value: 'mild', label: tk('Mild') },
  { value: 'limits', label: tk('It gets in the way of running') },
];

export const INJURY_SINCE_OPTIONS: Option<NonNullable<IntakeAnswersDto['injurySince']>>[] = [
  { value: 'lt3m', label: tk('Up to 3 months') },
  { value: '3-12m', label: tk('3–12 months') },
  { value: 'gt1y', label: tk('More than a year') },
];

export const RACE_DISTANCE_OPTIONS: Option<NonNullable<IntakeAnswersDto['raceDistance']>>[] = [
  { value: '5k', label: tk('5 km') },
  { value: '10k', label: tk('10 km') },
  { value: '15k', label: tk('15 km') },
  { value: 'half', label: tk('Half marathon') },
  { value: 'marathon', label: tk('Marathon') },
  { value: 'other', label: tk('Other') },
];

export const MAX_HR_RANGE = { min: 120, max: 230 } as const;

/** The birth years the screen accepts: from 1930 up to ten years ago. */
export function isBirthYearValid(year: number | null | undefined, today: string): boolean {
  const thisYear = Number(today.slice(0, 4));
  return year != null && Number.isInteger(year) && year >= 1930 && year <= thisYear - 10;
}

/** A typed date of birth "10.7.1990" (or with / or -) as yyyy-MM-dd; null when it is not a real date. */
export function parseBirthDate(text: string): string | null {
  const match = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** yyyy-MM-dd shown the way the athlete types it: 10.07.1990. */
export function birthDateText(iso: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  return match ? `${match[3]}.${match[2]}.${match[1]}` : '';
}

/** A result over a year old: kept as a record, the coach checks it before any pace comes from it. */
export function isResultOld(date: string, today: string): boolean {
  if (!date) return false;
  const yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  return date < yearAgo;
}

/** Pain right now, or an injury from the last three months: the first week starts carefully. */
export function needsCareNotice(answers: Pick<IntakeAnswersDto, 'painNow' | 'injured' | 'injurySince'>): boolean {
  return (answers.painNow === 'mild' || answers.painNow === 'limits') || (answers.injured === true && answers.injurySince === 'lt3m');
}

export const GOAL_OPTIONS: Option<NonNullable<IntakeAnswersDto['goalKind']>>[] = [
  { value: 'race', label: tk('A specific race') },
  { value: 'improve', label: tk('Improve a result') },
  { value: 'start', label: tk('Start running') },
  { value: 'comeback', label: tk('Get back in shape') },
  { value: 'health', label: tk('Health and routine') },
  { value: 'other', label: tk('Other') },
];

/**
 * The Home card shows only while the coach asked for an update. New athletes fill the questionnaire in the
 * onboarding; athletes from before it are not asked to (owner, 2026-11-23), so `needed` alone never shows it.
 */
export function isIntakeCardShown(auth: Pick<AuthMeDto, 'intake' | 'onboarding'> | null | undefined): boolean {
  if (!auth?.intake || auth.onboarding?.required) return false;
  return auth.intake.requested;
}

/** Off → picked → ★ main sport → off. One main sport; "no sport" clears every sport. */
export function toggleSport(answers: IntakeAnswersDto, sport: string): IntakeAnswersDto {
  const sports = answers.sports ?? [];
  const picked = sports.includes(sport);
  if (!picked) return { ...answers, sports: [...sports, sport], noSport: false };
  if (answers.mainSport !== sport) return { ...answers, mainSport: sport };
  const rest = sports.filter((item) => item !== sport);
  return { ...answers, sports: rest, mainSport: null, sportsOther: sport === 'other' ? null : answers.sportsOther };
}

export function setNoSport(answers: IntakeAnswersDto): IntakeAnswersDto {
  const on = !answers.noSport;
  return on
    ? { ...answers, noSport: true, sports: [], mainSport: null, sportsOther: null, mainSportYears: null }
    : { ...answers, noSport: false };
}

/** The sport the years question is about: the ★ one, or the only one picked. */
export function mainSportOf(answers: IntakeAnswersDto): string | null {
  const sports = answers.sports ?? [];
  if (answers.mainSport && sports.includes(answers.mainSport)) return answers.mainSport;
  return sports.length === 1 ? sports[0] : null;
}

/** The days the athlete can run (0 = Sunday). The long-run day goes when its day is no longer a run day. */
export function toggleRunDay(answers: IntakeAnswersDto, day: number): IntakeAnswersDto {
  const days = answers.runDays ?? [];
  const next = days.includes(day) ? days.filter((item) => item !== day) : [...days, day].sort((a, b) => a - b);
  const longRunDay = answers.longRunDay != null && next.includes(answers.longRunDay) ? answers.longRunDay : null;
  return { ...answers, runDays: next, longRunDay };
}

/** A run day for the long run, or "any" (no preference). */
export function setLongRunDay(answers: IntakeAnswersDto, day: number | 'any'): IntakeAnswersDto {
  return day === 'any'
    ? { ...answers, longRunDay: null, noLongRunPreference: true }
    : { ...answers, longRunDay: day, noLongRunPreference: false };
}

export type ResultDraft = { distance: IntakeResultDto['distance'] | ''; time: string; timeSeconds: number | null; date: string; route?: IntakeResultDto['route'] };

export function isResultComplete(result: ResultDraft, today: string): boolean {
  return Boolean(result.distance && result.timeSeconds && result.timeSeconds > 0 && result.date && result.date <= today);
}

export type IntakeScreenContext = {
  today: string;
  /** "האם יש לך תוצאה…": '' until answered (the answer itself is not stored, only the results). */
  hasResult: 'yes' | 'no' | '';
  results: readonly ResultDraft[];
};

/** The self-estimated paces the athlete may type (seconds per km). */
export const SELF_EASY_PACE_RANGE = { min: 180, max: 900 } as const;
export const SELF_THRESHOLD_PACE_RANGE = { min: 150, max: 600 } as const;
const inRange = (value: number | null | undefined, range: { min: number; max: number }) => value != null && value >= range.min && value <= range.max;

export const CHOOSE_ONE = tk('Choose one of the options.');

/** The errors of one screen (1-6), keyed by question; empty when the athlete can go on. */
export function intakeScreenErrors(screen: number, answers: IntakeAnswersDto, context: IntakeScreenContext): Record<string, string> {
  const errors: Record<string, string> = {};
  const need = (key: string, ok: boolean, message: string = CHOOSE_ONE) => { if (!ok) errors[key] = message; };
  switch (screen) {
    case 1:
      // The full date: the birthday push needs the day and the month (older answers hold the year only).
      if (!answers.birthDate) errors.birthSex = tk('Fill in the full date of birth, for example 10.07.1990.');
      else if (!isBirthYearValid(Number(answers.birthDate.slice(0, 4)), context.today)) errors.birthSex = tk('The date of birth is not valid.');
      else need('birthSex', Boolean(answers.sex));
      need('sleepHours', Boolean(answers.sleepHours));
      break;
    case 2:
      need('weeklySportHours', Boolean(answers.weeklySportHours));
      need('runDays', (answers.runDays?.length ?? 0) > 0, tk('Choose at least one day.'));
      if ((answers.runDays?.length ?? 0) > 0) need('longRunDay', answers.longRunDay != null || Boolean(answers.noLongRunPreference));
      need('gymAccess', answers.gymAccess != null);
      break;
    case 3: {
      const sports = answers.sports ?? [];
      need('sports', sports.length > 0 || Boolean(answers.noSport));
      if (sports.length > 0) need('mainSportYears', Boolean(answers.mainSportYears));
      need('ranBefore', answers.ranBefore != null);
      break;
    }
    case 4:
      need('ranLast3Months', answers.ranLast3Months != null);
      if (answers.ranLast3Months === false) need('lastRan', Boolean(answers.lastRan));
      if (answers.ranLast3Months) {
        need('runsPerWeek', Boolean(answers.runsPerWeek));
        need('weeklyKm', (answers.weeklyKm ?? 0) > 0, tk('Fill in the km per week.'));
        need('consecutiveWeeks', Boolean(answers.consecutiveWeeks));
      }
      need('hasResult', context.hasResult !== '');
      if (context.hasResult === 'yes') {
        need('results', context.results.length > 0 && context.results.every((result) => isResultComplete(result, context.today)),
          tk('Choose a distance and fill in the time and the date.'));
      }
      if (context.hasResult === 'no') {
        need('easyPace', inRange(answers.easyPaceSeconds, SELF_EASY_PACE_RANGE) || Boolean(answers.easyPaceUnknown),
          tk('Fill in a pace, for example 6:15, or choose "I don’t know".'));
        if (answers.thresholdKnown == null) errors.threshold = CHOOSE_ONE;
        else if (answers.thresholdKnown && !inRange(answers.thresholdPaceSeconds, SELF_THRESHOLD_PACE_RANGE)) errors.threshold = tk('Fill in your threshold pace.');
      }
      if (answers.maxHrKnown && !inRange(answers.maxHr, MAX_HR_RANGE)) errors.maxHr = tk('Fill in a heart rate between 120 and 230.');
      break;
    case 5:
      need('painNow', Boolean(answers.painNow));
      need('injured', answers.injured != null);
      if (answers.injured) need('injurySince', Boolean(answers.injurySince), tk('Choose since when.'));
      need('strength', answers.strength != null);
      if (answers.strength) need('strengthFrequency', Boolean(answers.strengthFrequency), tk('Choose how often.'));
      need('shoesAge', Boolean(answers.shoesAge));
      break;
    case 6:
      need('goalKind', Boolean(answers.goalKind));
      if (answers.goalKind === 'race') {
        need('raceDistance', Boolean(answers.raceDistance) && (answers.raceDistance !== 'other' || Boolean(answers.raceDistanceOther?.trim())),
          answers.raceDistance === 'other' ? tk('Write the distance.') : CHOOSE_ONE);
        need('raceDate', Boolean(answers.raceDate) && answers.raceDate! >= context.today,
          answers.raceDate ? tk('The race date has passed.') : tk('Fill in the race date.'));
      }
      if (answers.goalKind === 'improve') {
        if (!answers.improveDistance) errors.improve = tk('Choose the distance you want to improve.');
        else if (!answers.improveCurrentSeconds || !answers.improveTargetSeconds) errors.improve = tk('Fill in today’s result and the goal time.');
        else if (answers.improveTargetSeconds >= answers.improveCurrentSeconds) errors.improve = tk('The goal time should be faster than today’s result.');
      }
      break;
    default:
      break;
  }
  return errors;
}

/** The answers with the results of screen 4 and nothing a "no" hid. */
export function intakeAnswersToSave(answers: IntakeAnswersDto, context: Pick<IntakeScreenContext, 'hasResult' | 'results' | 'today'>): IntakeAnswersDto {
  const results: IntakeResultDto[] = context.hasResult === 'yes'
    ? context.results.filter((result) => isResultComplete(result, context.today))
      .map((result) => ({ distance: result.distance as IntakeResultDto['distance'], timeSeconds: result.timeSeconds!, date: result.date, route: result.route ?? null }))
    : [];
  const next: IntakeAnswersDto = { ...answers, results };
  if (next.ranLast3Months) next.lastRan = null;
  else { next.runsPerWeek = null; next.weeklyKm = null; next.peakWeeklyKm = null; next.longestRunKm = null; next.consecutiveWeeks = null; }
  if (context.hasResult === 'yes') {
    next.easyPaceSeconds = null; next.easyPaceUnknown = false; next.thresholdKnown = null; next.thresholdPaceSeconds = null;
  } else {
    if (next.easyPaceUnknown) next.easyPaceSeconds = null;
    if (!next.thresholdKnown) next.thresholdPaceSeconds = null;
  }
  if (!next.maxHrKnown) next.maxHr = null;
  if (next.painNow !== 'mild' && next.painNow !== 'limits') next.painText = null;
  if ((next.runDays?.length ?? 0) > 0) { next.restDays = []; next.noRestPreference = false; }
  if (!next.ranBefore) next.runningBackground = null;
  if (!next.injured) { next.injuryPoints = []; next.injuryText = null; next.injurySince = null; }
  if (!next.strength) { next.strengthFrequency = null; next.strengthText = null; }
  if (next.goalKind !== 'race') { next.raceName = null; next.raceDate = null; next.raceTargetSeconds = null; next.raceDistance = null; }
  if (next.raceDistance !== 'other') next.raceDistanceOther = null;
  if (next.goalKind !== 'other') next.goalOther = null;
  if (next.goalKind !== 'improve') { next.improveDistance = null; next.improveCurrentSeconds = null; next.improveTargetSeconds = null; }
  return next;
}

const DISTANCE_KM: Record<NonNullable<IntakeAnswersDto['improveDistance']>, number> = { '5k': 5, '10k': 10, '15k': 15, half: 21.0975, marathon: 42.195 };

export type ImproveGap = { savedSeconds: number; percent: number; paceNowSeconds: number; paceTargetSeconds: number };

/** The gap from today's result to the goal: time saved, percent faster and the pace per km of each; null until both are in and the goal is faster. */
export function improveGap(answers: Pick<IntakeAnswersDto, 'improveDistance' | 'improveCurrentSeconds' | 'improveTargetSeconds'>): ImproveGap | null {
  const { improveDistance: distance, improveCurrentSeconds: now, improveTargetSeconds: target } = answers;
  if (!distance || !now || !target || target >= now) return null;
  const km = DISTANCE_KM[distance];
  return {
    savedSeconds: now - target,
    percent: Math.round(((now - target) / now) * 1000) / 10,
    paceNowSeconds: Math.round(now / km),
    paceTargetSeconds: Math.round(target / km),
  };
}

/** The latest result entered on screen 4 for that distance, to start "today's result" from. */
export function latestResultSeconds(results: readonly ResultDraft[], distance: string): number | null {
  const same = results.filter((result) => result.distance === distance && result.timeSeconds);
  if (!same.length) return null;
  return [...same].sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0].timeSeconds;
}

/**
 * The onboarding pace request: from the most recent result; else a known threshold pace, else an easy pace (both
 * self-estimated, so they reach the coach as a suggestion); else "unknown", and the coach sets the paces.
 */
export function intakeOnboardingRequest(answers: IntakeAnswersDto, context: IntakeScreenContext): CompleteOnboardingRequestDto | null {
  if (context.hasResult === 'yes') {
    const latest = context.results
      .filter((result) => isResultComplete(result, context.today))
      .reduce<ResultDraft | null>((best, result) => (!best || result.date > best.date ? result : best), null);
    if (!latest) return null;
    return buildOnboardingRequest({ kind: 'result', distance: latest.distance, timeSeconds: latest.timeSeconds, date: latest.date }, context.today);
  }
  if (context.hasResult !== 'no') return null;
  const choice: OnboardingNoResultChoice =
    answers.thresholdKnown && inRange(answers.thresholdPaceSeconds, SELF_THRESHOLD_PACE_RANGE) ? 'threshold'
      : !answers.easyPaceUnknown && inRange(answers.easyPaceSeconds, EASY_PACE_RANGE) ? 'easy'
        : 'unknown';
  const paceSeconds = choice === 'threshold' ? answers.thresholdPaceSeconds ?? null : choice === 'easy' ? answers.easyPaceSeconds ?? null : null;
  return buildOnboardingRequest({ kind: 'none', choice, paceSeconds }, context.today);
}

/** The saved results as editable rows. */
export function resultDrafts(results: readonly IntakeResultDto[] | null | undefined): ResultDraft[] {
  return (results ?? []).map((result) => ({ distance: result.distance, time: secondsToClock(result.timeSeconds), timeSeconds: result.timeSeconds, date: result.date, route: result.route ?? null }));
}

function secondsToClock(total: number): string {
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

/**
 * A pace typed on a phone: the numeric keypad has no colon, so the digits are enough ("415" → "4:15"). Whatever is
 * typed, only the digits count, up to four, and the last two are the seconds.
 */
export function typePaceText(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 4);
  return digits.length < 3 ? digits : `${digits.slice(0, -2)}:${digits.slice(-2)}`;
}

/** A number the athlete typed ("72", "72.5", "72,5"), or null. */
export function parseIntakeNumber(text: string, { min, max, integer = false }: { min: number; max: number; integer?: boolean }): number | null {
  const value = Number(text.trim().replace(',', '.'));
  if (!text.trim() || !Number.isFinite(value) || value < min || value > max) return null;
  return integer ? Math.round(value) : Math.round(value * 10) / 10;
}
