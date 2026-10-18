import { Link } from 'react-router';
import type { TrainingLoadResponseDto } from '../../api/contracts';
import { EMPTY_METRIC } from '../../utils/formatters';
import { GlassCard } from '../glass';
import { getLocale, t, tn } from '../../i18n/i18n.ts';

function toLocalDayKey(value: string | null | undefined) {
  return (value ?? '').trim().slice(0, 10);
}

function formatShortDay(value: string | null | undefined) {
  const key = toLocalDayKey(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return '';
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' });
}

/** Weekly training load (TRIMP), shown in the Progress "Fitness" tab (it used to live on Home). */
export function TrainingLoadCard({ load, className }: { load: TrainingLoadResponseDto; className?: string }) {
  const weeks = (load.weeks ?? []).slice(-6);
  const maxTrimp = Math.max(1, ...weeks.map((week) => (Number.isFinite(week.trimp) ? week.trimp : 0)));
  const currentWeek = weeks.find((week) => week.isCurrentWeek) ?? weeks[weeks.length - 1];
  const missingHr = weeks.reduce((sum, week) => sum + (week.activitiesWithoutHr || 0), 0);

  return (
    <GlassCard as="section" aria-labelledby="training-load-heading" className={`flex min-w-0 flex-col gap-3 ${className ?? ''}`}>
      <h2 id="training-load-heading" className="g-label m-0">{t('Training load')}</h2>
      {load.hrInputsAvailable === false ? (
        <p className="g-small g-sub m-0">{t('Add resting HR and max HR in your profile to see training load.')} <Link to="/profile" className="g-link">{t('Open Profile')}</Link></p>
      ) : (
        <>
          <p className="m-0"><span className="g-mid g-num">{currentWeek ? Math.round(currentWeek.trimp) : EMPTY_METRIC}</span><span className="g-unit"> {t('TRIMP this week')}</span></p>
          <figure className="m-0" aria-label={t('Weekly training load: {weeks}', { weeks: weeks.map((week) => t('week of {date} {value}', { date: formatShortDay(week.weekStart), value: Math.round(week.trimp) })).join(', ') })} role="img">
            <div className="flex h-16 items-end gap-1.5" aria-hidden="true">
              {weeks.map((week) => (
                <span
                  key={week.weekStart}
                  className="min-w-0 flex-1 rounded-t-md"
                  style={{
                    height: `${Math.max(4, Math.round((Math.max(0, week.trimp) / maxTrimp) * 100))}%`,
                    background: week.isCurrentWeek ? 'var(--g-grad)' : 'rgba(255,255,255,0.14)',
                  }}
                />
              ))}
            </div>
          </figure>
          <p className="g-small g-sub m-0" data-testid="training-load-explanation">{t('Training load (TRIMP) combines how long you ran with how high your heart rate was: the higher the number, the harder the week.')}</p>
          {missingHr > 0 ? <p className="g-small g-muted m-0">{tn(missingHr, '{count} run without heart rate not counted.', '{count} runs without heart rate not counted.')}</p> : null}
        </>
      )}
    </GlassCard>
  );
}
