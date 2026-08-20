import { KeyRound, LogOut, Satellite, User } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { resolveCoachOwnerRoleLabel, useSession } from '../session-provider';
import { formatUserRole } from '../utils/formatters';
import { navigateToGarminConnection, resolveGarminConnectionUi } from '../utils/garminConnectionUi';

export function Settings() {
  const navigate = useNavigate();
  const { athleteEmail, authContext, garmin, logout } = useSession();
  const roleLabel = resolveCoachOwnerRoleLabel(authContext, '/settings') || formatUserRole(authContext?.role);
  const fullName = authContext?.user?.fullName?.trim() || authContext?.user?.displayName?.trim() || athleteEmail || 'User';
  const email = athleteEmail || authContext?.user?.email || 'No email';
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const garminConnectionUi = resolveGarminConnectionUi(garmin);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-zinc-950 pb-24 text-white">
      <div className="px-4 pt-safe pt-8 pb-4">
        <h1 className="text-xl font-bold">Settings</h1>
      </div>

      <div className="space-y-3 px-4">
        <Card className="border-zinc-800 bg-zinc-900/60 p-4">
          <p className="text-sm font-semibold text-zinc-100">{fullName}</p>
          <p className="mt-1 truncate text-xs text-zinc-500">{email}</p>
          <p className="mt-2 text-xs text-zinc-400">{roleLabel}</p>
        </Card>

        <Button type="button" variant="outline" className="w-full justify-start border-zinc-700" onClick={() => navigate('/profile')}>
          <User className="mr-2 h-4 w-4" />
          Profile
        </Button>

        {isAthlete ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-400">
                <Satellite className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-zinc-100">{garminConnectionUi.settingsStatus}</p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">{garminConnectionUi.description}</p>
              </div>
            </div>

            {garminConnectionUi.actionLabel ? (
              <Button
                type="button"
                className="mt-4 min-h-11 w-full"
                onClick={() => navigateToGarminConnection(navigate)}
              >
                {garminConnectionUi.actionLabel}
              </Button>
            ) : null}
          </Card>
        ) : null}

        <Button type="button" variant="outline" className="w-full justify-start border-zinc-700" onClick={() => navigate('/change-password')}>
          <KeyRound className="mr-2 h-4 w-4" />
          Change Password
        </Button>

        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-3 font-medium text-zinc-100 transition-all duration-200 hover:border-zinc-600 hover:bg-zinc-700"
        >
          <LogOut className="h-4 w-4" />
          Log out
        </button>
      </div>
    </div>
  );
}
