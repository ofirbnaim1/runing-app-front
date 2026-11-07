import { Check, X } from 'lucide-react';
import type { SeasonPlan, SeasonSessionActual, SeasonWeek, SeasonWeekProgress } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { sessionDone, shownKm, weekSessions } from '../../../utils/seasonPlan.ts';
import { GroupedSection, ToneBadge } from '../../glass';

export type SeasonWeekDetailProps = {
  plan: SeasonPlan;
  week: SeasonWeek;
  progress: SeasonWeekProgress;
};

function Km({ value }: { value: number | null | undefined }) {
  return value == null ? <span className="g-muted">—</span> : <bdi dir="ltr" className="g-num">{shownKm(value)}</bdi>;
}

/** Null = the goal had nothing to be judged on, so it gets no mark. */
function GoalMark({ met }: { met: boolean | null | undefined }) {
  if (met == null) return null;
  const Icon = met ? Check : X;
  return <Icon role="img" aria-label={met ? t('Goal met') : t('Goal not met')} className={`inline h-4 w-4 ${met ? 'g-tone-good' : 'g-tone-bad'}`} />;
}

function DoneTag({ done }: { done: boolean | null }) {
  if (done == null) return null;
  return <ToneBadge tone={done ? 'good' : 'bad'} plain>{done ? t('Done') : t('Not done')}</ToneBadge>;
}

function SessionRow({ label, planned, session, met }: { label: string; planned: string; session?: SeasonSessionActual | null; met?: boolean | null }) {
  return (
    <div className="g-season-session">
      <span className="g-small g-muted flex min-w-0 items-center gap-1.5">
        {label}
        <GoalMark met={met} />
      </span>
      <span className="g-small min-w-0 break-words">{planned || '—'}</span>
      <span className="g-small flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        {session ? <bdi dir="auto" className="min-w-0 break-words">{session.name}</bdi> : <span className="g-muted">{t('Not assigned')}</span>}
        {session ? <DoneTag done={sessionDone(session)} /> : null}
        {session?.stepsTotal ? (
          <span className="g-muted">{t('{hit} of {total} parts in range', { hit: session.stepsHit ?? 0, total: session.stepsTotal })}</span>
        ) : null}
      </span>
    </div>
  );
}

/** A week that is over, read only: what the season said, what was assigned, what was run. */
export function SeasonWeekDetail({ plan, week, progress }: SeasonWeekDetailProps) {
  const sessions = weekSessions(plan, week);
  const race = week.races.find((item) => item.replacesKeySession);
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="season-week-detail">
      <div className="g-table-scroll">
        <table className="g-table">
          <thead>
            <tr>
              <th aria-label={t('Week')} />
              <th>{t('Season plan column')}</th>
              <th>{t('Assigned')}</th>
              <th>{t('Done')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t('Volume')}</td>
              <td><Km value={week.plannedKm} /></td>
              <td><Km value={progress.assignedKm} /></td>
              <td><span className="inline-flex items-center gap-1.5"><Km value={progress.doneKm} /><GoalMark met={progress.volumeMet} /></span></td>
            </tr>
            <tr>
              <td>{t('Long run')}</td>
              <td><Km value={week.longKm} /></td>
              <td><span className="g-muted">—</span></td>
              <td><span className="inline-flex items-center gap-1.5"><Km value={progress.longestRunKm} /><GoalMark met={progress.longMet} /></span></td>
            </tr>
          </tbody>
        </table>
      </div>
      {progress.abovePlan ? <p className="g-small g-muted m-0" data-testid="season-above-plan">{t('Done well over the plan. Worth a look at the load.')}</p> : null}

      <GroupedSection>
        {race ? (
          <div className="g-season-session">
            <span className="g-small g-muted flex min-w-0 items-center gap-1.5">{t('Season race')}<GoalMark met={progress.keyMet} /></span>
            <span className="g-small flex min-w-0 flex-wrap items-center gap-2">
              <bdi dir="auto" className="min-w-0 break-words">{race.name}</bdi>
              <DoneTag done={progress.raceRun ?? null} />
            </span>
          </div>
        ) : (
          <SessionRow label={t('Key session')} planned={sessions.keyText} session={progress.keySession} met={progress.keyMet} />
        )}
        {sessions.secondText || progress.secondSession ? (
          <SessionRow label={t('Second session')} planned={sessions.secondText} session={progress.secondSession} />
        ) : null}
      </GroupedSection>
    </div>
  );
}
