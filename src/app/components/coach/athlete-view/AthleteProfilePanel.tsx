import { useCallback, useEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import type { AthleteTrainingProfileDto } from '../../../api/contracts';
import type { Athlete, AthleteGroup } from '../../../api/planning-contracts';
import type { CalendarEvent } from '../../../api/range-events-contracts';
import { t } from '../../../i18n/i18n.ts';
import {
  ATHLETE_PROFILE_SECTIONS,
  athleteProfileSectionSearch,
  readAthleteProfileSection,
  type AthleteProfileSection,
} from '../../../navigation/athleteProfileSection';
import { formatVdotValue } from '../../../utils/trainingProfile';
import { AthleteMetricsCard } from '../../metrics/AthleteMetricsCard';
import { GlassCard } from '../../glass';
import { HrZonesCard, type Loadable } from '../CoachAthleteInsights';
import { AthleteDetailsCard } from './AthleteDetailsCard';
import { AthleteGoalsRacesSection } from './AthleteGoalsRacesSection';
import { AthletePacesCard } from './AthletePacesCard';
import { ProposalReadinessCard } from '../proposal-review/ProposalReadinessCard';

type Props = {
  athlete: Athlete;
  groups: ReadonlyArray<AthleteGroup>;
  events: ReadonlyArray<CalendarEvent>;
  today: string;
  trainingProfile: Loadable<AthleteTrainingProfileDto>;
  onTrainingProfileChange: (profile: AthleteTrainingProfileDto) => void;
  /** After the coach approves a metric: the paces and zones reload. */
  onMetricsApplied: () => void;
  onEventSaved: (event: CalendarEvent) => void;
  onEventDeleted: (eventId: string) => void;
  openPendingRace?: boolean;
  onPendingRaceConfirmed?: () => void;
};

const SECTION_LABEL: Record<AthleteProfileSection, string> = {
  goals: 'Goals and races',
  paces: 'Paces and bests',
  metrics: 'Metrics',
  details: 'Details and payment',
};

export function profileSectionId(section: AthleteProfileSection) {
  return `athlete-profile-section-${section}`;
}

/** Coach athlete view, "Profile" tab: four sections behind chips; only the chosen one renders. The URL (?section=) remembers it. */
export function AthleteProfilePanel(props: Props) {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const section = readAthleteProfileSection(searchParams.toString());
  const choose = useCallback((next: AthleteProfileSection) => {
    setSearchParams((current) => new URLSearchParams(athleteProfileSectionSearch(next, current.toString())), { replace: true, state: location.state });
  }, [setSearchParams, location.state]);
  // On a phone the chosen chip may sit outside the scroller: bring it into view.
  useEffect(() => {
    document.querySelector<HTMLElement>(`[data-testid="profile-section-chips"] [data-section="${section}"]`)?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, [section]);
  const vdot = props.trainingProfile.status === 'ready' ? formatVdotValue(props.trainingProfile.data.vdot) : null;

  return (
    <div className="g-page-stack flex min-w-0 flex-col" data-testid="athlete-profile">
      <ProposalReadinessCard athleteId={props.athlete.athleteId} reloadKey={props.trainingProfile} onChanged={props.onMetricsApplied} />
      <div className="grid min-w-0 grid-cols-4 gap-1.5 lg:flex lg:flex-wrap lg:gap-2" role="group" aria-label={t('Profile sections')} data-testid="profile-section-chips">
        {ATHLETE_PROFILE_SECTIONS.map((key) => (
          <button
            key={key}
            type="button"
            className="g-chip g-chip-sm g-glass min-h-11 justify-center !px-1.5 text-center leading-tight lg:!px-4"
            aria-pressed={section === key}
            aria-controls={profileSectionId(key)}
            onClick={() => choose(key)}
            data-section={key}
          >
            {t(SECTION_LABEL[key])}
          </button>
        ))}
      </div>

      <div id={profileSectionId(section)} className="flex min-w-0 flex-col gap-3 lg:gap-4" data-testid={`profile-section-${section}`}>
        {section === 'goals' ? (
          <AthleteGoalsRacesSection
            athlete={props.athlete}
            groups={props.groups}
            events={props.events}
            today={props.today}
            vdot={vdot}
            onSaved={props.onEventSaved}
            onDeleted={props.onEventDeleted}
            openPendingRace={props.openPendingRace}
            onPendingRaceConfirmed={props.onPendingRaceConfirmed}
          />
        ) : null}

        {section === 'paces' ? (
          <AthletePacesCard athleteId={props.athlete.athleteId} profile={props.athlete} training={props.trainingProfile} onApplied={props.onMetricsApplied} onUpdateVdot={() => choose('metrics')} />
        ) : null}

        {section === 'metrics' ? (
          <div className="flex min-w-0 flex-col gap-3 lg:gap-4">
            <AthleteMetricsCard athleteId={props.athlete.athleteId} onApplied={props.onMetricsApplied} />
            <GlassCard as="section" padding="md" aria-labelledby="athlete-hr-zones" className="flex min-w-0 flex-col gap-3" data-testid="athlete-zones-card">
              <h2 className="g-label m-0" id="athlete-hr-zones">{t('Heart-rate zones')}</h2>
              <HrZonesCard athleteId={props.athlete.athleteId} profile={props.trainingProfile} onProfileChange={props.onTrainingProfileChange} bare />
            </GlassCard>
          </div>
        ) : null}

        {section === 'details' ? <AthleteDetailsCard athlete={props.athlete} groups={props.groups} /> : null}
      </div>
    </div>
  );
}
