import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { AuthMeDto, GarminConnectionStatusDto, SessionBootstrapDto } from './api/contracts';
import { fetchAuthMe, fetchGarminConnectionStatus, fetchSessionBootstrap, loginAuth, logoutSession } from './api/runcompare';
import { toApiError } from './api/client';
import { clearAccessToken, clearFrontendSession, getAccessToken, setAccessToken, syncFrontendAthleteEmail } from './session';
import { clearPlanningSession, setPlanningSession } from './planning-session';

type SessionContextValue = {
  loading: boolean;
  error: string;
  authenticated: boolean;
  authContext: AuthMeDto | null;
  athleteEmail: string;
  garmin: GarminConnectionStatusDto | null;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  updateGarminStatus: (status: GarminConnectionStatusDto | null) => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

function applyLocalSession(bootstrap: SessionBootstrapDto) {
  if (bootstrap.authenticated && bootstrap.athleteEmail) {
    syncFrontendAthleteEmail(bootstrap.athleteEmail);
  }
}

function resolveAuthenticatedEmail(auth: AuthMeDto | null) {
  if (!auth) return '';
  return (auth.athleteEmail?.trim() || auth.user?.email?.trim() || '');
}

function isCoachSideRole(role: string | undefined) {
  const normalizedRole = (role || '').trim().toLowerCase();
  return normalizedRole === 'owner' || normalizedRole === 'admin' || normalizedRole === 'coach';
}

function isAthleteRole(role: string | undefined) {
  return (role || '').trim().toLowerCase() === 'athlete';
}

export function resolveAuthenticatedRoute(auth: AuthMeDto | null, garmin: GarminConnectionStatusDto | null) {
  if (auth?.mustChangePassword) {
    return '/change-password';
  }

  const role = (auth?.role || '').trim().toLowerCase();
  const permissions = auth?.permissions ?? [];
  if (isCoachSideRole(role)) {
    const target = '/';
    console.info('[route-debug] role', role);
    console.info('[route-debug] permissions', permissions.join(','));
    console.info('[route-debug] garmin status', garmin?.status ?? 'none');
    console.info('[route-debug] selected route', target);
    return target;
  }

  if (!isAthleteRole(role)) {
    const target = '/';
    console.info('[route-debug] role', role || 'unknown');
    console.info('[route-debug] permissions', permissions.join(','));
    console.info('[route-debug] garmin status', garmin?.status ?? 'none');
    console.info('[route-debug] selected route', target);
    return target;
  }

  let target = '/connect-garmin';
  switch (garmin?.status) {
    case 'connected':
    case 'syncing':
      target = '/';
      break;
    case 'reconnect_required':
    case 'error':
      target = '/garmin-error';
      break;
    case 'never_connected':
    case 'disconnected':
    default:
      target = '/connect-garmin';
      break;
  }

  console.info('[route-debug] role', role);
  console.info('[route-debug] permissions', permissions.join(','));
  console.info('[route-debug] garmin status', garmin?.status ?? 'none');
  console.info('[route-debug] selected route', target);
  return target;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [authenticated, setAuthenticated] = useState(false);
  const [authContext, setAuthContext] = useState<AuthMeDto | null>(null);
  const [athleteEmail, setAthleteEmail] = useState('');
  const [garmin, setGarmin] = useState<GarminConnectionStatusDto | null>(null);

  const applyBootstrap = useCallback((next: SessionBootstrapDto) => {
    applyLocalSession(next);
    setAthleteEmail(next.athleteEmail ?? '');
    setGarmin(next.garmin ?? null);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const storedToken = getAccessToken();
      const hasStoredToken = Boolean(storedToken);
      console.info('[auth-debug] auth/me called', hasStoredToken);
      if (!hasStoredToken) {
        setAuthenticated(false);
        setAuthContext(null);
        clearPlanningSession();
        const next = await fetchSessionBootstrap();
        applyBootstrap(next);
        return;
      }

      const auth = await fetchAuthMe();
      setAuthContext(auth);
      setAuthenticated(Boolean(auth.isAuthenticated));
      const resolvedEmail = resolveAuthenticatedEmail(auth);
      setAthleteEmail(resolvedEmail);
      if (resolvedEmail) {
        syncFrontendAthleteEmail(resolvedEmail);
      }
      setPlanningSession({
        clubId: auth.club?.clubId ?? '',
        coachEmail: auth.coachEmail || auth.user?.email || '',
      });

      if (resolvedEmail) {
        const status = await fetchGarminConnectionStatus(resolvedEmail);
        setGarmin(status);
      } else {
        setGarmin(null);
      }
    } catch (err) {
      setError(toApiError(err).message);
      setAuthenticated(false);
      setAuthContext(null);
      setAthleteEmail('');
      setGarmin(null);
      clearAccessToken();
      clearPlanningSession();
      clearFrontendSession();
    } finally {
      setLoading(false);
    }
  }, [applyBootstrap]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    clearFrontendSession();
    const authLogin = await loginAuth(email, password);
    const accessToken = authLogin.accessToken?.trim() ?? '';
    console.info('[auth-debug] login returned accessToken', Boolean(accessToken));
    if (!accessToken) {
      throw new Error('Login succeeded but accessToken is missing.');
    }
    setAccessToken(accessToken);
    console.info('[auth-debug] token stored', Boolean(getAccessToken()));
    console.info('[auth-debug] auth/me called', true);
    const auth = await fetchAuthMe();
    setAuthContext(auth);
    setAuthenticated(Boolean(auth.isAuthenticated));
    const resolvedEmail = resolveAuthenticatedEmail(auth);
    setAthleteEmail(resolvedEmail);
    if (resolvedEmail) {
      syncFrontendAthleteEmail(resolvedEmail);
    }
    setPlanningSession({
      clubId: auth.club?.clubId ?? '',
      coachEmail: auth.coachEmail || auth.user?.email || '',
    });

    if (resolvedEmail) {
      const status = await fetchGarminConnectionStatus(resolvedEmail);
      setGarmin(status);
    } else {
      setGarmin(null);
    }
    setError('');
    setLoading(false);
    return;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutSession();
    } catch {
      // Continue local cleanup even if legacy session logout fails.
    }
    clearAccessToken();
    clearPlanningSession();
    clearFrontendSession();
    setAuthenticated(false);
    setAuthContext(null);
    setAthleteEmail('');
    setGarmin(null);
    setError('');
  }, []);

  const updateGarminStatus = useCallback((status: GarminConnectionStatusDto | null) => {
    setGarmin(status);
    if (status?.athleteEmail) {
      setAthleteEmail(status.athleteEmail);
      syncFrontendAthleteEmail(status.athleteEmail);
      setAuthenticated(true);
    }
  }, []);

  const value = useMemo<SessionContextValue>(() => ({
    loading,
    error,
    authenticated,
    authContext,
    athleteEmail,
    garmin,
    refresh,
    login,
    logout,
    updateGarminStatus,
  }), [authContext, authenticated, athleteEmail, error, garmin, loading, login, logout, refresh, updateGarminStatus]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('useSession must be used within SessionProvider');
  }

  return context;
}
