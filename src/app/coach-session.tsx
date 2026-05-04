import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { clearCoachEmail as clearStoredCoachEmail, getCoachEmail, setCoachEmail as storeCoachEmail } from './session';

type CoachSessionContextValue = {
  coachEmail: string;
  hasCoachSession: boolean;
  setCoachEmail: (email: string) => void;
  clearCoachEmail: () => void;
};

const CoachSessionContext = createContext<CoachSessionContextValue | null>(null);

export function CoachSessionProvider({ children }: { children: React.ReactNode }) {
  const [coachEmail, setCoachEmailState] = useState(() => getCoachEmail());

  useEffect(() => {
    const syncFromStorage = (event: StorageEvent) => {
      if (event.key !== 'runcompare_coach_email') {
        return;
      }

      setCoachEmailState(getCoachEmail());
    };

    window.addEventListener('storage', syncFromStorage);
    return () => window.removeEventListener('storage', syncFromStorage);
  }, []);

  const setCoachEmail = useCallback((email: string) => {
    storeCoachEmail(email);
    setCoachEmailState(getCoachEmail());
  }, []);

  const clearCoachEmail = useCallback(() => {
    clearStoredCoachEmail();
    setCoachEmailState('');
  }, []);

  const value = useMemo<CoachSessionContextValue>(() => ({
    coachEmail,
    hasCoachSession: Boolean(coachEmail),
    setCoachEmail,
    clearCoachEmail,
  }), [clearCoachEmail, coachEmail, setCoachEmail]);

  return <CoachSessionContext.Provider value={value}>{children}</CoachSessionContext.Provider>;
}

export function useCoachSession() {
  const context = useContext(CoachSessionContext);
  if (!context) {
    throw new Error('useCoachSession must be used within CoachSessionProvider');
  }

  return context;
}
