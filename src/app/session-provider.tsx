import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { AuthMeDto, GarminConnectionStatusDto, MyProfileDto, SessionBootstrapDto } from './api/contracts';
import { fetchAuthMe, fetchGarminConnectionStatus, fetchMyProfile, fetchSessionBootstrap, loginAuth, logoutSession } from './api/runcompare';
import { toApiError } from './api/client';
import { buildApiUrl } from './api/client';
import { clearAccessToken, clearCoachEmail, clearFrontendSession, getAccessToken, setAccessToken, syncFrontendAthleteEmail } from './session';
import { clearPlanningSession, setPlanningSession } from './planning-session';

type SessionContextValue = {
  loading: boolean;
  error: string;
  authenticated: boolean;
  authContext: AuthMeDto | null;
  athleteEmail: string;
  garmin: GarminConnectionStatusDto | null;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<AuthMeDto>;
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
  if (isAthleteRole(auth.role)) {
    return auth.athleteEmail?.trim() || auth.user?.email?.trim() || '';
  }

  return auth.athleteEmail?.trim() || '';
}

function isCoachSideRole(role: string | undefined) {
  const normalizedRole = (role || '').trim().toLowerCase();
  return normalizedRole === 'owner' || normalizedRole === 'admin' || normalizedRole === 'coach';
}

function isAthleteRole(role: string | undefined) {
  return (role || '').trim().toLowerCase() === 'athlete';
}

export function isGlobalOwner(auth: AuthMeDto | null | undefined) {
  return Boolean(auth?.isGlobalOwner);
}

export function isOwner(auth: AuthMeDto | null | undefined) {
  return isGlobalOwner(auth);
}

export function hasPlanningAccess(auth: AuthMeDto | null | undefined) {
  const permissions = auth?.permissions ?? [];
  const activeClubPermissions = auth?.activeClub?.permissions ?? [];
  return permissions.includes('planning.read')
    || permissions.includes('planning.write')
    || activeClubPermissions.includes('planning.read')
    || activeClubPermissions.includes('planning.write');
}

export function hasClubContext(auth: AuthMeDto | null | undefined) {
  return Boolean(auth?.club?.clubId || auth?.activeClub?.clubId || auth?.activeClubId);
}

export function hasCoachWorkspace(auth: AuthMeDto | null | undefined) {
  const role = (auth?.role || '').trim().toLowerCase();
  const activeRole = (auth?.activeRole || auth?.activeClub?.role || '').trim().toLowerCase();
  const planningAccess = hasPlanningAccess(auth);
  const clubContext = hasClubContext(auth);
  const hasCoachRole = isCoachSideRole(role) || isCoachSideRole(activeRole);

  return clubContext && (planningAccess || hasCoachRole);
}

export function debugDualOwnerState(source: string, auth: AuthMeDto | null | undefined, navItems?: string[]) {
  const email = (auth?.user?.email || '').trim().toLowerCase();
  if (email !== 'ofir2880@gmail.com') {
    return;
  }

  const permissions = auth?.permissions ?? [];
  const activeClubPermissions = auth?.activeClub?.permissions ?? [];
  const role = (auth?.role || '').trim().toLowerCase();
  const activeRole = (auth?.activeRole || auth?.activeClub?.role || '').trim().toLowerCase();
  const planningAccess = hasPlanningAccess(auth);
  const club = auth?.club ?? null;
  const activeClub = auth?.activeClub ?? null;
  const activeClubId = auth?.activeClubId?.trim() || '';
  const clubContext = hasClubContext(auth);
  const coachLikeRole = isCoachSideRole(role) || isCoachSideRole(activeRole);
  const coachWorkspace = hasCoachWorkspace(auth);
  const ownerOnly = isOwnerOnly(auth);
  const dualOwnerCoach = isDualOwnerCoach(auth);

  console.info('[dual-owner-debug] source', source);
  console.info('[dual-owner-debug] email', email);
  console.info('[dual-owner-debug] role', role || 'unknown');
  console.info('[dual-owner-debug] activeRole', activeRole || 'unknown');
  console.info('[dual-owner-debug] isGlobalOwner', isGlobalOwner(auth));
  console.info('[dual-owner-debug] club', club);
  console.info('[dual-owner-debug] activeClub', activeClub);
  console.info('[dual-owner-debug] activeClubId', activeClubId || '(empty)');
  console.info('[dual-owner-debug] permissions', permissions.join(',') || '(none)');
  console.info('[dual-owner-debug] activeClub.permissions', activeClubPermissions.join(',') || '(none)');
  console.info('[dual-owner-debug] hasPlanningAccess', planningAccess);
  console.info('[dual-owner-debug] hasClubContext', clubContext);
  console.info('[dual-owner-debug] coachLikeRole', coachLikeRole);
  console.info('[dual-owner-debug] hasCoachWorkspace', coachWorkspace);
  console.info('[dual-owner-debug] isOwnerOnly', ownerOnly);
  console.info('[dual-owner-debug] isDualOwnerCoach', dualOwnerCoach);
  if (navItems) {
    console.info('[dual-owner-debug] navItems', navItems.join(', ') || '(none)');
  }
}

