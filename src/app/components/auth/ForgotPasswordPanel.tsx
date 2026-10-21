import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { requestPasswordReset } from '../../api/runcompare';
import { toApiError } from '../../api/client';
import { t } from '../../i18n/i18n.ts';
import { FORGOT_PASSWORD_SENT_MESSAGE, passwordLinkThrottledMessage } from '../../utils/passwordLink';

// Inline "Forgot password?" step on the sign-in screen. The server answers the same way whether
// or not the account exists, and so does this panel.
export function ForgotPasswordPanel({ id, initialEmail }: { id: string; initialEmail: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setError('');
    try {
      await requestPasswordReset(trimmed);
      setSent(true);
    } catch (err) {
      setError(passwordLinkThrottledMessage(err) ?? toApiError(err).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <form id={id} onSubmit={handleSend} className="g-tile flex flex-col gap-3 p-4" aria-label={t('Reset your password')}>
      <p className="g-hint m-0 text-g-text-2">{t('Enter your account email and we will send you a link to choose a new password.')}</p>
      <div className="g-field">
        <label htmlFor="forgot-email">{t('Email')}</label>
        <input
          id="forgot-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setSent(false);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'forgot-error' : sent ? 'forgot-status' : undefined}
          required
        />
      </div>

      {sent ? (
        <p id="forgot-status" role="status" className="m-0 text-sm text-g-accent">
          {t(FORGOT_PASSWORD_SENT_MESSAGE)}
        </p>
      ) : null}
      {error ? (
        <p id="forgot-error" role="alert" className="m-0 text-sm text-[var(--g-negative)]">
          {error}
        </p>
      ) : null}

      <button type="submit" disabled={sending || !email.trim()} className="g-btn g-btn-block h-11">
        {sending ? (
          <>
            <Loader2 className="animate-spin" aria-hidden="true" />
            {t('Sending...')}
          </>
        ) : (
          t('Send reset link')
        )}
      </button>
    </form>
  );
}
