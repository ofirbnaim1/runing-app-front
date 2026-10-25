import { Link } from 'react-router';
import { Flag } from 'lucide-react';
import type { CoachUpcomingDay } from '../../../api/planning-contracts';
import { t, tn } from '../../../i18n/i18n.ts';
import { getWeekStart } from '../../../utils/coachGlass';
import { buildUpcomingStrip } from '../../../utils/coachMorning';

function describeDay(day: ReturnType<typeof buildUpcomingStrip>[number]): string {
  const parts = [tn(day.count, '{count} workout', '{count} workouts')];
  if (day.races) parts.push(tn(day.races, '{count} race', '{count} races'));
  if (day.away) parts.push(tn(day.away, '{count} unavailable', '{count} unavailable'));
  if (day.withoutPlan) parts.push(tn(day.withoutPlan, '{count} without a plan', '{count} without a plan'));
  return parts.join(' · ');
}

/**
 * What's next (A+ part E): 7 days from today, right to left in Hebrew, a workout count per day. A flag only
 * on a real race, blue stripes when someone is unavailable, a dashed frame when athletes have no plan.
 * A day opens the board on that day.
 */
export function UpcomingStrip({ upcoming, today }: { upcoming: readonly CoachUpcomingDay[] | null | undefined; today: string }) {
  const days = buildUpcomingStrip(upcoming, today);
  return (
    <section aria-labelledby="cm-next" className="g-glass flex min-w-0 flex-col gap-3 p-4" data-section="next">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <h2 className="g-label m-0" id="cm-next">{t("What's next")}</h2>
        <span className="g-small g-muted">{t('7 days')}</span>
      </div>
      <ol className="g-cm-strip m-0 list-none p-0">
        {days.map((day) => (
          <li key={day.date} className="min-w-0">
            <Link
              className="g-cm-day"
              to={`/planning/assignments?week=${getWeekStart(day.date)}&date=${day.date}`}
              data-today={day.isToday || undefined}
              data-away={day.away > 0 || undefined}
              data-gap={day.withoutPlan > 0 || undefined}
              aria-label={`${day.weekday} ${day.day} · ${describeDay(day)}`}
              title={describeDay(day)}
            >
              <span className="g-cm-day-name">{day.weekday} <b className="g-num">{day.day}</b></span>
              <span className="g-cm-day-count g-num">{day.count}</span>
              {day.races ? <Flag className="g-cm-day-flag" aria-hidden="true" /> : null}
              {day.withoutPlan ? <span className="g-cm-day-gap g-num">{t('{count} without', { count: day.withoutPlan })}</span> : null}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
