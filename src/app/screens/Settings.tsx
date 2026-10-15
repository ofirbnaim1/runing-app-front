import { forwardRef } from 'react';
import { ChevronRight, Gauge, KeyRound, LogOut, Satellite } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router';
import { ToneBadge } from '../components/glass';
import { useSession } from '../session-provider';
import { isGarminWorkoutImportBlocked, navigateToGarminConnection, navigateToGarminReconnect, resolveGarminConnectionUi } from '../utils/garminConnectionUi';
import { GarminWorkoutPermissionWarning } from '../components/GarminWorkoutPermissionWarning';

// Profile and Settings are one screen. /settings keeps working (bottom nav, older links, the
// Change Password back link) and lands on the settings section of /profile.
export function Settings() {
  return <Navigate to={{ pathname: '/profile', hash: '#settings' }} replace />;
}

const GARMIN_BADGE = {
  connected: { tone: 'actual', label: 'Connected' },
  reconnect: { tone: 'partial', label: 'Needs attention' },
  connect: { tone: 'neutral', label: 'Not connected' },
} as const;

function formatLastSync(value: string | null | undefined) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

type SettingsPanelProps = {
  /** Show the "Goal & training paces" shortcut to the training section. */
  showTrainingLink?: boolean;
};

/** Account settings: Garmin connection (athletes), change password, sign out. */
export const SettingsPanel = forwardRef<HTMLHeadingElement, SettingsPanelProps>(({ showTrainingLink = false }, headingRef) => {
  const navigate = useNavigate();
  const { authContext, garmin, logout } = useSession();
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const garminConnectionUi = resolveGarminConnectionUi(garmin);
  const badge = GARMIN_BADGE[garminConnectionUi.kind];
  const lastSync = garminConnectionUi.kind === 'connected' ? formatLastSync(garmin?.lastSyncAt) : '';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const rowClass = 'flex min-h-12 w-full min-w-0 items-center gap-3 rounded-g-sm text-left text-[14.5px] no-underline transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--g-accent)]';

  return (
    <section id="settings" aria-labelledby="settings-title" className="g-glass g-card g-pad-md flex min-w-0 scroll-mt-24 flex-col gap-1">
      <h2 id="settings-title" ref={headingRef} tabIndex={-1} className="g-label m-0 outline-none">Settings</h2>
      <div className="g-list flex min-w-0 flex-col">
        {isAthlete ? (
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <Satellite className="mt-0.5 h-4 w-4 shrink-0 text-planned" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <h3 className="g-h3 m-0">{garminConnectionUi.settingsStatus}</h3>
                  <ToneBadge tone={badge.tone}>{badge.label}</ToneBadge>
                </div>
                <p className="g-small g-sub m-0 mt-1 leading-relaxed">{garminConnectionUi.description}</p>
                {lastSync ? <p className="g-small g-muted m-0 mt-1">Last sync {lastSync}</p> : null}
              </div>
            </div>

            {isGarminWorkoutImportBlocked(garmin) ? (
              <GarminWorkoutPermissionWarning onReconnect={() => navigateToGarminReconnect(navigate)} />
            ) : null}

            {garminConnectionUi.actionLabel ? (
              <button
                type="button"
                className="g-btn g-btn-accent g-btn-block"
                onClick={() => navigateToGarminConnection(navigate)}
              >
                {garminConnectionUi.actionLabel}
              </button>
            ) : null}
          </div>
        ) : null}

        {showTrainingLink ? (
          <a href="#training" className={`${rowClass} text-g-text hover:text-g-accent`}>
            <Gauge className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1">Goal &amp; training paces</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          </a>
        ) : null}

        <Link to="/change-password" className={`${rowClass} text-g-text hover:text-g-accent`}>
          <KeyRound className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          <span className="min-w-0 flex-1">Change password</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
        </Link>

        <button type="button" onClick={() => void handleLogout()} className={`${rowClass} cursor-pointer border-0 bg-transparent text-[var(--g-missed)] hover:text-[var(--g-negative)]`}>
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">Sign out</span>
        </button>
      </div>
    </section>
  );
});

SettingsPanel.displayName = 'SettingsPanel';
