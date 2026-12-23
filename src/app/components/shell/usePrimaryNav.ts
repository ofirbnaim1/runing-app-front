import { LayoutGrid, BookOpen, CalendarCheck, CalendarDays, CalendarPlus, ClipboardList, Home, Inbox, MessageCircle, Wallet, TrendingUp, UserRound, Users, type LucideIcon } from 'lucide-react';
import { useLocation } from 'react-router';
import { hasCoachWorkspace, isGlobalOwner, useSession } from '../../session-provider';
import {
  buildDockItems,
  isDockItemActive,
  normalizeNavRole,
  type PrimaryNavItem,
  type PrimaryNavKey,
} from '../../navigation/primaryNavigation.ts';
import { isTipsAudience } from '../../utils/tipsAccess.ts';
import { isStrengthAudience } from '../../utils/strengthAccess.ts';

export const PRIMARY_NAV_ICONS: Readonly<Record<PrimaryNavKey, LucideIcon>> = {
  home: Home,
  workouts: CalendarCheck,
  progress: TrendingUp,
  messages: MessageCircle,
  more: LayoutGrid,
  coach: ClipboardList,
  today: Inbox,
  athletes: Users,
  schedule: CalendarDays,
  assign: CalendarPlus,
  library: BookOpen,
  payments: Wallet,
  you: UserRound,
};

export type ResolvedPrimaryNavItem = PrimaryNavItem & {
  icon: LucideIcon;
  active: boolean;
};

/** The signed-in user's primary nav items (role-based) with icons and the active flag. */
export function usePrimaryNav(): ResolvedPrimaryNavItem[] {
  const location = useLocation();
  const { authContext, athleteEmail } = useSession();
  const isAthlete = normalizeNavRole(authContext?.role) === 'athlete';
  const items = buildDockItems({
    isAthlete,
    showCoach: hasCoachWorkspace(authContext),
    showOwner: isGlobalOwner(authContext),
    showMore: isStrengthAudience(athleteEmail),
    showTips: isTipsAudience(athleteEmail),
  });

  return items.map((item) => ({
    ...item,
    icon: PRIMARY_NAV_ICONS[item.key],
    active: isDockItemActive(item, location.pathname, isAthlete),
  }));
}
