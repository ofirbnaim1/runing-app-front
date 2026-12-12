import { useCallback, useEffect, useState } from 'react';
import { fetchHistoryImportStatus, type HistoryImportStatus } from '../../api/history-import';

/**
 * The signed-in athlete's own past-runs import status. null while loading, and when it cannot be read:
 * the Home card and the Me row simply do not show then.
 */
export function usePastRunsStatus(enabled: boolean) {
  const [status, setStatus] = useState<HistoryImportStatus | null>(null);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    try {
      setStatus(await fetchHistoryImportStatus('me'));
    } catch {
      setStatus(null);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  return { status, loaded, setStatus, reload };
}
