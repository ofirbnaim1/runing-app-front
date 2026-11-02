import { Trophy } from 'lucide-react';
import { useLocation } from 'react-router';
import type { AthleteTrainingProfileDto, MyProfileDto } from '../../../api/contracts';
import { t } from '../../../i18n/i18n.ts';
import { withBackNavigation } from '../../../navigation/backNavigation';
import { personalRecordApprovalLabel } from '../../../utils/athleteMetrics';
import { buildPersonalBestTiles, deriveTrainingPaces } from '../../../utils/me';
import { describeVdotSource, formatVdotValue, mapPaceTableForDisplay } from '../../../utils/trainingProfile';
import { CardHeader, CardHeaderAction, GlassCard, ToneBadge } from '../../glass';
import type { Loadable } from '../CoachAthleteInsights';

type Props = {
  athleteId: string;
  profile: Pick<MyProfileDto, 'personalRecords' | 'personalBests' | 'base10kPaceSeconds' | 'gender'>;
  training: Loadable<AthleteTrainingProfileDto>;
};

/**
 * Paces and personal bests in one card (it was two: the "Me and running" card and the VDOT table):
 * the VDOT chip with where it comes from, every training pace once (codes and paces left to right), and the bests.
 */
export function AthletePacesCard({ athleteId, profile, training }: Props) {
  const location = useLocation();
  const data = training.status === 'ready' ? training.data : null;
  const loading = training.status === 'loading' || training.status === 'idle';
  const vdot = formatVdotValue(data?.vdot);
  const source = describeVdotSource(data?.vdot);
  const rows = mapPaceTableForDisplay(data);
  const threshold = deriveTrainingPaces(profile.base10kPaceSeconds, data).threshold;
  const tiles = buildPersonalBestTiles(profile.personalRecords, profile.personalBests);
  const bests = tiles.filter((tile) => tile.time);

  return (
    <GlassCard as="section" padding="md" aria-labelledby="athlete-paces-title" className="flex min-w-0 flex-col gap-4" data-testid="athlete-paces-card">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <CardHeader id="athlete-paces-title" title={t('Paces and personal bests')} />
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          {vdot ? (
            <span className="g-num inline-flex items-center gap-1.5 rounded-full border border-g-hair bg-white/[0.06] px-3 py-1 text-sm font-semibold text-g-text" data-testid="paces-vdot-chip">
              VDOT <bdi dir="ltr">{vdot}</bdi>{data?.vdot?.isProvisional ? <span className="g-muted font-normal"> · {t('estimate')}</span> : null}
            </span>
          ) : null}
          {threshold ? (
            <span className="g-num inline-flex items-center gap-1.5 rounded-full border border-g-hair bg-white/[0.06] px-3 py-1 text-sm text-g-text-2">
              {t('Threshold pace')} <bdi dir="ltr" className="font-semibold text-g-text">{threshold}</bdi>
            </span>
          ) : null}
        </span>
      </div>
      {source ? <p className="g-small g-muted -mt-2 m-0" data-testid="vdot-source">{source}</p> : null}

      {rows.length > 0 ? (
        <ul className="g-small m-0 flex list-none flex-col p-0" aria-label={t('Training paces')} data-testid="paces-table">
          {rows.map((row) => (
            <li key={`${row.code}-${row.name}`} className="grid min-w-0 grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 border-t border-[var(--g-hair-soft)] py-2.5 first:border-0">
              <span className="flex items-center gap-2">
                <span className={`g-dot ${row.zoneColorClass ?? ''}`} aria-hidden="true" />
                <bdi dir="ltr" className="g-num text-g-muted">{row.code}</bdi>
              </span>
              <span className="min-w-0 break-words">{row.name}</span>
              <bdi dir="ltr" className="g-num text-start text-g-text">{row.pace}</bdi>
            </li>
          ))}
        </ul>
      ) : (
        <p className="g-small g-muted m-0">
          {loading ? t('Loading training zones...') : training.status === 'unavailable' ? t('VDOT paces are not available yet.') : t('No VDOT yet. Add a recent race or a threshold pace to the athlete profile.')}
        </p>
      )}

      <div className="min-w-0">
        <h3 className="g-small g-sub m-0 mb-2 inline-flex items-center gap-1.5">
          <Trophy aria-hidden="true" className="h-3.5 w-3.5 text-partial" />
          {t('Personal bests')}
        </h3>
        {bests.length > 0 ? (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0" data-testid="paces-bests">
            {bests.map((tile) => (
              <li key={tile.key} className="g-tile flex min-w-[7.5rem] flex-col gap-0.5 px-3 py-2">
                <span className="g-small g-sub">{tile.label}</span>
                <bdi dir="ltr" className="g-num text-[18px] font-semibold text-g-text">{tile.time}</bdi>
                <span className="g-small g-muted flex flex-wrap items-center gap-1.5">
                  <span className="g-num">{tile.date || t('No date')}</span>
                  {tile.status ? <ToneBadge tone={tile.status === 'rejected' ? 'missed' : 'partial'} plain>{personalRecordApprovalLabel(tile.status)}</ToneBadge> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="g-small g-muted m-0">{t('No personal bests yet.')}</p>
        )}
      </div>

      <div className="-mb-3 -mt-2 flex">
        <CardHeaderAction to={`/planning/race-calculator?athleteId=${encodeURIComponent(athleteId)}`} state={withBackNavigation({}, { to: `${location.pathname}${location.search}`, label: t('Athlete') })}>{t('Race calculator')}</CardHeaderAction>
      </div>
    </GlassCard>
  );
}
