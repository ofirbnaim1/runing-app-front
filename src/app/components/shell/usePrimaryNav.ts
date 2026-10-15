import { Calendar, Home, PersonStanding, Settings, Shield, TrendingUp, Users, type LucideIcon } from 'lucide-react';
import { useLocation } from 'react-router';
import { hasCoachWorkspace, isGlobalOwner, useSession } from '../../session-provider';
import {
  buildPrimaryNavItems,
  isPrimaryNavItemActive,
  normalizeNavRole,
  type PrimaryNavItem,
  type PrimaryNavKey,
} from '../../navigation/primaryNavigation.ts';

export const PRIMARY_NAV_ICONS: Readonly<Record<PrimaryNavKey, LucideIcon>> = {
  home: Home,
  calendar: Calendar,
  workouts: PersonStanding,
  compare: TrendingUp,
  coach: Users,
  owner: Shield,
  settings: Settings,
};

export type ResolvedPrimaryNavItem = PrimaryNavItem & {
  icon: LucideIcon;
  active: boolean;
};

/** The signed-in user's primary nav items (role-based) with icons and the active flag. */
export function usePrimaryNav(): ResolvedPrimaryNavItem[] {
  const location = useLocation();
  const { authContext } = useSession();
  const isAthlete = normalizeNavRole(authContext?.role) === 'athlete';
  const items = buildPrimaryNavItems({
    isAthlete,
    showCoach: hasCoachWorkspace(authContext),
    showOwner: isGlobalOwner(authContext),
  });

  return items.map((item) => ({
    ...item,
    icon: PRIMARY_NAV_ICONS[item.key],
    active: isPrimaryNavItemActive(item.path, location.pathname, isAthlete),
  }));
}
