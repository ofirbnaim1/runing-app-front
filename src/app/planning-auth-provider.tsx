import { useMemo } from 'react';
import { debugDualOwnerState, hasCoachWorkspace, useSession } from './session-provider';

type PlanningAuthContextValue = {
  loading: boolean;
  authenticated: boolean;
  error: string;
  context: { clubId: string; coachEmail: string };
  canReadPlanning: boolean;
  canWritePlanning: boolean;
};

export function PlanningAuthProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export function usePlanningAuth(): PlanningAuthContextValue {
  const session = useSession();

  return useMemo(() => {
    const auth = session.authContext;
    const permissions = auth?.permissions ?? [];
    const activeClubPermissions = auth?.activeClub?.permissions ?? [];
    const canReadPlanning = permissions.includes('planning.read') || activeClubPermissions.includes('planning.read');
    const canWritePlanning = permissions.includes('planning.write') || activeClubPermissions.includes('planning.write');
    const clubId = auth?.activeClub?.clubId ?? auth?.club?.clubId ?? auth?.activeClubId ?? '';
    const coachEmail = auth?.coachEmail || auth?.user?.email || '';
    const coachWorkspace = hasCoachWorkspace(auth);

    const authenticated = Boolean(
      session.authenticated
      && auth?.isAuthenticated
      && clubId
      && coachWorkspace
      && canReadPlanning
    );

    debugDualOwnerState('planning-auth-provider', auth);

    return {
      loading: session.loading,
      authenticated,
      error: session.error,
      context: { clubId, coachEmail },
      canReadPlanning,
      canWritePlanning,
    };
  }, [session.authContext, session.authenticated, session.error, session.loading]);
}