export function isOwnerOnly(auth: AuthMeDto | null | undefined) {
  return isGlobalOwner(auth) && !hasCoachWorkspace(auth);
}

export function isDualOwnerCoach(auth: AuthMeDto | null | undefined) {
  return isGlobalOwner(auth) && hasCoachWorkspace(auth);
}

export function shouldUseOwnerDashboardAsDefault(auth: AuthMeDto | null | undefined) {
  return isOwnerOnly(auth);
}

export function resolveCoachOwnerRoleLabel(auth: AuthMeDto | null | undefined, pathname: string) {
  if (!auth || auth.mustChangePassword) {
    return null;
  }

  if (isAthleteRole(auth.role)) {
    return null;
  }

  if (isOwnerOnly(auth) || pathname.startsWith('/owner')) {
    return 'Owner' as const;
  }

  if (hasCoachWorkspace(auth)) {
    return 'Coach' as const;
  }

  const normalizedRole = (auth.role || '').trim().toLowerCase();
  const normalizedActiveRole = (auth.activeRole || auth.activeClub?.role || '').trim().toLowerCase();

  if (isGlobalOwner(auth) || normalizedRole === 'owner' || normalizedRole === 'global_owner' || normalizedActiveRole === 'owner') {
    return 'Owner' as const;
  }

  if (normalizedRole === 'coach' || normalizedRole === 'admin' || normalizedActiveRole === 'coach' || normalizedActiveRole === 'admin') {
    return 'Coach' as const;
  }

  return null;
}

function syncPlanningContext(auth: AuthMeDto) {
  if (!hasCoachWorkspace(auth)) {
    clearPlanningSession();
    return;
  }

  setPlanningSession({
    clubId: auth.activeClub?.clubId ?? auth.club?.clubId ?? auth.activeClubId ?? '',
    coachEmail: auth.coachEmail || auth.user?.email || '',
  });
}

function toAbsoluteProfileImageUrl(rawUrl: string | null | undefined) {
  const normalized = rawUrl?.trim() ?? '';
  if (!normalized) {
    return '';
  }

  if (/^https?:\/\//i.test(normalized) || normalized.startsWith('data:image/')) {
    return normalized;
  }

  return buildApiUrl(normalized);
}

function normalizeAuthProfileImageUrl(auth: AuthMeDto): AuthMeDto {
  return {
    ...auth,
    user: {
      ...auth.user,
      profileImageUrl: toAbsoluteProfileImageUrl(auth.user?.profileImageUrl),
    },
  };
}

function mergeAuthWithProfile(auth: AuthMeDto, profile: MyProfileDto): AuthMeDto {
  const firstName = profile.firstName?.trim() || auth.user?.firstName || '';
  const lastName = profile.lastName?.trim() || auth.user?.lastName || '';
  const fullName = profile.fullName?.trim() || [firstName, lastName].filter(Boolean).join(' ').trim() || auth.user?.fullName || '';
  const displayName = fullName || auth.user?.displayName || auth.user?.email || '';
  const profileImageUrl = toAbsoluteProfileImageUrl(profile.profileImageUrl?.trim() || auth.user?.profileImageUrl || '');

  return {
    ...auth,
    user: {
      ...auth.user,
      firstName,
      lastName,
      fullName,
      displayName,
      profileImageUrl,
      email: profile.email?.trim() || auth.user?.email || '',
    },
  };
}

