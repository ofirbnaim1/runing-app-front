import type { ReadinessAthlete, ReadinessGap } from '../../../api/proposal-readiness.ts';
import { t, tn } from '../../../i18n/i18n.ts';

// Words for the coach's "ready for a proposal" card: what is missing and what it does to the proposal.

const shortDate = (date?: string | null) => {
  const [, month, day] = (date ?? '').slice(0, 10).split('-').map(Number);
  return month && day ? `${day}.${month}` : '';
};

export type ReadinessLine = { code: string; text: string; effect: string; canConfirmThreshold: boolean };

/** One line per gap this client knows; unknown codes are skipped. */
export function readinessLine(gap: ReadinessGap): ReadinessLine | null {
  const count = gap.count ?? 0;
  const line = (text: string, effect: string, canConfirmThreshold = false): ReadinessLine => ({ code: gap.code, text, effect, canConfirmThreshold });
  switch (gap.code) {
    case 'no_level':
      return line(t('No level: no dated record and no threshold pace'), t('Paces cannot be set, and the proposal starts from the lowest step.'));
    case 'threshold_no_date':
      return line(t('The threshold pace has no date'), t('The level stays provisional, and an old record may outrank the pace.'), true);
    case 'threshold_old':
      return line(t('The threshold pace is from {date}', { date: shortDate(gap.date) }), t('More than 16 weeks: the paces may no longer fit.'), true);
    case 'record_old':
      return line(t('The paces are from a race on {date}', { date: shortDate(gap.date) }), t('More than 6 months: the paces may no longer fit. Enter a new threshold pace or plan a test.'));
    case 'record_no_date':
      return line(tn(count, 'One personal record has no date', '{count} personal records have no date'), t('A record without a date does not count toward the level.'));
    case 'race_no_season_plan':
      return line(t('A race on {date} and no approved season plan', { date: shortDate(gap.date) }), t('The proposal knows almost nothing about the goal.'));
    case 'no_season_plan':
      return line(t('No approved season plan'), t('Without a race: a training block without a race gives the weeks a direction.'));
    case 'season_week_no_km':
      return line(tn(count, 'One coming plan week has no km', '{count} coming plan weeks have no km'), t('In such a week the proposal ignores the season plan.'));
    case 'race_no_priority':
      return line(tn(count, 'One coming race has no priority', '{count} coming races have no priority'), t('A race without a priority cuts the week like a goal race.'));
    case 'no_rest_days':
      return line(t('No fixed rest days'), t('Every day counts as free, so more quality sessions may be proposed.'));
    case 'no_weekly_target':
      return line(t('No weekly km goal'), t('The week volume has nothing to build on.'));
    default:
      return null;
  }
}

export function readinessLines(athlete: Pick<ReadinessAthlete, 'gaps'>): ReadinessLine[] {
  return (athlete.gaps ?? []).map(readinessLine).filter((line): line is ReadinessLine => line !== null);
}

export function levelText(athlete: Pick<ReadinessAthlete, 'level' | 'vdot'>): string {
  if (athlete.level === 'established') return t('Established level');
  if (athlete.level === 'provisional') return t('Provisional level');
  return t('No level');
}

/** established = good, provisional = partial, none = bad. */
export function levelTone(level: string): 'good' | 'partial' | 'bad' {
  return level === 'established' ? 'good' : level === 'provisional' ? 'partial' : 'bad';
}
