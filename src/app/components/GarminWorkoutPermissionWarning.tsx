import { AlertTriangle } from 'lucide-react';
import { cn } from './ui/utils';
import { GARMIN_WORKOUT_PERMISSION_WARNING } from '../utils/garminConnectionUi';
import { t } from '../i18n/i18n.ts';

/**
 * Compact warning for a connected athlete whose Garmin "Workout import" permission is off.
 * Render it only when isGarminWorkoutImportBlocked(garmin) is true. Without onReconnect it shows no
 * button (the Connect Garmin screen already has a Reconnect Garmin button right below).
 * `message` swaps the text for another missing permission (GARMIN_HEALTH_PERMISSION_WARNING).
 */
export function GarminWorkoutPermissionWarning({ onReconnect, className, message = GARMIN_WORKOUT_PERMISSION_WARNING }: { onReconnect?: () => void; className?: string; message?: string }) {
  return (
    <div
      role="status"
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-g-md border border-[rgba(245,199,107,0.35)] bg-[rgba(245,199,107,0.08)] p-3.5 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <p className="m-0 flex min-w-0 items-start gap-3 text-sm text-g-text">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--g-partial)]" aria-hidden="true" />
        <span className="min-w-0">{t(message)}</span>
      </p>
      {onReconnect ? (
        <button type="button" onClick={onReconnect} className="g-btn shrink-0">
          {t('Reconnect Garmin')}
        </button>
      ) : null}
    </div>
  );
}