async function enrichAuthContext(auth: AuthMeDto) {
  if (!auth.isAuthenticated || auth.mustChangePassword) {
    return normalizeAuthProfileImageUrl(auth);
  }

  try {
    const profile = await fetchMyProfile();
    return normalizeAuthProfileImageUrl(mergeAuthWithProfile(auth, profile));
  } catch {
    return normalizeAuthProfileImageUrl(auth);
  }
}

export function resolveAuthenticatedRoute(auth: AuthMeDto | null, garmin: GarminConnectionStatusDto | null) {
  const ownerMode = isOwner(auth);
  const ownerDashboardDefault = shouldUseOwnerDashboardAsDefault(auth);
  debugDualOwnerState('resolveAuthenticatedRoute', auth);
  console.info('[owner-debug] role', (auth?.role || '').trim().toLowerCase() || 'unknown');
  console.info('[owner-debug] isGlobalOwner', isGlobalOwner(auth));
  console.info('[owner-debug] isOwner', ownerMode);
  console.info('[owner-debug] hasCoachWorkspace', hasCoachWorkspace(auth));
  console.info('[owner-debug] isOwnerOnly', isOwnerOnly(auth));
  console.info('[owner-debug] isDualOwnerCoach', isDualOwnerCoach(auth));
  console.info('[owner-debug] ownerDashboardDefault', ownerDashboardDefault);

  if (auth?.mustChangePassword) {
    console.info('[owner-debug] redirect target', '/change-password');
    return '/change-password';
  }

  if (ownerDashboardDefault) {
    console.info('[owner-debug] redirect target', '/owner');
    return '/owner';
  }

  const role = (auth?.role || '').trim().toLowerCase();
  const permissions = auth?.permissions ?? [];
  if (isCoachSideRole(role)) {
    const target = '/planning';
    console.info('[route-debug] role', role);
    console.info('[route-debug] permissions', permissions.join(','));
    console.info('[route-debug] garmin status', garmin?.status ?? 'none');
    console.info('[route-debug] selected route', target);
    console.info('[owner-debug] redirect target', target);
    return target;
  }

  if (!isAthleteRole(role)) {
    const target = '/';
    console.info('[route-debug] role', role || 'unknown');
    console.info('[route-debug] permissions', permissions.join(','));
    console.info('[route-debug] garmin status', garmin?.status ?? 'none');
    console.info('[route-debug] selected route', target);
    console.info('[owner-debug] redirect target', target);
    return target;
  }

  const target = '/';

  console.info('[route-debug] role', role);
  console.info('[route-debug] permissions', permissions.join(','));
  console.info('[route-debug] garmin status', garmin?.status ?? 'none');
  console.info('[route-debug] selected route', target);
  console.info('[owner-debug] redirect target', target);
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
      debugDualOwnerState('refresh auth/me raw', auth);
      const enrichedAuth = await enrichAuthContext(auth);
      debugDualOwnerState('refresh auth/me enriched', enrichedAuth);
      setAuthContext(enrichedAuth);
      setAuthenticated(Boolean(enrichedAuth.isAuthenticated));
      const resolvedEmail = resolveAuthenticatedEmail(enrichedAuth);
      setAthleteEmail(resolvedEmail);
      if (resolvedEmail) {
        syncFrontendAthleteEmail(resolvedEmail);
      }
      syncPlanningContext(enrichedAuth);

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
      clearCoachEmail();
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
    clearAccessToken();
    clearCoachEmail();
    clearPlanningSession();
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
    debugDualOwnerState('login auth/me raw', auth);
    const enrichedAuth = await enrichAuthContext(auth);
    debugDualOwnerState('login auth/me enriched', enrichedAuth);
    setAuthContext(enrichedAuth);
    setAuthenticated(Boolean(enrichedAuth.isAuthenticated));
    const resolvedEmail = resolveAuthenticatedEmail(enrichedAuth);
    setAthleteEmail(resolvedEmail);
    if (resolvedEmail) {
      syncFrontendAthleteEmail(resolvedEmail);
    }
    syncPlanningContext(enrichedAuth);

    if (resolvedEmail) {
      const status = await fetchGarminConnectionStatus(resolvedEmail);
      setGarmin(status);
    } else {
      setGarmin(null);
    }
    setError('');
    setLoading(false);
    return enrichedAuth;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutSession();
    } catch {
      // Continue local cleanup even if legacy session logout fails.
    }
    clearAccessToken();
    clearCoachEmail();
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
