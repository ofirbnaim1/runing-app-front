import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import { sendGarminHistoryReminder } from '../../../api/coach';
import { toApiError } from '../../../api/client';
import { t } from '../../../i18n/i18n.ts';
import { garminReconnectLink, isReminderSentToday } from '../../../utils/garminHistoryNotice';
import { GlassCard } from '../../glass';

type Props = {
  athleteId: string;
  /** When the coach last sent the reminder (ISO), from the athlete record. */
  sentAt?: string | null;
};

/**
 * Coach athlete view: Garmin is connected but the 90 days were not shared. Two ways to nudge the
 * athlete: a web push that opens the reconnect page, or a link to copy and send by hand.
 */
export function GarminHistoryReminderRow({ athleteId, sentAt: initialSentAt }: Props) {
  const [sentAt, setSentAt] = useState<string | null>(initialSentAt ?? null);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const sentToday = isReminderSentToday(sentAt);

  const send = async () => {
    setSending(true);
    setFailed(false);
    setMessage('');
    try {
      const result = await sendGarminHistoryReminder(athleteId);
      setSentAt(result.sentAt);
      if (!result.delivered) setMessage(t('The athlete has no active notifications. You can copy the link instead.'));
    } catch (err) {
      setFailed(true);
      setMessage(toApiError(err).message || t('Could not send the reminder'));
    } finally {
      setSending(false);
    }
  };

  const copy = async () => {
    setFailed(false);
    try {
      await navigator.clipboard.writeText(garminReconnectLink(window.location.origin));
      setMessage(t('Link copied'));
    } catch {
      setFailed(true);
      setMessage(t('Could not copy the link'));
    }
  };

  return (
    <GlassCard padding="sm" className="flex flex-col gap-3 border-[rgba(245,199,107,0.35)] bg-[rgba(245,199,107,0.07)]" role="region" aria-label={t('Garmin connected, without history')} data-testid="garmin-history-reminder">
      <div className="flex min-w-0 items-start gap-3">
        <AlertTriangle className="mt-1 h-5 w-5 shrink-0 text-[var(--g-warning)]" aria-hidden="true" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="g-h3 m-0">{t('Garmin connected, without history')}</h2>
          <p className="g-small g-sub m-0">{t('90 days back were not shared')}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="g-btn g-btn-sm g-btn-accent" disabled={sending || sentToday} onClick={() => void send()}>
          {sending ? t('Sending...') : sentToday ? t('Sent today') : t('Send reminder')}
        </button>
        <button type="button" className="g-btn g-btn-sm" onClick={() => void copy()}>{t('Copy link')}</button>
      </div>
      <p className={`g-small m-0 ${failed ? 'text-[var(--g-negative)]' : 'g-sub'}`} role="status" aria-live="polite" hidden={!message}>{message}</p>
    </GlassCard>
  );
}
