import { Activity, Calendar, LayoutDashboard, Settings, Shield, TrendingUp, Users } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { debugDualOwnerState, hasCoachWorkspace, isDualOwnerCoach, isGlobalOwner, isOwnerOnly, shouldUseOwnerDashboardAsDefault, useSession } from '../session-provider';

export function BottomNav() {
  const location = useLocation();
  const { authContext } = useSession();
  const email = (authContext?.user?.email || '').trim().toLowerCase();
  const role = (authContext?.role || '').trim().toLowerCase();
  const ownerOnly = isOwnerOnly(authContext);
  const dualOwnerCoach = isDualOwnerCoach(authContext);
  const ownerDashboardDefault = shouldUseOwnerDashboardAsDefault(authContext);
  const showCoach = hasCoachWorkspace(authContext);
  const showWorkouts = role === 'athlete';
  const showCalendar = role === 'athlete';
  const showCompare = !showCoach && role === 'athlete';

  console.info('[owner-debug] current path', location.pathname);
  console.info('[owner-debug] role', role || 'unknown');
  console.info('[owner-debug] isGlobalOwner', isGlobalOwner(authContext));
  console.info('[owner-debug] hasCoachWorkspace', hasCoachWorkspace(authContext));
  console.info('[owner-debug] isOwnerOnly', ownerOnly);
  console.info('[owner-debug] isDualOwnerCoach', dualOwnerCoach);
  console.info('[owner-debug] ownerDashboardDefault', ownerDashboardDefault);
  console.info('[owner-debug] nav items', ownerDashboardDefault ? 'Owner' : [
    ...(showCalendar ? ['Calendar'] : []),
    ...(showWorkouts ? ['Workouts'] : []),
    ...(showCompare ? ['Compare'] : []),
    'Dashboard',
    'Settings',
    ...(showCoach ? ['Coach'] : []),
    ...(isGlobalOwner(authContext) ? ['Owner'] : []),
  ].join(', '));

  const navItems = ownerDashboardDefault
    ? [{ icon: Shield, label: 'Owner', path: '/owner' }]
    : [
        ...(showCalendar ? [{ icon: Calendar, label: 'Calendar', path: '/calendar' }] : []),
        ...(showWorkouts ? [{ icon: Activity, label: 'Workouts', path: '/workouts' }] : []),
        ...(showCompare ? [{ icon: TrendingUp, label: 'Compare', path: '/compare' }] : []),
        { icon: LayoutDashboard, label: 'Dashboard', path: '/dashboard' },
        { icon: Settings, label: 'Settings', path: '/settings' },
        ...(showCoach ? [{ icon: Users, label: 'Coach', path: '/coach' }] : []),
        ...(isGlobalOwner(authContext) ? [{ icon: Shield, label: 'Owner', path: '/owner' }] : []),
      ];

  if (email === 'ofir2880@gmail.com') {
    debugDualOwnerState('BottomNav', authContext, navItems.map((item) => item.label));
  }
  
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-zinc-800 bg-zinc-900/95 pb-safe backdrop-blur-lg">
      <div className="mx-auto w-full max-w-6xl px-2 py-2 sm:px-4 sm:py-3">
        <div className={`flex items-center ${navItems.length === 1 ? 'justify-center' : 'justify-around'}`}>
          {navItems.map(({ icon: Icon, label, path }) => {
            // Special handling for nested routes
            const isActive = path === '/'
              ? location.pathname === path
              : path === '/owner'
              ? location.pathname === path || location.pathname.startsWith('/owner/')
              : path === '/workouts'
              ? location.pathname === path || location.pathname.startsWith('/workout/') || location.pathname.startsWith('/workouts/scheduled/')
              : path === '/calendar'
              ? location.pathname === path
              : path === '/settings'
              ? location.pathname === path || location.pathname === '/profile' || location.pathname === '/change-password'
              : path === '/coach'
              ? location.pathname === path
                || location.pathname.startsWith('/coach/')
                || location.pathname.startsWith('/planning/')
                || (!showWorkouts && (location.pathname.startsWith('/workout/') || location.pathname.startsWith('/workouts/scheduled/')))
              : location.pathname === path;

            return (
              <Link
                key={path}
                to={path}
                className={`flex min-h-12 min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 transition-colors ${
                  isActive ? 'text-blue-400' : 'text-zinc-400'
                }`}
              >
                <Icon className="w-5 h-5 icon-action" />
                <span className="text-[10px] leading-none">{label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
