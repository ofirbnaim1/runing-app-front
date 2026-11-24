import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Plus } from 'lucide-react';
import { t } from '../../../i18n/i18n.ts';
import { GlassAvatar, ToneBadge } from '../../glass';
import { FitOneLine } from '../../brand/FitOneLine';

type Props = {
  name: string;
  email: string;
  imageUrl?: string | null;
  groupName?: string;
  /** undefined while the connection is still loading. */
  garminConnected?: boolean;
  /** "Next race: 10K Raanana · 39 days", empty without a race. */
  raceText?: string;
  assignPath: string;
  /** The page's back control (one step back), on the computer shown as the small "Athletes" crumb. */
  back: ReactNode;
  /** The ⋯ actions menu. */
  menu: ReactNode;
  onMessage: () => void;
};

/** "Group · Garmin connected": no email here, it lives in the profile tab. */
export function athleteHeaderSubtitle(groupName: string | undefined, garminConnected: boolean | undefined): string {
  const garmin = typeof garminConnected === 'boolean' ? (garminConnected ? t('Garmin connected') : t('No Garmin')) : '';
  return [groupName, garmin].filter(Boolean).join(' · ');
}

/**
 * Phone: one row (back, avatar, name + group/Garmin, menu) and a second row with the race chip and a small
 * "Schedule" pill. Computer: one glass card with the crumb, name, chips and the actions.
 */
export function AthleteHeader({ name, email, imageUrl, groupName, garminConnected, raceText, assignPath, back, menu, onMessage }: Props) {
  const subtitle = athleteHeaderSubtitle(groupName, garminConnected);
  const race = raceText ? <ToneBadge tone="partial">{raceText}</ToneBadge> : null;
  return (
    <header className="flex min-w-0 flex-col gap-2" data-testid="athlete-header">
      <div className="flex min-w-0 flex-col gap-2 lg:hidden">
        <div className="flex min-w-0 items-center gap-2">
          {back}
          <GlassAvatar name={name} email={email} imageUrl={imageUrl} size="md" className="shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col">
            <FitOneLine lines={2} className="t-h2 font-semibold text-g-text" data-testid="athlete-header-name">{name}</FitOneLine>
            {subtitle ? <span className="g-small g-sub min-w-0 break-words">{subtitle}</span> : null}
          </div>
          {menu}
        </div>
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">{race}</div>
          <Link className="g-btn g-btn-accent g-btn-sm shrink-0" to={assignPath}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('Schedule')}
          </Link>
        </div>
      </div>

      {/* Computer (2026-11-23 redesign): the page's title row — the way back, the athlete, the actions; no card around it. */}
      <div className="g-av-head hidden min-w-0 lg:flex" data-testid="athlete-header-desk">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex shrink-0 items-center">{back}</span>
          <span className="g-muted shrink-0" aria-hidden="true">/</span>
          <GlassAvatar name={name} email={email} imageUrl={imageUrl} size="sm" className="shrink-0" />
          <h1 className="g-av-name m-0 min-w-0 break-words text-g-text">{name}</h1>
          {subtitle ? <span className="g-small g-sub">{subtitle}</span> : null}
          {race}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" className="g-btn" onClick={onMessage}>{t('Message')}</button>
          <Link className="g-btn g-btn-accent" to={assignPath}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('Schedule workout')}
          </Link>
          {menu}
        </div>
      </div>
    </header>
  );
}
