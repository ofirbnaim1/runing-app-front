import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { isOnboardingRequired, ONBOARDING_PATH } from './utils/onboarding.ts';
import type { AuthMeDto, GarminConnectionStatusDto, MyProfileDto, SessionBootstrapDto } from './api/contracts';
import { applyViewerSession } from './utils/viewerGender';
import { fetchAuthMe, fetchGarminConnectionStatus, fetchMyProfile, fetchSessionBootstrap, loginAuth, logoutSession } from './api/runcompare';
import { setHealthDeclarationRequiredHandler, setSessionEndedHandler, toApiError } from './api/client';
import { isHealthDeclarationRequired, withHealthDeclarationRequired } from './utils/healthDeclaration.ts';
import { finishGarminStatus, startGarminStatus } from './utils/bootGarminStatus.ts';
import { splitBootParts } from './utils/authBoot.ts';
import { buildApiUrl } from './api/client';
import { clearAccessToken, clearCoachEmail, clearFrontendSession, getAccessToken, setAccessToken, syncFrontendAthleteEmail } from './session';
import { clearPlanningSession, setPlanningSession } from './planning-session';
import { deviceAllowsSwitching, dropSavedToken, findSavedAccount, forgetAccount, listSavedAccounts, rememberAccount, savedAccountRole } from './saved-accounts';
import { isUnauthorizedResponse, SESSION_ENDED_MESSAGE } from './utils/sessionExpiry';
import { t } from './i18n/i18n.ts';
import { noteSealAccount } from './components/brand/sealAudience.ts';

function clearStoredSession() {
  applyViewerSession(null);
  clearAccessToken();
  clearCoachEmail();
  clearPlanningSession();
  clearFrontendSession();
}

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
  /** Signs this device into another saved account without its password; false when it needs one. */
  switchAccount: (email: string) => boolean;
  /** Keeps the current account saved and opens the sign-in screen, for another account or one whose sign-in ended. */
  addAccount: (email?: string) => void;
  updateGarminStatus: (status: GarminConnectionStatusDto | null) => void;
  /** The intake questionnaire was just sent: auth/me's intake status is cleared here, without a reload. */
  markIntakeSent: () => void;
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

function rememberSignedInAccount(auth: AuthMeDto) {
  if (!auth.isAuthenticated) return;
  // The switcher is off unless the global owner turned it on for this user, or an account allowed to
  // switch is saved on this device and added this one: otherwise keep nothing on the device.
  if (!auth.canSwitchAccounts && !deviceAllowsSwitching()) {
    forgetAccount(auth.user?.email || resolveAuthenticatedEmail(auth));
    return;
  }
  rememberAccount({
    email: auth.user?.email || resolveAuthenticatedEmail(auth),
    name: auth.user?.displayName || auth.user?.fullName || '',
    role: savedAccountRole(auth.role, isOwnerOnly(auth)),
    imageUrl: auth.user?.profileImageUrl,
    token: getAccessToken(),
    canSwitch: Boolean(auth.canSwitchAccounts),
  });
}

