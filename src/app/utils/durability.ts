// Coach only: words and numbers of the durability cards (run page and the athlete's performance tab).
// Every element shown carries a plain explanation with a worked example from the run itself (owner 2026-12-16).
import type { DurabilityFreshLineDto, DurabilityPaceHrDto, DurabilityRunDto, DurabilityStatus } from '../api/durability-contracts';
import { ltr, t, tn } from '../i18n/i18n.ts';

/** Runs shorter than this on the clock never reach 90 moving minutes: the run page does not ask the server. */
export const DURABILITY_MIN_TOTAL_SECONDS = 85 * 60;

/** "1:45" from moving minutes. */
export function clockFromMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** "40 דקות" under an hour, "1:45 שעות" from an hour: the unit in words, the clock isolated. */
export function durationWords(minutes: number): string {
  const rounded = Math.round(minutes);
  return rounded < 60 ? tn(rounded, '{count} minute', '{count} minutes') : t('{clock} hours', { clock: ltr(clockFromMinutes(rounded)) });
}

/** "4:16" from seconds per km. */
export function paceClock(secondsPerKm: number): string {
  const total = Math.round(secondsPerKm);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** "11/12" from "2026-12-11". */
export function dayMonth(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return match ? `${match[3]}/${match[2]}` : iso ?? '';
}

/** "3.5%" with the sign kept left-to-right. */
export function pctText(value: number | null | undefined): string {
  return value == null ? '—' : ltr(`${Math.round(value * 10) / 10}%`);
}

/** "+8" / "−2" beats. */
export function excessText(value: number | null | undefined): string {
  if (value == null) return '—';
  return ltr(value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0');
}

/** What a pace costs the athlete while fresh, from the fresh line. */
export function expectedHr(line: DurabilityFreshLineDto, paceSecondsPerKm: number): number {
  return Math.round(line.interceptBpm + line.slopeBpmPerMps * (1000 / paceSecondsPerKm));
}

/** The run's name (the plan's title when the screen knows it), or "לא מתוכנן" when it was not linked to a plan. */
export function durabilityRunLabel(run: Pick<DurabilityRunDto, 'planned' | 'workoutName'>, planTitle?: string | null): string {
  if (!run.planned) return t('Unplanned');
  // The watch keeps the name with the day it was sent (" - Fri 27/11"); the plan's title is the real name.
  const name = (planTitle?.trim() || run.workoutName.replace(/\s+-\s+(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b.*$/, '')).trim();
  return name || t('Unplanned');
}

export type DecouplingBand = 'good' | 'fair' | 'high';

/** Under 5% good, 5–10% fair, above 10% high. */
export function decouplingBand(value: number | null | undefined): DecouplingBand {
  if (value == null || value < 5) return 'good';
  return value <= 10 ? 'fair' : 'high';
}

/** The chip at the top of the run card (element 1). */
export function heldChipText(run: DurabilityRunDto): string {
  if (run.heldMinutes == null) return t('Held to the end');
  const when = ltr(clockFromMinutes(run.heldMinutes));
  return run.breakKm != null
    ? t('Steady until {time} · km {km}', { time: when, km: ltr(String(run.breakKm)) })
    : t('Steady until {time}', { time: when });
}

/** Why a run of 90+ minutes was not measured. */
export function durabilitySkipReason(status: DurabilityStatus): string {
  switch (status) {
    case 'no_stream': return t('No detailed data from the watch for this run');
    case 'no_heart_rate': return t('No heart rate in this run');
    case 'too_slow': return t('Slower than 6:00 per km with walking: the heart-rate table does not hold there');
    case 'no_baseline': return t('Not enough recent runs yet to know what each pace costs this athlete');
    default: return t('Under 90 minutes of moving time');
  }
}

export type Explanation = { n: number; title: string; body: string; example: string };

const avgWorkPct = (run: DurabilityRunDto, untilMinute: number | null) => {
  const measured = run.windows.filter((w) => w.excluded == null && (untilMinute == null || w.minute < untilMinute));
  return measured.length ? Math.round(measured.reduce((sum, w) => sum + w.efficiencyPct, 0) / measured.length) : null;
};

const halfLine = (half: DurabilityPaceHrDto) => t('pace {pace}, heart rate {hr}', { pace: ltr(paceClock(half.paceSecondsPerKm)), hr: half.hr });

/** The run card's numbered explanations, each with an example from this run. */
export function runExplanations(run: DurabilityRunDto, rules: { breakBelowPct: number }): Explanation[] {
  const items: Explanation[] = [];
  const threshold = rules.breakBelowPct;
  items.push({
    n: 1,
    title: t('How long the heart held the pace'),
    body: t('The moment the heart started to work harder for the same pace and did not come back to normal. If it never happened the chip says "Held to the end" in green.'),
    example: run.heldMinutes != null
      ? t('In this run: after {time}{km}. Until then the heart paid for every pace exactly as at the start of the run.', {
        time: durationWords(run.heldMinutes),
        km: run.breakKm != null ? t(', at km {km}', { km: ltr(String(run.breakKm)) }) : '',
      })
      : t('In this run the heart held the pace for the whole measured part, {time} of running.', { time: durationWords(run.workEndMinutes) }),
  });
  const before = avgWorkPct(run, run.heldMinutes);
  items.push({
    n: 2,
    title: t('Heart efficiency over the run'),
    body: t('The lilac line answers one question: does the heart pay for the pace as it did when fresh? 100% = exactly as fresh. {threshold}% (the dashed amber line) = the heart works {gap}% harder for the same pace. The grey parts at the start and the end are the first 10 minutes and the cool-down, which are not measured.', { threshold, gap: Math.round(100 - threshold) }),
    example: run.heldMinutes != null
      ? t('In this run the line stayed around {pct} and crossed the dashed line at {time}.', { pct: ltr(`${before ?? 100}%`), time: ltr(clockFromMinutes(run.heldMinutes)) })
      : t('In this run the line never went below {pct}.', { pct: ltr(`${Math.round(run.lowestEfficiencyPct ?? 100)}%`) }),
  });
  if (run.half1 && run.half2 && run.decouplingPct != null) {
    const band = decouplingBand(run.decouplingPct);
    items.push({
      n: 3,
      title: t('Decoupling'),
      body: t('Compares the first half of the run with the second. A faster second half is expected to raise the heart rate, and that is fine. Decoupling counts only what rose beyond what the pace explains. Under 5% good, 5% to 10% fair, above 10% high.'),
      example: t('First half: {h1}. Second half: {h2}. At {pace} the normal heart rate for this athlete is about {expected}, against {hr} in practice. That comes to {pct}, {verdict}.', {
        h1: halfLine(run.half1),
        h2: halfLine(run.half2),
        pace: ltr(paceClock(run.half2.paceSecondsPerKm)),
        expected: run.half2.expectedHr,
        hr: run.half2.hr,
        pct: pctText(run.decouplingPct),
        verdict: band === 'good' ? t('good') : band === 'fair' ? t('fair') : t('high'),
      }),
    });
  }
  if (run.tail && run.endExcessBpm != null) {
    items.push({
      n: 4,
      title: t('Beats above normal at the end'),
      body: t('In the last 10 minutes before the cool-down: how many beats more than the personal table, for the same pace.'),
      example: t('Ran at {pace} with heart rate {hr}. When fresh this pace costs about {expected} beats, so {excess} beats.', {
        pace: ltr(paceClock(run.tail.paceSecondsPerKm)),
        hr: run.tail.hr,
        expected: run.tail.expectedHr,
        excess: excessText(run.endExcessBpm),
      }),
    });
  }
  if (run.lowestEfficiencyPct != null) {
    const low = Math.round(run.lowestEfficiencyPct);
    items.push({
      n: 5,
      title: t('Lowest efficiency'),
      body: t('The lowest point of the lilac line before the cool-down.'),
      example: low < 100
        ? t('{pct} = at that point the heart worked about {gap}% harder for the same pace than at the start.', { pct: ltr(`${low}%`), gap: 100 - low })
        : t('{pct} = the heart never worked harder for the pace than at the start.', { pct: ltr(`${low}%`) }),
    });
  }
  return items;
}

/** The personal table in plain words: what three paces cost the athlete when fresh. */
export function freshLineExamples(line: DurabilityFreshLineDto): Array<{ pace: string; hr: number }> {
  return [300, 240, 210].map((pace) => ({ pace: paceClock(pace), hr: expectedHr(line, pace) }));
}

/** The trend card's numbered explanations, with examples from the runs shown. */
export function trendExplanations(runs: DurabilityRunDto[]): Explanation[] {
  const first = runs[0];
  const last = runs[runs.length - 1];
  const heldOf = (run: DurabilityRunDto) => run.heldMinutes ?? run.workEndMinutes;
  const items: Explanation[] = [{
    n: 1,
    title: t('A row for each long run'),
    body: t('Each row is one run. The length of the bar is the length of the run in time (the scale below, in hours, left to right). Lilac: the time the heart held the pace as when fresh. Amber: the time after the break point. Striped: the cool-down, which is not measured. The longer the lilac, the better the durability.'),
    example: first && last && first !== last
      ? t('On {d1} the lilac lasted {t1}. On {d2} it lasted {t2}.', { d1: ltr(dayMonth(first.date)), t1: durationWords(heldOf(first)), d2: ltr(dayMonth(last.date)), t2: durationWords(heldOf(last)) })
      : first ? t('On {d1} the lilac lasted {t1}.', { d1: ltr(dayMonth(first.date)), t1: durationWords(heldOf(first)) }) : '',
  }];
  const high = runs.filter((run) => (run.decouplingPct ?? 0) >= 5);
  items.push({
    n: 2,
    title: t('Decoupling in each long run'),
    body: t('A column for each run, in the same order. The column shows by how many percent the heart worked harder in the second half than in the first, after taking out what the pace explains. The dashed line is 5%: under it is good.'),
    example: high.length === 0
      ? t('All the runs here stayed under 5%.')
      : t('Above 5%: {dates}.', { dates: high.map((run) => ltr(dayMonth(run.date))).join(', ') }),
  });
  return items;
}
