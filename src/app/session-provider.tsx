import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { GarminConnectionStatusDto, SessionBootstrapDto } from './api/contracts';
import { fetchSessionBootstrap, loginSession, logoutSession } from './api/runcompare';
import { toApiError } from './api/client';
import { clearFrontendSession, syncFrontendAthleteEmail } from './session';

type SessionContextValue = {
  loading: boolean;
  error: string;
  authenticated: boolean;
  athleteEmail: string;
  garmin: GarminConnectionStatusDto | null;
  refresh: () => Promise<void>;
  login: (athleteEmail: string) => Promise<SessionBootstrapDto>;
  logout: () => Promise<void>;
  updateGarminStatus: (status: GarminConnectionStatusDto | null) => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

function applyLocalSession(bootstrap: SessionBootstrapDto) {
  if (bootstrap.authenticated && bootstrap.athleteEmail) {
    syncFrontendAthleteEmail(bootstrap.athleteEmail);
    return;
  }

  clearFrontendSession();
}

export function resolveAuthenticatedRoute(garmin: GarminConnectionStatusDto | null) {
  switch (garmin?.status) {
    case 'connected':
    case 'syncing':
      return '/';
    case 'reconnect_required':
    case 'error':
      return '/garmin-error';
    case 'never_connected':
    case 'disconnected':
    default:
      return '/connect-garmin';
  }
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [authenticated, setAuthenticated] = useState(false);
  const [athleteEmail, setAthleteEmail] = useState('');
  const [garmin, setGarmin] = useState<GarminConnectionStatusDto | null>(null);

  const applyBootstrap = useCallback((next: SessionBootstrapDto) => {
    applyLocalSession(next);
    setAuthenticated(next.authenticated);
    setAthleteEmail(next.athleteEmail ?? '');
    setGarmin(next.garmin ?? null);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const next = await fetchSessionBootstrap();
      applyBootstrap(next);
    } catch (err) {
      setError(toApiError(err).message);
      setAuthenticated(false);
      setAthleteEmail('');
      setGarmin(null);
      clearFrontendSession();
    } finally {
      setLoading(false);
    }
  }, [applyBootstrap]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = useCallback(async (email: string) => {
    const next = await loginSession(email);
    applyBootstrap(next);
    setError('');
    setLoading(false);
    return next;
  }, [applyBootstrap]);

  const logout = useCallback(async () => {
    await logoutSession();
    clearFrontendSession();
    setAuthenticated(false);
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
    athleteEmail,
    garmin,
    refresh,
    login,
    logout,
    updateGarminStatus,
  }), [authenticated, athleteEmail, error, garmin, loading, login, logout, refresh, updateGarminStatus]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('useSession must be used within SessionProvider');
  }

  return context;
}