/** A full reload, so nothing cached for the previous account survives the switch. */
function reloadInto(path: string) {
  window.location.assign(path);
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

// included: the profile auth/me already carried; without it the profile is read here.
async function enrichAuthContext(auth: AuthMeDto, included: MyProfileDto | null) {
  // Neutral wording until the athlete's own profile (and its gender) is read below.
  applyViewerSession(auth.isAuthenticated ? auth.role : null);
  if (auth.isAuthenticated) noteSealAccount({ email: auth.user?.email || auth.athleteEmail, isGlobalOwner: auth.isGlobalOwner });
  // While a password change or a health declaration is required the server rejects every other call.
  if (!auth.isAuthenticated || auth.mustChangePassword || isHealthDeclarationRequired(auth)) {
    return normalizeAuthProfileImageUrl(auth);
  }

  try {
    const profile = included ?? (await fetchMyProfile());
    applyViewerSession(auth.role, profile.gender);
    return normalizeAuthProfileImageUrl(mergeAuthWithProfile(auth, profile));
  } catch {
    return normalizeAuthProfileImageUrl(auth);
  }
}

// The Garmin status parameter is kept for callers; routing currently depends only on auth.
export function resolveAuthenticatedRoute(auth: AuthMeDto | null, _garmin: GarminConnectionStatusDto | null) {
  if (auth?.mustChangePassword) {
    return '/change-password';
  }

  if (isHealthDeclarationRequired(auth)) {
    return '/health-declaration';
  }

  if (isOnboardingRequired(auth)) {
    return ONBOARDING_PATH;
  }

  if (shouldUseOwnerDashboardAsDefault(auth)) {
    return '/owner';
  }

  const role = (auth?.role || '').trim().toLowerCase();
  if (isCoachSideRole(role)) {
    return '/planning';
  }

  return '/';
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
      if (!hasStoredToken) {
        setAuthenticated(false);
        setAuthContext(null);
        clearPlanningSession();
        const next = await fetchSessionBootstrap();
        applyBootstrap(next);
        return;
      }

      const { auth, profile: bootProfile, garmin: bootGarmin } = splitBootParts(await fetchAuthMe({ boot: true }));
      // The profile and the Garmin status come with auth/me; one that is missing is read here, alongside the other.
      const earlyGarmin = startGarminStatus(auth, resolveAuthenticatedEmail(auth), fetchGarminConnectionStatus, bootGarmin);
      const enrichedAuth = await enrichAuthContext(auth, bootProfile);
      setAuthContext(enrichedAuth);
      setAuthenticated(Boolean(enrichedAuth.isAuthenticated));
      const resolvedEmail = resolveAuthenticatedEmail(enrichedAuth);
      setAthleteEmail(resolvedEmail);
      if (resolvedEmail) {
        syncFrontendAthleteEmail(resolvedEmail);
      }
      syncPlanningContext(enrichedAuth);
      rememberSignedInAccount(enrichedAuth);

      // The Garmin status is extra information; failing to load it must not sign the person out.
      setGarmin(await finishGarminStatus(earlyGarmin, enrichedAuth, resolvedEmail, fetchGarminConnectionStatus).catch(() => null));
    } catch (err) {
      setError(toApiError(err).message);
      setAuthenticated(false);
      setAuthContext(null);
      setAthleteEmail('');
      setGarmin(null);
      // Only a rejected token ends the session. A network error or a request cut off when the
      // app goes to the background keeps the token, so the next refresh can sign straight back in.
      if (isUnauthorizedResponse(err)) {
        dropSavedToken(getAccessToken());
        clearStoredSession();
      }
    } finally {
      setLoading(false);
    }
  }, [applyBootstrap]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    setSessionEndedHandler(() => {
      dropSavedToken(getAccessToken());
      clearStoredSession();
      setAuthenticated(false);
      setAuthContext(null);
      setAthleteEmail('');
      setGarmin(null);
      setError(t(SESSION_ENDED_MESSAGE));
    });
    return () => setSessionEndedHandler(null);
  }, []);

  useEffect(() => {
    setHealthDeclarationRequiredHandler(() => {
      setAuthContext((current) => (current ? withHealthDeclarationRequired(current) : current));
    });
    return () => setHealthDeclarationRequiredHandler(null);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    clearAccessToken();
    clearCoachEmail();
    clearPlanningSession();
    clearFrontendSession();
    const authLogin = await loginAuth(email, password);
    const accessToken = authLogin.accessToken?.trim() ?? '';
    if (!accessToken) {
      throw new Error('Login succeeded but accessToken is missing.');
    }
    setAccessToken(accessToken);
    const { auth, profile: bootProfile, garmin: bootGarmin } = splitBootParts(await fetchAuthMe({ boot: true }));
    const earlyGarmin = startGarminStatus(auth, resolveAuthenticatedEmail(auth), fetchGarminConnectionStatus, bootGarmin);
    const enrichedAuth = await enrichAuthContext(auth, bootProfile);
    setAuthContext(enrichedAuth);
    setAuthenticated(Boolean(enrichedAuth.isAuthenticated));
    const resolvedEmail = resolveAuthenticatedEmail(enrichedAuth);
    setAthleteEmail(resolvedEmail);
    if (resolvedEmail) {
      syncFrontendAthleteEmail(resolvedEmail);
    }
    syncPlanningContext(enrichedAuth);
    rememberSignedInAccount(enrichedAuth);

    setGarmin(await finishGarminStatus(earlyGarmin, enrichedAuth, resolvedEmail, fetchGarminConnectionStatus));
    setError('');
    setLoading(false);
    return enrichedAuth;
  }, []);

  const logout = useCallback(async () => {
    const currentToken = getAccessToken();
    const current = listSavedAccounts().find((account) => account.token === currentToken);
    if (current) forgetAccount(current.email);
    try {
      await logoutSession();
    } catch {
      // Continue local cleanup even if legacy session logout fails.
    }
    clearAccessToken();
    clearCoachEmail();
    clearPlanningSession();
    clearFrontendSession();
    applyViewerSession(null);
    setAuthenticated(false);
    setAuthContext(null);
    setAthleteEmail('');
    setGarmin(null);
    setError('');
  }, []);

  const switchAccount = useCallback((email: string) => {
    const account = findSavedAccount(email);
    if (!account?.token) return false;
    clearStoredSession();
    setAccessToken(account.token);
    reloadInto('/');
    return true;
  }, []);

  const addAccount = useCallback((email?: string) => {
    clearStoredSession();
    reloadInto(email ? `/login?email=${encodeURIComponent(email)}` : '/login');
  }, []);

  const updateGarminStatus = useCallback((status: GarminConnectionStatusDto | null) => {
    setGarmin(status);
    if (status?.athleteEmail) {
      setAthleteEmail(status.athleteEmail);
      syncFrontendAthleteEmail(status.athleteEmail);
      setAuthenticated(true);
    }
  }, []);

  // A full refresh would put the route guards on their loader and lose the finish screen (2026-11-23).
  const markIntakeSent = useCallback(() => {
    setAuthContext((current) => (current?.intake ? { ...current, intake: { ...current.intake, needed: false, requested: false } } : current));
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
    switchAccount,
    addAccount,
    updateGarminStatus,
    markIntakeSent,
  }), [addAccount, authContext, authenticated, athleteEmail, error, garmin, loading, login, logout, markIntakeSent, refresh, switchAccount, updateGarminStatus]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('useSession must be used within SessionProvider');
  }

  return context;
}
