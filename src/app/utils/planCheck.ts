// Scheduling sanity checker (spec CBTkUFvo…, approved 2026-11-01).
// A second opinion on one athlete's scheduled week: rule-based, its own thresholds, and it deliberately does not
// reuse the week-proposal / autofill code so a bug there is caught here instead of repeated.
// Nothing here ever blocks: "high" means look now, "warn" means worth a look. The coach decides; a rule marked
// intentional for the week drops out ("סימנתי שזה בכוונה").

export type PlanCheckAnchor = 'E' | 'M' | 'T' | 'I' | 'R';
export type PlanCheckRule = 'P1' | 'P2' | 'V1' | 'V2' | 'L1' | 'Q1' | 'Q2' | 'Q3' | 'R1' | 'A1' | 'M1' | 'M2' | 'H1' | 'N1' | 'T1';
export type PlanCheckSeverity = 'high' | 'warn';

export type PlanCheckSegment = {
  km: number;
  anchor?: PlanCheckAnchor | null;
  /** The target pace written on the step, seconds per km. */
  paceSecondsPerKm?: number | null;
  hrMin?: number | null;
  hrMax?: number | null;
};

export type PlanCheckWorkout = {
  date: string;
  km: number;
  minutes: number;
  kind: 'easy' | 'long' | 'quality' | 'race';
  name?: string;
  code?: string;
  segments?: PlanCheckSegment[];
  /** Garmin athletes only: the workout already reached the watch. */
  sentToWatch?: boolean;
};

export type PlanCheckAthlete = {
  name: string;
  /** The athlete's own pace set (seconds per km), as the profile gives it. */
  paces: Partial<Record<PlanCheckAnchor, number>>;
  maxHr?: number | null;
  weeklyTargetKm?: number | null;
  /** Done km of the last completed weeks, newest first (up to 3 are used). */
  recentWeeksKm: number[];
  /** The longest run of the last 21 days. */
  lastLongKm?: number | null;
  hasHistory: boolean;
  usesGarmin: boolean;
  doublesAllowed?: boolean;
  awayDays: string[];
  races: { date: string; km: number }[];
  painDates: string[];
  painFreeRunDates: string[];
};

export type PlanCheckInput = {
  athlete: PlanCheckAthlete;
  /** Sunday of the checked week. */
  weekStart: string;
  workouts: PlanCheckWorkout[];
  /** ISO date-time the check runs at (T1 looks 24 hours ahead). */
  now: string;
  intentional?: PlanCheckRule[];
};

export type PlanCheckFinding = {
  rule: PlanCheckRule;
  severity: PlanCheckSeverity;
  date?: string;
  /** One Hebrew sentence with the number and the threshold; no rule codes. */
  text: string;
};

export const PLAN_CHECK_LIMITS = {
  paceWarnSeconds: 8,
  paceHighSeconds: 15,
  weeklyTargetShare: 0.1,
  jumpWarn: 0.1,
  jumpHigh: 0.3,
  longShare: 0.35,
  longKm: 32,
  longMinutes: 165,
  longGrowthKm: 3,
  fastShare: 0.3,
  qualityGapDays: 2,
  raceQuietDays: 3,
  taperWeekBefore: 0.75,
  taperRaceWeek: 0.6,
  taperFromRaceKm: 21,
  daysPerRaceKm: 1 / 3,
  painWindowDays: 10,
  newWeekKm: 25,
  newEasyMinutes: 60,
  newLongMinutes: 90,
  sendAheadHours: 24,
} as const;

const L = PLAN_CHECK_LIMITS;
const DAY_MS = 86_400_000;

