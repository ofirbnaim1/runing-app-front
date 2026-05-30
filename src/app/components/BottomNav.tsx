import { Home, TrendingUp, Activity, Users, UserCircle2 } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { useSession } from '../session-provider';

export function BottomNav() {
  const location = useLocation();
  const { authContext } = useSession();
  const role = (authContext?.role || '').trim().toLowerCase();
  const showCoach = role === 'owner' || role === 'admin' || role === 'coach';

  const navItems = [
    { icon: Home, label: 'Home', path: '/' },
    { icon: Activity, label: 'Workouts', path: '/workouts' },
    { icon: TrendingUp, label: 'Compare', path: '/compare' },
    { icon: UserCircle2, label: 'Profile', path: '/profile' },
    ...(showCoach ? [{ icon: Users, label: 'Coach', path: '/coach' }] : []),
  ];
  
  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-zinc-900/95 backdrop-blur-lg border-t border-zinc-800 pb-safe">
      <div className="max-w-md mx-auto px-4 py-3">
        <div className="flex justify-around items-center">
          {navItems.map(({ icon: Icon, label, path }) => {
            // Special handling for nested routes
            const isActive = path === '/'
              ? location.pathname === path
              : path === '/workouts'
              ? location.pathname === path || location.pathname.startsWith('/workout/')
              : path === '/coach'
              ? location.pathname === path || location.pathname.startsWith('/coach/') || location.pathname.startsWith('/planning/')
              : location.pathname === path;

            return (
              <Link
                key={path}
                to={path}
                className={`flex flex-col items-center gap-0.5 transition-colors min-w-[60px] ${
                  isActive ? 'text-blue-400' : 'text-zinc-400'
                }`}
              >
                <Icon className="w-5 h-5 icon-action" />
                <span className="text-[10px]">{label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
