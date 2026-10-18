import { Navigate, useLocation } from 'react-router';
import { resolveLegacyTarget } from './legacyRoutes.ts';

/**
 * Replaces an old route with its new home and keeps the old link's query and hash
 * (notification and WhatsApp links carry both). `replace`, so Back does not return to the old URL.
 */
export function LegacyRedirect({ to }: { to: string }) {
  const location = useLocation();
  return <Navigate to={resolveLegacyTarget(to, location)} replace />;
}
