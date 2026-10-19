import { useEffect, useState } from 'react';
import { fetchMyProfile } from '../../api/runcompare';

/** The signed-in athlete's stored gender, for gendered wording; undefined until loaded, unknown or on error. */
export function useAthleteGender(enabled: boolean): unknown {
  const [gender, setGender] = useState<unknown>(undefined);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    fetchMyProfile()
      .then((profile) => {
        if (alive) setGender(profile?.gender);
      })
      .catch(() => {
        /* wording falls back to the neutral form */
      });
    return () => {
      alive = false;
    };
  }, [enabled]);
  return gender;
}
