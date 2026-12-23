import { Calculator, ClipboardCheck, MessagesSquare, Target, type LucideIcon, Dumbbell, Lightbulb } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { PRIMARY_NAV_ICONS } from './usePrimaryNav';
import { NavItemIcon } from './NavItemIcon';
import { GlassAvatar } from '../glass/GlassAvatar';
import { ClubMark } from '../brand/ClubMark';
import { useClubLogoUrl } from '../brand/ClubBrand';
import { FitOneLine } from '../brand/FitOneLine';
import { useAppName } from '../../useAppName';
import { hasCoachWorkspace, isGlobalOwner, useSession } from '../../session-provider';
import { t } from '../../i18n/i18n.ts';
import {
  activeSideNavPath,
  buildSideNav,
  navBadge,
  normalizeNavRole,
  type NavBadges,
  type SideNavExtraKey,
  type SideNavItem,
} from '../../navigation/primaryNavigation.ts';
import { isTipsAudience } from '../../utils/tipsAccess.ts';
import { isStrengthAudience } from '../../utils/strengthAccess.ts';

const EXTRA_ICONS: Readonly<Record<SideNavExtraKey, LucideIcon>> = {
  conversations: MessagesSquare,
  raceCalculator: Calculator,
  raceForecasts: Target,
  proposalReview: ClipboardCheck,
  tips: Lightbulb,
  strength: Dumbbell,
};

const iconFor = (key: SideNavItem['key']): LucideIcon =>
  (EXTRA_ICONS as Record<string, LucideIcon>)[key] ?? (PRIMARY_NAV_ICONS as Record<string, LucideIcon>)[key];

/**
 * Desktop (1024px+) side menu: the club on top, every destination by name, the account at the bottom; under
 * 1360px it is a slim icon column (the calm computer look, so the board and the tables keep their width).
 * Below 1024px the BottomNav dock is used instead. Approved 2026-11-23 (desktop redesign, option א).
 */
export function SideRail({ badges = {} }: { badges?: NavBadges }) {
  const { pathname } = useLocation();
  const { authContext, athleteEmail } = useSession();
  const clubName = useAppName();
  const logoUrl = useClubLogoUrl();
  const isAthlete = normalizeNavRole(authContext?.role) === 'athlete';
  const nav = buildSideNav({ isAthlete, showCoach: hasCoachWorkspace(authContext), showOwner: isGlobalOwner(authContext), showMore: isStrengthAudience(athleteEmail), showTips: isTipsAudience(athleteEmail) });
  const activePath = activeSideNavPath(nav, pathname, isAthlete);
  const railBadges: NavBadges = { ...badges, conversationsOnOwnItem: nav.main.some((item) => item.key === 'conversations') };
  const userName = authContext?.user?.fullName?.trim() || authContext?.user?.displayName?.trim() || authContext?.user?.email?.trim() || '';
  const userEmail = authContext?.user?.email?.trim() || '';

  const link = ({ key, label, title, path }: SideNavItem) => {
    const icon = iconFor(key);
    const badge = navBadge(key, railBadges);
    const active = path === activePath;
    return (
      <Link
        key={path}
        to={path}
        title={title}
        aria-label={badge > 0 ? t('{label}, {count} unread', { label, count: badge }) : undefined}
        aria-current={active ? 'page' : undefined}
        className={`g-nav-link${active ? ' is-on' : ''}`}
        data-nav-key={key}
      >
        <NavItemIcon icon={icon} badge={badge} />
        <span className="g-nav-label">{label}</span>
      </Link>
    );
  };

  return (
    <nav aria-label={t('Primary')} className="g-rail hidden lg:flex" data-glass="side-rail">
      <div className="g-rail-club">
        {logoUrl
          ? <img src={logoUrl} alt="" className="g-rail-logo" />
          : <span className="g-rail-logo" aria-hidden="true"><ClubMark /></span>}
        <FitOneLine className="g-rail-brand" minPx={11} data-testid="rail-brand"><bdi>{clubName}</bdi></FitOneLine>
      </div>

      {nav.main.map(link)}

      {nav.tools.length ? <p className="g-rail-group">{nav.toolsLabel ?? t('Tools')}</p> : null}
      {nav.tools.map(link)}

      <Link
        to={nav.you.path}
        title={nav.you.title}
        aria-current={activePath === nav.you.path ? 'page' : undefined}
        className={`g-nav-link g-rail-account${activePath === nav.you.path ? ' is-on' : ''}`}
        data-nav-key="you"
      >
        <GlassAvatar name={userName} email={userEmail} imageUrl={authContext?.user?.profileImageUrl?.trim() || ''} size="sm" />
        <FitOneLine className="g-nav-label" minPx={11} dir="auto">{userName || nav.you.label}</FitOneLine>
      </Link>
    </nav>
  );
}