const dayNumber = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY_MS);
const daysBetween = (from: string, to: string) => dayNumber(to) - dayNumber(from);
const addDays = (iso: string, days: number) => new Date((dayNumber(iso) + days) * DAY_MS).toISOString().slice(0, 10);
const round1 = (value: number) => Math.round(value * 10) / 10;
const percent = (value: number) => Math.round(value * 100);
const dayLabel = (iso: string) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}`;
const formatPace = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
const isQuality = (workout: PlanCheckWorkout) => workout.kind === 'quality';

export function checkPlanWeek(input: PlanCheckInput): PlanCheckFinding[] {
  const { athlete } = input;
  const weekEnd = addDays(input.weekStart, 6);
  const week = input.workouts
    .filter((workout) => workout.date >= input.weekStart && workout.date <= weekEnd)
    .sort((a, b) => a.date.localeCompare(b.date));
  const training = week.filter((workout) => workout.kind !== 'race');
  const totalKm = training.reduce((sum, workout) => sum + workout.km, 0);
  const findings: PlanCheckFinding[] = [];
  const add = (rule: PlanCheckRule, severity: PlanCheckSeverity, text: string, date?: string) => findings.push({ rule, severity, text, date });

  // P1 pace against the athlete's own pace set, P2 heart rate against max HR.
  for (const workout of training) {
    for (const segment of workout.segments ?? []) {
      const reference = segment.anchor ? athlete.paces[segment.anchor] : undefined;
      if (segment.anchor && reference && segment.paceSecondsPerKm) {
        const gap = Math.abs(segment.paceSecondsPerKm - reference);
        if (gap > L.paceWarnSeconds) {
          add('P1', gap > L.paceHighSeconds ? 'high' : 'warn',
            `קצב ${segment.anchor} ביום ${dayLabel(workout.date)}: ${formatPace(segment.paceSecondsPerKm)} במקום ${formatPace(reference)} (הפרש ${Math.round(gap)} שנ', הסף ${L.paceWarnSeconds}).`, workout.date);
        }
      }
      const top = segment.hrMax ?? segment.hrMin;
      if (athlete.maxHr && top && top > athlete.maxHr) {
        add('P2', 'high', `יעד דופק ${top} ביום ${dayLabel(workout.date)} מעל הדופק המקסימלי (${athlete.maxHr}).`, workout.date);
      } else if (segment.hrMin && segment.hrMax && segment.hrMin > segment.hrMax) {
        add('P2', 'high', `טווח דופק הפוך ביום ${dayLabel(workout.date)}: ${segment.hrMin}–${segment.hrMax}.`, workout.date);
      }
    }
  }

  // V1 weekly target, V2 jump over the recent average.
  if (athlete.weeklyTargetKm && Math.abs(totalKm - athlete.weeklyTargetKm) / athlete.weeklyTargetKm > L.weeklyTargetShare) {
    add('V1', 'warn', `השבוע משובצים ${round1(totalKm)} ק"מ מול יעד של ${round1(athlete.weeklyTargetKm)} ק"מ (הסף ±${percent(L.weeklyTargetShare)}%).`);
  }
  const recent = athlete.recentWeeksKm.slice(0, 3);
  const average = recent.length ? recent.reduce((sum, km) => sum + km, 0) / recent.length : 0;
  if (athlete.hasHistory && average > 0) {
    const jump = totalKm / average - 1;
    if (jump > L.jumpWarn) {
      add('V2', jump > L.jumpHigh ? 'high' : 'warn', `קפיצת נפח +${percent(jump)}%: ממוצע ${recent.length} שבועות ${round1(average)} ק"מ, השבוע ${round1(totalKm)} ק"מ (הסף +${percent(L.jumpWarn)}%).`);
    }
  }

  // L1 long run.
  for (const long of training.filter((workout) => workout.kind === 'long')) {
    const share = totalKm > 0 ? long.km / totalKm : 0;
    if (share > L.longShare) add('L1', 'warn', `הארוכה (${round1(long.km)} ק"מ) היא ${percent(share)}% מהשבוע (הסף ${percent(L.longShare)}%).`, long.date);
    if (long.km > L.longKm) add('L1', 'warn', `הארוכה ${round1(long.km)} ק"מ, מעל ${L.longKm} ק"מ.`, long.date);
    if (long.minutes > L.longMinutes) add('L1', 'warn', `הארוכה ${Math.round(long.minutes)} דקות, מעל ${L.longMinutes}.`, long.date);
    if (athlete.lastLongKm && long.km - athlete.lastLongKm > L.longGrowthKm) {
      add('L1', 'warn', `הארוכה גדלה ב-${round1(long.km - athlete.lastLongKm)} ק"מ: האחרונה ${round1(athlete.lastLongKm)} ק"מ, השבוע ${round1(long.km)} ק"מ (הסף +${L.longGrowthKm}).`, long.date);
    }
  }

  // Q1 count, Q2 spacing, Q3 fast share.
  const quality = training.filter(isQuality);
  const allowed = totalKm < 25 ? 1 : totalKm >= 60 ? 3 : 2;
  if (quality.length > allowed) {
    add('Q1', 'high', `${quality.length} אימוני איכות בשבוע של ${round1(totalKm)} ק"מ; בנפח הזה עד ${allowed}.`);
  }
  for (let index = 1; index < quality.length; index += 1) {
    const gap = daysBetween(quality[index - 1].date, quality[index].date);
    if (gap < L.qualityGapDays) add('Q2', 'warn', `שני אימוני איכות צמודים: ${dayLabel(quality[index - 1].date)} ו-${dayLabel(quality[index].date)} (נדרש יום מלא ביניהם).`, quality[index].date);
  }
  for (const long of training.filter((workout) => workout.kind === 'long')) {
    const before = quality.find((workout) => daysBetween(workout.date, long.date) === 1);
    if (before) add('Q2', 'warn', `אימון איכות ביום ${dayLabel(before.date)}, יום לפני הארוכה.`, before.date);
  }
  const fastKm = training.flatMap((workout) => workout.segments ?? [])
    .filter((segment) => segment.anchor === 'T' || segment.anchor === 'I' || segment.anchor === 'R')
    .reduce((sum, segment) => sum + segment.km, 0);
  if (totalKm > 0 && fastKm / totalKm > L.fastShare) {
    add('Q3', 'warn', `${round1(fastKm)} ק"מ בקצבי T/I/R, ${percent(fastKm / totalKm)}% מהשבוע (הסף ${percent(L.fastShare)}%).`);
  }

  // R1 rest day.
  const runDays = new Set(week.map((workout) => workout.date));
  if (runDays.size >= 7 && !athlete.doublesAllowed) add('R1', 'warn', 'אין השבוע אף יום מנוחה.');

  // A1 away days.
  for (const workout of week) {
    if (athlete.awayDays.includes(workout.date)) add('A1', 'high', `אימון ביום ${dayLabel(workout.date)}, שבו ${athlete.name} סימן/ה "לא אהיה זמין".`, workout.date);
  }

  // M1 before a race: quiet days, then the taper volume for half marathon and longer.
  const peak = Math.max(0, ...recent);
  for (const race of athlete.races) {
    for (const workout of quality) {
      const before = daysBetween(workout.date, race.date);
      if (before >= 1 && before <= L.raceQuietDays) {
        add('M1', 'high', `אימון איכות ביום ${dayLabel(workout.date)}, ${before === 1 ? 'יום' : `${before} ימים`} לפני המרוץ ב-${dayLabel(race.date)} (נדרשים ${L.raceQuietDays} ימים בלי איכות).`, workout.date);
      }
    }
    if (race.km < L.taperFromRaceKm || peak <= 0) continue;
    const raceWeek = race.date >= input.weekStart && race.date <= weekEnd;
    const weekBefore = race.date > weekEnd && race.date <= addDays(weekEnd, 7);
    const limit = raceWeek ? L.taperRaceWeek : weekBefore ? L.taperWeekBefore : null;
    if (limit !== null && totalKm > peak * limit) {
      add('M1', 'high', `${raceWeek ? 'שבוע המרוץ' : 'השבוע שלפני המרוץ'}: ${round1(totalKm)} ק"מ, ${percent(totalKm / peak)}% מהשיא (${round1(peak)} ק"מ); הסף ${percent(limit)}%.`);
    }
  }

  // M2 quality too soon after a race.
  for (const race of athlete.races) {
    const recovery = Math.ceil(race.km * L.daysPerRaceKm);
    for (const workout of quality) {
      const after = daysBetween(race.date, workout.date);
      if (after >= 1 && after < recovery) {
        add('M2', 'warn', `אימון איכות ${after} ימים אחרי מרוץ של ${round1(race.km)} ק"מ ב-${dayLabel(race.date)}; מומלץ ${recovery} ימים.`, workout.date);
      }
    }
  }

  // H1 pain: quality or long within 10 days after a pain report, with no pain-free run since.
  for (const workout of training.filter((item) => item.kind === 'quality' || item.kind === 'long')) {
    const pain = athlete.painDates
      .filter((date) => { const since = daysBetween(date, workout.date); return since >= 0 && since <= L.painWindowDays; })
      .sort()
      .pop();
    if (pain && !athlete.painFreeRunDates.some((date) => date > pain && date < workout.date)) {
      add('H1', 'high', `${workout.kind === 'long' ? 'ריצה ארוכה' : 'אימון איכות'} ביום ${dayLabel(workout.date)}, ${daysBetween(pain, workout.date)} ימים אחרי דיווח על כאב, בלי ריצה בלי כאב מאז.`, workout.date);
    }
  }

  // N1 new athlete without history.
  if (!athlete.hasHistory) {
    if (totalKm > L.newWeekKm) add('N1', 'high', `ספורטאי/ת חדש/ה בלי היסטוריה: ${round1(totalKm)} ק"מ בשבוע (עד ${L.newWeekKm}).`);
    for (const workout of training) {
      const limit = workout.kind === 'long' ? L.newLongMinutes : workout.kind === 'easy' ? L.newEasyMinutes : null;
      if (limit !== null && workout.minutes > limit) {
        add('N1', 'high', `ספורטאי/ת חדש/ה: ${workout.kind === 'long' ? 'ארוכה' : 'ריצה קלה'} של ${Math.round(workout.minutes)} דקות ביום ${dayLabel(workout.date)} (עד ${limit}).`, workout.date);
      }
    }
  }

  // T1 technical: not on the watch 24 hours ahead, the same workout twice on one day.
  const nowMs = Date.parse(input.now);
  for (const workout of training) {
    const startsIn = (Date.parse(`${workout.date}T00:00:00Z`) - nowMs) / 3_600_000;
    if (athlete.usesGarmin && !workout.sentToWatch && startsIn > -24 && startsIn <= L.sendAheadHours) {
      add('T1', 'warn', `האימון של ${dayLabel(workout.date)} עדיין לא נשלח לשעון.`, workout.date);
    }
  }
  const seen = new Set<string>();
  for (const workout of training) {
    const key = `${workout.date}|${workout.code ?? workout.name ?? ''}|${workout.km}`;
    if (seen.has(key)) add('T1', 'warn', `אותו אימון משובץ פעמיים ביום ${dayLabel(workout.date)}.`, workout.date);
    seen.add(key);
  }

  const intentional = new Set(input.intentional ?? []);
  const order: Record<PlanCheckSeverity, number> = { high: 0, warn: 1 };
  return findings
    .filter((finding) => !intentional.has(finding.rule))
    .sort((a, b) => order[a.severity] - order[b.severity] || (a.date ?? '').localeCompare(b.date ?? ''));
}

/** high first, then warn, then clean: the order the report lists athletes in. */
export function planCheckStatus(findings: PlanCheckFinding[]): 'high' | 'warn' | 'ok' {
  if (findings.some((finding) => finding.severity === 'high')) return 'high';
  return findings.length ? 'warn' : 'ok';
}
