import { Calendar, Home, PersonStanding, Settings, Shield, TrendingUp, Users } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { debugDualOwnerState, hasCoachWorkspace, isDualOwnerCoach, isGlobalOwner, isOwnerOnly, useSession } from '../session-provider';

export function BottomNav() {
  const location = useLocation();
  const { authContext } = useSession();
  const email = (authContext?.user?.email || '').trim().toLowerCase();
  const role = (authContext?.role || '').trim().toLowerCase();
  const ownerOnly = isOwnerOnly(authContext);
  const dualOwnerCoach = isDualOwnerCoach(authContext);
  const showCoach = hasCoachWorkspace(authContext);
  const showOwner = isGlobalOwner(authContext);
  const isAthlete = role === 'athlete';
  const showWorkouts = isAthlete;
  const showCalendar = isAthlete;
  const showCompare = isAthlete;
  const showDashboard = isAthlete;

  console.info('[owner-debug] current path', location.pathname);
  console.info('[owner-debug] role', role || 'unknown');
  console.info('[owner-debug] isGlobalOwner', isGlobalOwner(authContext));
  console.info('[owner-debug] hasCoachWorkspace', hasCoachWorkspace(authContext));
  console.info('[owner-debug] isOwnerOnly', ownerOnly);
  console.info('[owner-debug] isDualOwnerCoach', dualOwnerCoach);
  console.info('[owner-debug] nav items', [
    ...(showDashboard ? ['Home'] : []),
    ...(showCalendar ? ['Calendar'] : []),
    ...(showWorkouts ? ['Workouts'] : []),
    ...(showCompare ? ['Compare'] : []),
    ...(showCoach ? ['Coach'] : []),
    ...(showOwner ? ['Owner'] : []),
    'Settings',
  ].join(', '));

  const navItems = [
    ...(showDashboard ? [{ icon: Home, label: 'Home', path: '/' }] : []),
    ...(showCalendar ? [{ icon: Calendar, label: 'Calendar', path: '/calendar' }] : []),
    ...(showWorkouts ? [{ icon: PersonStanding, label: 'Workouts', path: '/workouts' }] : []),
    ...(showCompare ? [{ icon: TrendingUp, label: 'Compare', path: '/compare' }] : []),
    ...(showCoach ? [{ icon: Users, label: 'Coach', path: '/coach' }] : []),
    ...(showOwner ? [{ icon: Shield, label: 'Owner', path: '/owner' }] : []),
    { icon: Settings, label: 'Settings', path: '/settings' },
  ];

  if (email === 'ofir2880@gmail.com') {
    debugDualOwnerState('BottomNav', authContext, navItems.map((item) => item.label));
  }
  
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 w-full border-t border-zinc-800 bg-black/95 pb-safe shadow-[0_-8px_24px_rgba(0,0,0,0.35)] backdrop-blur">
      <div className="mx-auto w-full max-w-6xl px-2 py-2 sm:px-4 sm:py-3">
        <div className={`flex items-center ${navItems.length === 1 ? 'justify-center' : 'justify-around'}`}>
          {navItems.map(({ icon: Icon, label, path }) => {
            // Special handling for nested routes
            const isActive = path === '/'
              ? location.pathname === path || location.pathname === '/dashboard'
              : path === '/owner'
              ? location.pathname === path || location.pathname.startsWith('/owner/')
              : path === '/dashboard'
              ? location.pathname === '/' || location.pathname === path
              : path === '/workouts'
              ? location.pathname === path || location.pathname.startsWith('/workout/') || location.pathname.startsWith('/workouts/scheduled/')
              : path === '/calendar'
              ? location.pathname === path
              : path === '/settings'
              ? location.pathname === path || location.pathname === '/profile' || location.pathname === '/change-password'
              : path === '/coach'
              ? location.pathname === '/'
                || location.pathname === '/dashboard'
                || location.pathname === path
                || location.pathname.startsWith('/coach/')
                || location.pathname.startsWith('/planning/')
                || (!showWorkouts && (location.pathname.startsWith('/workout/') || location.pathname.startsWith('/workouts/scheduled/')))
              : location.pathname === path;

            const iconSizeClass = label === 'Workouts' ? 'h-6 w-6' : 'h-5 w-5';

            return (
              <Link
                key={path}
                to={path}
                className={`flex min-h-12 min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 transition-colors ${
                  isActive ? 'text-sky-400' : 'text-zinc-400'
                }`}
              >
                <Icon className={iconSizeClass} />
                <span className="text-[10px] leading-none">{label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
