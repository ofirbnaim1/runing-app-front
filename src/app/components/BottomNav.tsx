import { Home, TrendingUp, Activity, Users, UserCircle2, Shield } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { isGlobalOwner, isOwner, shouldUseOwnerDashboardAsDefault, useSession } from '../session-provider';

export function BottomNav() {
  const location = useLocation();
  const { authContext } = useSession();
  const role = (authContext?.role || '').trim().toLowerCase();
  const ownerMode = isOwner(authContext);
  const ownerDashboardDefault = shouldUseOwnerDashboardAsDefault(authContext);
  const showCoach = role === 'owner' || role === 'admin' || role === 'coach';

  console.info('[owner-debug] current path', location.pathname);
  console.info('[owner-debug] role', role || 'unknown');
  console.info('[owner-debug] isGlobalOwner', isGlobalOwner(authContext));
  console.info('[owner-debug] isOwner', ownerMode);
  console.info('[owner-debug] ownerDashboardDefault', ownerDashboardDefault);

  const navItems = ownerDashboardDefault
    ? [{ icon: Shield, label: 'Owner', path: '/owner' }]
    : [
        ...(isGlobalOwner(authContext) ? [{ icon: Shield, label: 'Owner', path: '/owner' }] : []),
        { icon: Home, label: 'Home', path: '/' },
        { icon: Activity, label: 'Workouts', path: '/workouts' },
        { icon: TrendingUp, label: 'Compare', path: '/compare' },
        { icon: UserCircle2, label: 'Profile', path: '/profile' },
        ...(showCoach ? [{ icon: Users, label: 'Coach', path: '/coach' }] : []),
      ];
  
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-zinc-800 bg-zinc-900/95 pb-safe backdrop-blur-lg">
      <div className="mx-auto max-w-md px-2 py-2 sm:px-4 sm:py-3">
        <div className={`flex items-center ${navItems.length === 1 ? 'justify-center' : 'justify-around'}`}>
          {navItems.map(({ icon: Icon, label, path }) => {
            // Special handling for nested routes
            const isActive = path === '/'
              ? location.pathname === path
              : path === '/owner'
              ? location.pathname === path || location.pathname.startsWith('/owner/')
              : path === '/workouts'
              ? location.pathname === path || location.pathname.startsWith('/workout/')
              : path === '/coach'
              ? location.pathname === path || location.pathname.startsWith('/coach/') || location.pathname.startsWith('/planning/')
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
