import { sendGarminHistoryReminder } from '../../api/coach';
import { toApiError } from '../../api/client';
import { t } from '../../i18n/i18n.ts';

/** The "connect your Garmin" reminder: one call for the phone peek and the computer's row menu. */
export async function sendGarminReminder(athleteId: string): Promise<{ ok: boolean; message: string }> {
  try {
    const result = await sendGarminHistoryReminder(athleteId);
    return result.delivered
      ? { ok: true, message: t('Reminder sent') }
      : { ok: false, message: t('The athlete has no active notifications.') };
  } catch (err) {
    return { ok: false, message: toApiError(err).message || t('Could not send the reminder') };
  }
}
