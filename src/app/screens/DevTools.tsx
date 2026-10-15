import { Trash2, CheckCircle2, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router';
import { GlassCard, PageHeader, ToneBadge } from '../components/glass';
import { useSession } from '../session-provider';

export function DevTools() {
  const navigate = useNavigate();
  const { authenticated, athleteEmail, garmin, login, logout, refresh } = useSession();
  const isConnected = garmin?.status === 'connected' || garmin?.status === 'syncing';

  const handleClearAuth = async () => {
    await logout();
    navigate('/login');
  };

  // Never hardcode credentials here. Put them in .env.development.local (git-ignored).
  const devLoginEmail = import.meta.env.VITE_DEV_LOGIN_EMAIL || athleteEmail || '';
  const devLoginPassword = import.meta.env.VITE_DEV_LOGIN_PASSWORD || '';
  const canSetAuth = Boolean(devLoginEmail && devLoginPassword);

  const handleSetAuth = async () => {
    if (!canSetAuth) return;
    await login(devLoginEmail, devLoginPassword);
    navigate('/');
  };

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pt-safe pt-8 pb-8 lg:p-0">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">
        <PageHeader title="Dev Tools" subtitle="Testing utilities for authentication flow" />

        <GlassCard className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <span className="g-h3">Auth Status</span>
            <ToneBadge tone={authenticated ? (isConnected ? 'good' : 'partial') : 'bad'}>
              {authenticated ? (isConnected ? 'Connected' : garmin?.status || 'Authenticated') : 'Not Connected'}
            </ToneBadge>
          </div>
          <div className="g-small g-muted">{athleteEmail || 'No athlete email stored'}</div>
        </GlassCard>

        <div className="flex flex-col gap-3">
          <button type="button" onClick={refresh} className="g-btn g-btn-block">
            <RefreshCw aria-hidden="true" />
            Refresh Bootstrap State
          </button>

          <button type="button" onClick={handleSetAuth} disabled={!canSetAuth} className="g-btn g-btn-accent g-btn-block">
            <CheckCircle2 aria-hidden="true" />
            Set as Authenticated
          </button>
          {!canSetAuth ? (
            <p className="g-small g-muted m-0">
              Set VITE_DEV_LOGIN_EMAIL and VITE_DEV_LOGIN_PASSWORD in .env.development.local to enable.
            </p>
          ) : null}

          <button type="button" onClick={handleClearAuth} className="g-btn g-btn-danger g-btn-block">
            <Trash2 aria-hidden="true" />
            Clear Auth & Reset
          </button>
        </div>

        <div className="flex flex-col gap-2 pt-4">
          <h2 className="g-label m-0">Quick Navigation</h2>
          <button type="button" onClick={() => navigate('/login')} className="g-btn g-btn-block">Login Screen</button>
          <button type="button" onClick={() => navigate('/connect-garmin')} className="g-btn g-btn-block">Connect Garmin</button>
          <button type="button" onClick={() => navigate('/')} className="g-btn g-btn-block">Dashboard</button>
        </div>
      </div>
    </div>
  );
}
